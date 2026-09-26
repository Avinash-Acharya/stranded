import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";
import { isLowBalance, listPlans } from "./plans";

/** The org's own people as customers of its agents - a builder trying their
 *  agent the way a customer does. D1 is the truth on who is a member, so
 *  every place that counts or lists customers excludes these (25 Sep 2026). */
export async function memberEndUserIds(d1: D1Database, organizationId: string): Promise<string[]> {
  const rows = await drizzle(d1, { schema })
    .select({ id: schema.endUser.id })
    .from(schema.endUser)
    .innerJoin(
      schema.member,
      and(eq(schema.member.organizationId, schema.endUser.organizationId), eq(schema.member.userId, schema.endUser.userId)),
    )
    .where(eq(schema.endUser.organizationId, organizationId));
  return rows.map((r) => r.id);
}

// WHO IS PAYING FOR THIS AGENT (17 Sep 2026, slice 5).
//
// Until now a builder could take money and had no screen telling them it had
// happened. Every other half of the billing feature existed - a customer
// could pay, be metered, be warned and top up - and the person being paid saw
// none of it.
//
// TWO STORES, ONE ROW PER CUSTOMER, AND THE JOIN IS THE WHOLE JOB. D1's
// ledger says what was PAID and is the complete roster: every grant anybody
// ever held on this agent, including free tiers and including grants that
// have since expired. The agent Worker's meter says what is LEFT, and only
// for grants that are still live. So D1 drives the list and the meter fills
// in usage - a customer whose month ran out has a ledger history and no meter
// row, and that is exactly the "expired" state a builder wants to see.
//
// WHAT THIS REFUSES TO SHOW, AND WHY THAT IS NOT TIMIDITY. The privacy page
// tells every customer two things in plain words: that a builder sees "how
// many runs, how many errors, how many distinct people - never which person
// did what", and that a builder "cannot export you as a contact". Both are
// live promises to real people, and a customer list is precisely the feature
// that would break them by accident.
//
// So this shows no name, no email address and no profile picture, and there
// is no export. The identity column is the opaque per-organization
// `endUserId` - the id that already exists specifically so two builders
// cannot work out they share a customer - next to the PROCESSOR's own
// reference (`cus_...` / `sub_...`) where we have one.
//
// That reference is the right answer rather than a lesser one. A builder
// asking "who is this" is asking a question their own Stripe dashboard
// already answers in full, with the name, the card, the invoices and the
// refund button; pasting `cus_...` into Stripe search gets them there. The
// merchant relationship lives in the merchant's processor. We hold the meter.
//
// Run counts DO cross, and that is not the same concession quietly repeated:
// a run count is the quantity being billed for, it is the identical number we
// show the customer on their own dashboard, and a bill nobody can itemise is
// not a bill. It says nothing about what was asked, or when.

/** One entitlement event, as `buildCustomerRows` reads it. */
export type CustomerLedgerRow = {
  endUserId: string;
  eventType: string;
  grantRuns: number | null;
  expiresAt: Date | null;
  occurredAt: Date;
  planId: string | null;
};

/** One customer's live balance, as the agent Worker reports it. */
export type CustomerMeterRow = {
  endUserId: string;
  granted: number;
  used: number;
  remaining: number;
  resetsAt: number | null;
  planNames: string[];
};

/**
 * The money state, from the ledger alone.
 *
 * "expired" is the absence of a live grant rather than an event - nothing
 * writes it, because nothing happens when a month ends. That is the same
 * property that makes a cron impossible here: a period exists because a
 * renewal arrived, so its end is simply a date passing.
 */
export type CustomerState = "active" | "expired" | "cancelled" | "payment_failed";

export type CustomerRow = {
  endUserId: string;
  state: CustomerState;
  /** Tier names behind the live grants; the most recent tier from the ledger
   *  when nothing is live, so an expired customer still says what they were
   *  on. */
  planNames: string[];
  granted: number;
  used: number;
  remaining: number;
  /** Running low, by the same threshold the agent warns them on. False at
   *  zero - see `isLowBalance`: out is its own state, not a degree of low. */
  low: boolean;
  /** Epoch ms of the soonest expiry with runs still on it, or null. */
  resetsAt: number | null;
  /** Epoch ms of their first grant on this agent. */
  since: number;
  /** Epoch ms of the most recent thing that happened to them. */
  lastEventAt: number;
  /** `cus_123` / `sub_123` / `pi_123`, for pasting into the processor that
   *  actually knows who they are - bare, because Stripe's search finds
   *  nothing for `stripe:cus:cus_123`. Null for a free tier, which never
   *  touched a processor. */
  processorRef: string | null;
};

