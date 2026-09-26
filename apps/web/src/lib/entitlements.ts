import { and, desc, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";
import type { NormalizedEvent } from "./webhooks/types";

// TURNING A PAYMENT INTO PERMISSION.
//
// This is the only module that writes `end_user_entitlement_event`, and that
// table is APPEND-ONLY on purpose: it is the answer to "why does this person
// have 43 runs left", and a mutable counter cannot answer that question after
// the fact. A ledger converts to a boolean whenever you want one; going the
// other way is a migration nobody enjoys.
//
// THREE THINGS HAVE TO BE TRUE OR MONEY GOES WRONG:
//
//   1. A duplicate delivery must not double-credit. Guarded twice - once on
//      the processor's event id, and once on a GRANT KEY naming the period,
//      which catches two different events describing the same month.
//   2. A payment must never be credited to the wrong person. Which is why
//      there is no email fallback here: an unmatched payment is parked for a
//      human, because being slow for one builder beats being silently wrong
//      for one customer.
//   3. What was paid for must not evaporate. A cancellation stops future
//      grants; it never claws back the period somebody already bought.

/** How long a grant outlives the period it paid for.
 *
 *  NOT A FREE TRIAL and not generosity - it is slack for webhook delivery. A
 *  renewal lands at the start of the new period, and if that delivery is
 *  delayed by an outage on either side, a paying customer would be locked out
 *  of something they have paid for. Six hours covers a retry; it is far too
 *  short to be worth having as a way of not paying, because the grant still
 *  ends unless a renewal actually arrives. */
const RENEWAL_GRACE_MS = 6 * 60 * 60 * 1000;

/** Everything the METER needs to be told about a grant (17 Sep 2026), handed
 *  back by `applyEvent` rather than pushed from inside it.
 *
 *  WHY THIS FUNCTION DOES NOT PUSH IT ITSELF. `applyEvent` takes a D1 handle
 *  and nothing else, which is what makes the money arithmetic testable
 *  without a Worker binding or a running Durable Object. Reaching the agent
 *  Worker needs the service binding and a minted token, so the push belongs
 *  to the route that already has both. The split also makes the ordering
 *  right by construction: the ledger row is committed before anything tries
 *  to mirror it, so a failed push leaves a recoverable record rather than
 *  runs nobody was charged for. */
export type GrantPush = {
  grantKey: string;
  endUserId: string;
  agentName: string;
  planName: string | null;
  runs: number;
  /** Epoch ms, or null for a grant that never expires. */
  expiresAt: number | null;
};

export type ApplyOutcome =
  | {
      outcome: "applied";
      endUserId: string;
      agentName: string;
      granted: number | null;
      /** Present only when runs were actually added - absent on a
       *  cancellation or a failed payment, which change the record and grant
       *  nothing. */
      grant?: GrantPush;
      /** A refund or chargeback: the remaining runs must be taken away. */
      revoke?: boolean;
    }
  /** `grant` is the grant this event already made, handed back so the route
   *  can push it again: a redelivery is how a push that failed gets retried.
   *  `revoke` is the same for a refund - taking runs away is idempotent. */
  | { outcome: "duplicate"; grant?: GrantPush; revoke?: { endUserId: string; agentName: string } }
  | { outcome: "unmatched"; reason: string }
  | { outcome: "ignored"; reason: string };

/**
 * Split a `client_reference_id` back into the two ids we put in it.
 *
 * The checkout URL carries `<endUserId>__<planId>`, because the event alone
 * cannot otherwise say WHICH tier of WHICH agent was bought - and guessing
 * from the amount breaks the moment two tiers cost the same or somebody uses a
 * discount code. A double underscore separates them: Stripe's payment-link
 * documentation allows alphanumerics, dashes and underscores, and a UUID
 * contains no underscore, so the split is unambiguous.
 */
export function parseClientReference(
  value: string | null,
): { endUserId: string; planId: string } | null {
  if (!value) return null;
  const parts = value.split("__");
  if (parts.length !== 2) return null;
  const [endUserId, planId] = parts;
  if (!endUserId || !planId) return null;
  return { endUserId, planId };
}

/** True when a checkout paid at least the tier's price, in the tier's
 *  currency. An event with no amount cannot prove it, so it does not pass. */
export function paymentCoversPlan(
  event: { amount: number | null; currency: string | null },
  plan: { priceAmount: number; currency: string },
): boolean {
  if (event.amount === null || !event.currency) return false;
  if (event.currency.toLowerCase() !== plan.currency.toLowerCase()) return false;
  return event.amount >= plan.priceAmount;
}

export function buildClientReference(endUserId: string, planId: string): string {
  return `${endUserId}__${planId}`;
}

/** `<provider>:sub:<id>`, then `<provider>:pi:<id>`, then `<provider>:cus:<id>`
 *  - most specific first, because one Stripe customer can hold two
 *  subscriptions and a pack beside them. The payment key is what lets a
 *  refund of a pack bought with no Customer find its buyer at all. */
function lookupKeys(event: NormalizedEvent, provider: string): string[] {
  const keys: string[] = [];
  if (event.providerSubscriptionId) {
    keys.push(`${provider}:sub:${event.providerSubscriptionId}`);
  }
  if (event.providerPaymentId) keys.push(`${provider}:pi:${event.providerPaymentId}`);
  if (event.providerCustomerId) keys.push(`${provider}:cus:${event.providerCustomerId}`);
  return keys;
}

/** The payer an event belongs to, through the binding their first checkout
 *  wrote - most specific key first. */
async function findBinding(
  d1: D1Database,
  organizationId: string,
  provider: string,
  event: NormalizedEvent,
): Promise<{ endUserId: string; agentName: string; planId: string | null } | null> {
  const db = drizzle(d1, { schema });
  for (const key of lookupKeys(event, provider)) {
    const [row] = await db
      .select({
        endUserId: schema.payerBinding.endUserId,
        agentName: schema.payerBinding.agentName,
        planId: schema.payerBinding.planId,
      })
      .from(schema.payerBinding)
      .where(
        and(
          eq(schema.payerBinding.organizationId, organizationId),
          eq(schema.payerBinding.lookupKey, key),
        ),
      )
      .limit(1);
    if (row) return row;
  }
  return null;
}

/** Names the PERIOD rather than the message, so two different events covering
 *  one month collapse to one grant however they are named. */
function grantKeyFor(event: NormalizedEvent, provider: string): string {
  if (event.providerSubscriptionId) {
    const period = event.periodStart ? String(event.periodStart.getTime()) : "initial";
    return `${provider}:sub:${event.providerSubscriptionId}:${period}`;
  }
  return `${provider}:evt:${event.id}`;
}

/** A free trial's binding lives under its own prefix, so nothing that matches
 *  a paying customer can find it: it only says who the customer is, never
 *  that they paid what the tier costs. */
const TRIAL_PREFIX = "trial:";

/** The grant a ledger row with this key made, rebuilt for a re-push. */
async function existingGrant(d1: D1Database, grantKey: string): Promise<GrantPush | undefined> {
  const db = drizzle(d1, { schema });
  const [row] = await db
    .select({
      endUserId: schema.endUserEntitlementEvent.endUserId,
      agentName: schema.endUserEntitlementEvent.agentName,
      grantRuns: schema.endUserEntitlementEvent.grantRuns,
      expiresAt: schema.endUserEntitlementEvent.expiresAt,
      planName: schema.agentPlan.name,
    })
    .from(schema.endUserEntitlementEvent)
    .leftJoin(schema.agentPlan, eq(schema.agentPlan.id, schema.endUserEntitlementEvent.planId))
    .where(eq(schema.endUserEntitlementEvent.grantKey, grantKey))
    .limit(1);
  if (!row?.grantRuns) return undefined;
  return {
    grantKey,
    endUserId: row.endUserId,
    agentName: row.agentName,
    planName: row.planName ?? null,
    runs: row.grantRuns,
    expiresAt: row.expiresAt ? row.expiresAt.getTime() : null,
  };
}

function expiryFor(
  period: "month" | "year" | "once",
  event: NormalizedEvent,
): Date | null {
  if (period === "once") return null;
  // The processor's own period end is preferred - it knows about trials,
  // proration and mid-cycle changes, and we do not.
  if (event.periodEnd) return new Date(event.periodEnd.getTime() + RENEWAL_GRACE_MS);
  const from = event.occurredAt.getTime();
  const base = new Date(from);
  if (period === "month") base.setUTCMonth(base.getUTCMonth() + 1);
  else base.setUTCFullYear(base.getUTCFullYear() + 1);
  return new Date(base.getTime() + RENEWAL_GRACE_MS);
}

/**
 * Record that we have seen this event, and refuse to do so twice.
 *
 * Written BEFORE the grant, not after, and its failure is what stops the rest
 * of the work. Two concurrent deliveries of the same event therefore resolve
 * to one winner at the database rather than to whichever one happened to
 * finish last - which is the shape the "at least once" delivery every
 * processor promises actually requires.
 */
async function claimEvent(
  d1: D1Database,
  params: { organizationId: string; provider: string; event: NormalizedEvent },
): Promise<boolean> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .insert(schema.processorEvent)
    .values({
      id: `${params.provider}:${params.event.id}`,
      organizationId: params.organizationId,
      provider: params.provider,
      eventType: params.event.rawType,
      outcome: "received",
    })
    .onConflictDoNothing()
    .returning({ id: schema.processorEvent.id });
  return rows.length > 0;
}