export type CustomerTotals = {
  /** Everyone who has ever held a grant here. */
  people: number;
  /** Everyone holding a live grant right now. */
  active: number;
  /** Active customers at or below the low-balance threshold. */
  low: number;
  /** Active customers who have spent everything they hold. */
  out: number;
  /** Ledger states a builder should look at: a failed charge, or a
   *  cancellation that has not run its period out yet. */
  attention: number;
  runsGranted: number;
  runsUsed: number;
};

const STATE_RANK: Record<CustomerState, number> = {
  payment_failed: 0,
  active: 1,
  cancelled: 2,
  expired: 3,
};

/** Most urgent first. A failed payment outranks everything, because it is the
 *  only row where the builder losing money is still preventable; then people
 *  who have stopped working, then people about to. */
function urgency(row: CustomerRow): number {
  if (row.state === "payment_failed") return 0;
  if (row.state === "active" && row.remaining === 0) return 1;
  if (row.state === "active" && row.low) return 2;
  return 3 + STATE_RANK[row.state];
}

/**
 * Fold both stores into one row per customer. Pure, and separated from the
 * queries for the same reason `summariseLedger` is: this decides what a
 * builder is told about money, and logic that needs a database and a running
 * Durable Object to exercise is logic that does not get exercised.
 */
export function buildCustomerRows(input: {
  ledger: CustomerLedgerRow[];
  meter: CustomerMeterRow[];
  /** Plan id -> tier name, archived tiers included: somebody is still on one. */
  planNames: Map<string, string>;
  now: Date;
}): CustomerRow[] {
  const meterByUser = new Map(input.meter.map((row) => [row.endUserId, row]));
  const byUser = new Map<string, CustomerLedgerRow[]>();
  for (const row of input.ledger) {
    const list = byUser.get(row.endUserId);
    if (list) list.push(row);
    else byUser.set(row.endUserId, [row]);
  }

  const rows: CustomerRow[] = [];
  for (const [endUserId, events] of byUser) {
    // Newest first, matching `summariseLedger`'s contract: the first event is
    // also the answer to "what is the most recent thing that happened".
    const sorted = [...events].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
    const latest = sorted[0]!;
    const meter = meterByUser.get(endUserId);

    const liveLedger = sorted.filter(
      (event) =>
        (event.eventType === "granted" || event.eventType === "renewed") &&
        (!event.expiresAt || event.expiresAt.getTime() > input.now.getTime()),
    );

    let state: CustomerState;
    if (latest.eventType === "payment_failed") state = "payment_failed";
    else if (latest.eventType === "revoked") state = "cancelled";
    else if (liveLedger.length > 0) state = "active";
    else state = "expired";

    // The meter is authoritative for what is left - it is the store the runs
    // are actually subtracted from. The ledger is a fallback only when the
    // meter has no row at all, which means an expired customer (nothing live)
    // or the narrow window after a push failed and before the customer's own
    // billing read repairs it (`resyncGrants`).
    const granted = meter?.granted ?? liveLedger.reduce((sum, e) => sum + (e.grantRuns ?? 0), 0);
    const used = meter?.used ?? 0;
    const remaining = meter?.remaining ?? Math.max(0, granted - used);

    const planNames =
      meter && meter.planNames.length > 0
        ? meter.planNames
        : [latest.planId ? input.planNames.get(latest.planId) : null].filter(
            (name): name is string => Boolean(name),
          );

    const grants = sorted.filter(
      (event) => event.eventType === "granted" || event.eventType === "renewed",
    );
    const since =
      grants.length > 0
        ? grants[grants.length - 1]!.occurredAt.getTime()
        : latest.occurredAt.getTime();

    rows.push({
      endUserId,
      state,
      planNames,
      granted,
      used,
      remaining,
      low: state === "active" && isLowBalance(remaining, granted),
      resetsAt: meter?.resetsAt ?? null,
      since,
      lastEventAt: latest.occurredAt.getTime(),
      processorRef: null,
    });
  }

  return rows.sort((a, b) => {
    const byUrgency = urgency(a) - urgency(b);
    if (byUrgency !== 0) return byUrgency;
    if (a.state === "active" && b.state === "active" && a.remaining !== b.remaining) {
      return a.remaining - b.remaining;
    }
    return b.lastEventAt - a.lastEventAt;
  });
}