async function finishEvent(
  d1: D1Database,
  params: { organizationId: string; provider: string; eventId: string; outcome: string },
): Promise<void> {
  const db = drizzle(d1, { schema });
  await db
    .update(schema.processorEvent)
    .set({ outcome: params.outcome })
    .where(eq(schema.processorEvent.id, `${params.provider}:${params.eventId}`));
}

async function park(
  d1: D1Database,
  params: { organizationId: string; provider: string; event: NormalizedEvent },
): Promise<void> {
  const db = drizzle(d1, { schema });
  await db.insert(schema.unmatchedPayment).values({
    id: crypto.randomUUID(),
    organizationId: params.organizationId,
    provider: params.provider,
    eventId: params.event.id,
    eventType: params.event.rawType,
    providerCustomerId: params.event.providerCustomerId,
    providerSubscriptionId: params.event.providerSubscriptionId,
    payerEmail: params.event.payerEmail,
    amount: params.event.amount,
    currency: params.event.currency,
  });
}

/**
 * Apply one verified event.
 *
 * Returns rather than throws for every outcome a processor could legitimately
 * produce, because the caller has to answer 200 to all of them: a webhook that
 * replies with an error gets retried for three days, and retrying a payment we
 * genuinely cannot match just means parking it three more times.
 */
export async function applyEvent(
  d1: D1Database,
  params: { organizationId: string; provider: string; event: NormalizedEvent },
): Promise<ApplyOutcome> {
  const { organizationId, provider, event } = params;
  const db = drizzle(d1, { schema });

  if (!(await claimEvent(d1, params))) {
    const refunded = event.type === "refunded" ? await findBinding(d1, organizationId, provider, event) : null;
    return {
      outcome: "duplicate",
      grant: await existingGrant(d1, grantKeyFor(event, provider)),
      ...(refunded ? { revoke: { endUserId: refunded.endUserId, agentName: refunded.agentName } } : {}),
    };
  }

  const settle = async (outcome: ApplyOutcome): Promise<ApplyOutcome> => {
    await finishEvent(d1, {
      organizationId,
      provider,
      eventId: event.id,
      outcome: outcome.outcome,
    });
    return outcome;
  };

  // WHO IS THIS. A first checkout says so outright; everything later has to
  // be matched through the binding that first checkout wrote.
  let binding: {
    endUserId: string;
    agentName: string;
    planId: string | null;
  } | null = null;

  if (event.type === "subscribed") {
    const reference = parseClientReference(event.clientReferenceId);
    if (!reference) {
      await park(d1, params);
      return settle({ outcome: "unmatched", reason: "no reference on the checkout" });
    }
    // BOTH IDS ARE CHECKED AGAINST THIS ORGANIZATION. The reference travels
    // through a third party and comes back as a string somebody could have
    // edited, so it is treated as a claim to verify rather than a fact. An id
    // belonging to another builder's customer must resolve to nothing here.
    const [customer] = await db
      .select({ id: schema.endUser.id })
      .from(schema.endUser)
      .where(
        and(
          eq(schema.endUser.id, reference.endUserId),
          eq(schema.endUser.organizationId, organizationId),
        ),
      )
      .limit(1);
    const [plan] = await db
      .select({
        id: schema.agentPlan.id,
        agentName: schema.agentPlan.agentName,
        grantRuns: schema.agentPlan.grantRuns,
        period: schema.agentPlan.period,
        priceAmount: schema.agentPlan.priceAmount,
        currency: schema.agentPlan.currency,
      })
      .from(schema.agentPlan)
      .where(
        and(
          eq(schema.agentPlan.id, reference.planId),
          eq(schema.agentPlan.organizationId, organizationId),
        ),
      )
      .limit(1);
    if (!customer || !plan) {
      await park(d1, params);
      return settle({ outcome: "unmatched", reason: "reference did not resolve" });
    }
    // THE MONEY HAS TO MATCH THE TIER IT CLAIMS (23 Sep 2026). The planId
    // in the reference is a string the buyer can edit: append
    // `client_reference_id=<me>__<the $99 tier>` to the $5 payment link and,
    // until this check, the webhook granted the $99 tier's runs - and every
    // renewal of the $5 subscription granted them again. Paying less than the
    // tier costs (a discount code, or that edit) parks the payment for a human
    // rather than guessing which of the two was meant.
    // A FREE TRIAL paid nothing, so there is nothing to check yet. It binds
    // under the trial prefix and grants nothing; the first real invoice is
    // checked against the tier below and only then becomes a real binding.
    if (event.trial) {
      for (const key of lookupKeys(event, provider)) {
        await db
          .insert(schema.payerBinding)
          .values({
            id: crypto.randomUUID(),
            organizationId,
            provider,
            lookupKey: `${TRIAL_PREFIX}${key}`,
            endUserId: customer.id,
            agentName: plan.agentName,
            planId: plan.id,
          })
          .onConflictDoNothing();
      }
      return settle({ outcome: "applied", endUserId: customer.id, agentName: plan.agentName, granted: null });
    }
    if (!paymentCoversPlan(event, plan)) {
      await park(d1, params);
      return settle({ outcome: "unmatched", reason: "paid less than the tier it names" });
    }

    binding = { endUserId: customer.id, agentName: plan.agentName, planId: plan.id };

    // Write the binding BEFORE the grant. If the grant then fails, a retry
    // still knows who paid; if the binding were written second, a failure
    // between the two would strand every renewal that followed.
    for (const key of lookupKeys(event, provider)) {
      await db
        .insert(schema.payerBinding)
        .values({
          id: crypto.randomUUID(),
          organizationId,
          provider,
          lookupKey: key,
          endUserId: customer.id,
          agentName: plan.agentName,
          planId: plan.id,
        })
        .onConflictDoNothing();
    }
  } else {
    const keys = lookupKeys(event, provider);
    binding = await findBinding(d1, organizationId, provider, event);
    // THE FIRST PAYMENT AFTER A FREE TRIAL. The trial named a tier without
    // paying for it, and that name is a string the buyer could have edited, so
    // this payment has to cover the tier before the binding becomes real -
    // the same check a paid first checkout gets.
    if (!binding && event.type === "renewed") {
      let trial: { endUserId: string; agentName: string; planId: string | null } | null = null;
      for (const key of keys) {
        const [row] = await db
          .select({
            endUserId: schema.payerBinding.endUserId,
            agentName: schema.payerBinding.agentName,
            planId: schema.payerBinding.planId,
          })
          .from(schema.payerBinding)
          .where(
            and(
              eq(schema.payerBinding.organizationId, organizationId),
              eq(schema.payerBinding.lookupKey, `${TRIAL_PREFIX}${key}`),
            ),
          )
          .limit(1);
        if (row) {
          trial = row;
          break;
        }
      }
      if (trial) {
        const [tier] = trial.planId
          ? await db
              .select({ priceAmount: schema.agentPlan.priceAmount, currency: schema.agentPlan.currency })
              .from(schema.agentPlan)
              .where(eq(schema.agentPlan.id, trial.planId))
              .limit(1)
          : [];
        if (!tier || !paymentCoversPlan(event, tier)) {
          await park(d1, params);
          return settle({ outcome: "unmatched", reason: "paid less than the tier its trial named" });
        }
        for (const key of keys) {
          await db
            .insert(schema.payerBinding)
            .values({ id: crypto.randomUUID(), organizationId, provider, lookupKey: key, ...trial })
            .onConflictDoNothing();
        }
        binding = trial;
      }
    }
    if (!binding) {
      // A cancellation or a failed payment for somebody we never saw pay is
      // not worth a builder's attention - there is nothing to take away and
      // nothing to resolve. Only money we cannot attribute gets parked.
      if (event.type === "cancelled" || event.type === "payment_failed" || event.type === "refunded") {
        return settle({ outcome: "ignored", reason: "no binding for this payer" });
      }
      await park(d1, params);
      return settle({ outcome: "unmatched", reason: "no binding for this payer" });
    }
  }

  // WHAT IT GRANTS. Read live from the tier rather than from anything the
  // processor said, because the tier is the thing the builder controls and the
  // processor does not know about it.
  const [plan] = binding.planId
    ? await db
        .select({
          name: schema.agentPlan.name,
          grantRuns: schema.agentPlan.grantRuns,
          period: schema.agentPlan.period,
        })
        .from(schema.agentPlan)
        .where(eq(schema.agentPlan.id, binding.planId))
        .limit(1)
    : [];

  if (event.type === "cancelled" || event.type === "payment_failed" || event.type === "refunded") {
    await db.insert(schema.endUserEntitlementEvent).values({
      id: crypto.randomUUID(),
      endUserId: binding.endUserId,
      agentName: binding.agentName,
      eventType: event.type === "payment_failed" ? "payment_failed" : "revoked",
      occurredAt: event.occurredAt,
      note: `${provider}:${event.rawType}`,
      planId: binding.planId,
    });
    return settle({
      outcome: "applied",
      endUserId: binding.endUserId,
      agentName: binding.agentName,
      granted: null,
      ...(event.type === "refunded" ? { revoke: true } : {}),
    });
  }

  if (!plan) {
    return settle({ outcome: "ignored", reason: "the tier that sold this no longer exists" });
  }

  const grantKey = grantKeyFor(event, provider);
  const expiresAt = expiryFor(plan.period, event);
  const inserted = await db
    .insert(schema.endUserEntitlementEvent)
    .values({
      id: crypto.randomUUID(),
      endUserId: binding.endUserId,
      agentName: binding.agentName,
      eventType: event.type === "subscribed" ? "granted" : "renewed",
      occurredAt: event.occurredAt,
      note: `${provider}:${event.rawType}`,
      planId: binding.planId,
      grantRuns: plan.grantRuns,
      expiresAt,
      grantKey,
    })
    .onConflictDoNothing()
    .returning({ id: schema.endUserEntitlementEvent.id });

  if (inserted.length === 0) {
    return settle({ outcome: "duplicate", grant: await existingGrant(d1, grantKey) });
  }

  return settle({
    outcome: "applied",
    endUserId: binding.endUserId,
    agentName: binding.agentName,
    granted: plan.grantRuns,
    grant: {
      grantKey,
      endUserId: binding.endUserId,
      agentName: binding.agentName,
      planName: plan.name,
      runs: plan.grantRuns,
      expiresAt: expiresAt ? expiresAt.getTime() : null,
    },
  });
}