export function summariseCustomers(rows: CustomerRow[]): CustomerTotals {
  const totals: CustomerTotals = {
    people: rows.length,
    active: 0,
    low: 0,
    out: 0,
    attention: 0,
    runsGranted: 0,
    runsUsed: 0,
  };
  for (const row of rows) {
    if (row.state === "active") {
      totals.active += 1;
      if (row.remaining === 0) totals.out += 1;
      else if (row.low) totals.low += 1;
    }
    if (row.state === "payment_failed" || row.state === "cancelled") totals.attention += 1;
    totals.runsGranted += row.granted;
    totals.runsUsed += row.used;
  }
  return totals;
}

// READS ------------------------------------------------------------------

/** How many customers one read of this returns. A builder with more than this
 *  needs a proper export rather than a longer page, and the rows are sorted
 *  most-urgent-first so the cut always falls on the quiet end. */
export const MAX_CUSTOMER_ROWS = 200;

export type CustomerListResult = {
  rows: CustomerRow[];
  totals: CustomerTotals;
  /** True when rows were cut. The totals still cover everybody. */
  truncated: boolean;
};

/**
 * Everyone who has ever held a grant on one agent, with what they have left.
 *
 * The meter comes IN as a parameter rather than being fetched here, because
 * reaching the agent Worker needs a service binding and a minted token while
 * this function takes a D1 handle and nothing else. Same split as
 * `applyEvent`, for the same reason: the money arithmetic stays testable
 * without standing up a Worker.
 */
export async function listAgentCustomers(
  d1: D1Database,
  params: {
    organizationId: string;
    agentName: string;
    meter: CustomerMeterRow[];
    now?: Date;
  },
): Promise<CustomerListResult> {
  const db = drizzle(d1, { schema });
  const now = params.now ?? new Date();

  // Scoped through `end_user` rather than by agent name alone. An agent name
  // is unique within a team and not across the product, so a query keyed on
  // the name without the organization would hand one builder another
  // builder's customers the first time two of them picked the same name.
  const ledger = await db
    .select({
      endUserId: schema.endUserEntitlementEvent.endUserId,
      eventType: schema.endUserEntitlementEvent.eventType,
      grantRuns: schema.endUserEntitlementEvent.grantRuns,
      expiresAt: schema.endUserEntitlementEvent.expiresAt,
      occurredAt: schema.endUserEntitlementEvent.occurredAt,
      planId: schema.endUserEntitlementEvent.planId,
    })
    .from(schema.endUserEntitlementEvent)
    .innerJoin(schema.endUser, eq(schema.endUser.id, schema.endUserEntitlementEvent.endUserId))
    .where(
      and(
        eq(schema.endUser.organizationId, params.organizationId),
        eq(schema.endUserEntitlementEvent.agentName, params.agentName),
      ),
    );

  const plans = await listPlans(d1, {
    organizationId: params.organizationId,
    agentName: params.agentName,
    includeArchived: true,
  });

  const members = new Set(await memberEndUserIds(d1, params.organizationId));
  const rows = buildCustomerRows({
    ledger,
    meter: params.meter,
    planNames: new Map(plans.map((plan) => [plan.id, plan.name])),
    now,
  }).filter((row) => !members.has(row.endUserId));

  // Bindings last, and only for the people actually on this list, so an agent
  // with one customer does not read a team's whole payment history.
  if (rows.length > 0) {
    const bindings = await db
      .select({
        endUserId: schema.payerBinding.endUserId,
        lookupKey: schema.payerBinding.lookupKey,
      })
      .from(schema.payerBinding)
      .where(
        and(
          eq(schema.payerBinding.organizationId, params.organizationId),
          eq(schema.payerBinding.agentName, params.agentName),
          inArray(
            schema.payerBinding.endUserId,
            rows.map((row) => row.endUserId),
          ),
        ),
      );
    // A `pi_` names one payment; a customer or subscription names the person,
    // so it wins whenever the buyer has one.
    const refs = new Map<string, string>();
    for (const row of bindings) {
      if (!row.lookupKey.includes(":pi:") || !refs.has(row.endUserId)) {
        refs.set(row.endUserId, row.lookupKey);
      }
    }
    for (const row of rows) row.processorRef = refs.get(row.endUserId)?.split(":").pop() ?? null;
  }

  return {
    rows: rows.slice(0, MAX_CUSTOMER_ROWS),
    totals: summariseCustomers(rows),
    truncated: rows.length > MAX_CUSTOMER_ROWS,
  };
}