// READS ------------------------------------------------------------------

export type Balance = {
  agentName: string;
  /** Runs granted by every grant that has not expired. */
  granted: number;
  /** When the soonest-expiring live grant runs out. Null if nothing expires. */
  resetsAt: string | null;
  /** True once a revocation is the most recent thing that happened. */
  cancelled: boolean;
  /** True if the last payment attempt failed and nothing has succeeded since -
   *  a thing to WARN about, never a thing to cut off for. */
  paymentFailed: boolean;
};

/** One row of the ledger, as the summary below reads it. */
export type LedgerRow = {
  eventType: string;
  grantRuns: number | null;
  expiresAt: Date | null;
};

/**
 * Sum the log into an answer. Pure, and separated from the query on purpose:
 * this is the arithmetic that decides whether somebody may run something, and
 * arithmetic that can only be exercised by standing up a database is
 * arithmetic that does not get exercised.
 *
 * Expired grants are simply not counted, which is how a monthly plan "resets"
 * without anything ever resetting it. There is no cron, and there cannot be
 * one, so an unpaid month is not something a scheduler could grant by mistake.
 *
 * ROWS COME IN NEWEST FIRST, because the first one also answers "what is the
 * most recent thing that happened" - a cancellation or a failed charge is a
 * state, not a subtraction, and neither takes away runs already paid for.
 */
export function summariseLedger(rows: LedgerRow[], now: Date): Omit<Balance, "agentName"> {
  let granted = 0;
  let resetsAt: number | null = null;
  for (const row of rows) {
    if (row.eventType !== "granted" && row.eventType !== "renewed") continue;
    if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) continue;
    granted += row.grantRuns ?? 0;
    if (row.expiresAt) {
      const at = row.expiresAt.getTime();
      resetsAt = resetsAt === null ? at : Math.min(resetsAt, at);
    }
  }
  const latest = rows[0];
  return {
    granted,
    resetsAt: resetsAt === null ? null : new Date(resetsAt).toISOString(),
    cancelled: latest?.eventType === "revoked",
    paymentFailed: latest?.eventType === "payment_failed",
  };
}

/** What one customer is entitled to for one agent. */
export async function readBalance(
  d1: D1Database,
  params: { endUserId: string; agentName: string; now?: Date },
): Promise<Balance> {
  const db = drizzle(d1, { schema });
  const now = params.now ?? new Date();
  const rows = await db
    .select({
      eventType: schema.endUserEntitlementEvent.eventType,
      grantRuns: schema.endUserEntitlementEvent.grantRuns,
      expiresAt: schema.endUserEntitlementEvent.expiresAt,
      occurredAt: schema.endUserEntitlementEvent.occurredAt,
    })
    .from(schema.endUserEntitlementEvent)
    .where(
      and(
        eq(schema.endUserEntitlementEvent.endUserId, params.endUserId),
        eq(schema.endUserEntitlementEvent.agentName, params.agentName),
      ),
    )
    .orderBy(desc(schema.endUserEntitlementEvent.occurredAt));

  return { agentName: params.agentName, ...summariseLedger(rows, now) };
}

/** Payments a builder has to put a name to, newest first. */
export async function listUnmatched(d1: D1Database, organizationId: string) {
  const db = drizzle(d1, { schema });
  return db
    .select()
    .from(schema.unmatchedPayment)
    .where(
      and(
        eq(schema.unmatchedPayment.organizationId, organizationId),
        isNull(schema.unmatchedPayment.resolvedAt),
      ),
    )
    .orderBy(desc(schema.unmatchedPayment.receivedAt))
    .limit(50);
}
