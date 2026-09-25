import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";
import { chargeOnDemand } from "./dodo";
import { priceMonth } from "./pricing";
import { readWallet, toppedUpSince } from "./wallet";
import { readMonthUsage } from "./billing";

/**
 * AUTOMATIC RECHARGE (21 Sep 2026) - the one place Stranded takes money with
 * nobody present, and the reason the spend gate is survivable.
 *
 * THE GATE MADE THIS NECESSARY. A wallet that reaches zero mid-month stops
 * every agent a builder runs, and their customers experience that as a dead
 * product rather than as an unpaid invoice. The trust doc calls auto top-up
 * essential and not a nice-to-have, and that is the reasoning.
 *
 * NOT THE SAME THING AS LAYER 2'S "AUTO TOP-UP", which is a phrase that means
 * the opposite there: a builder's customer buying a pack is the OFFER finding
 * the customer, never the product finding their card, because Stranded holds
 * no processor key for a builder's customers and never will. Here the
 * merchant account is ours and the cardholder is our own customer, which is
 * the ordinary thing every SaaS does. The two must not be argued about as if
 * they were one feature.
 *
 * FOUR THINGS STAND BETWEEN THIS AND AN UNWANTED CHARGE:
 *
 *   1. A mandate the builder approved on Dodo's own hosted page. No mandate,
 *      no row, no charge.
 *   2. Their own threshold and their own amount, inside the same band a
 *      manual top-up is capped to.
 *   3. A cooldown, so a declining card is retried tomorrow rather than on
 *      every page load - a decline is not free for the builder.
 *   4. The charge is written to the wallet by the WEBHOOK, keyed on Dodo's
 *      payment id, exactly as a manual top-up is. Nothing here credits
 *      anything, so a lost response cannot become a lost payment and a retry
 *      cannot become a double credit.
 *
 * THERE IS STILL NO CRON, and this is the compromise that costs something.
 * `apps/web` is a Next.js app on `@opennextjs/cloudflare`, whose Worker entry
 * is generated - bolting a `scheduled` handler onto it means owning a wrapper
 * around a generated file, which is a worse thing to maintain than the gap it
 * closes. So the check runs on the paths that already exist and already know
 * which team they are for. A team nobody visits and whose customers never run
 * anything does not get recharged, which is also a team with nothing to
 * recharge for.
 */

/** How long after a charge attempt before another may be made. A declining
 *  card costs the builder a fee per attempt, so the retry interval is a day
 *  rather than a minute - long enough to have noticed, short enough that a
 *  fixed card works again tomorrow. */
const COOLDOWN_MS = 24 * 60 * 60 * 1000;

/** Longest a mandate charge can take to land: 48 hours plus Dodo's "up to
 *  2-3 additional hours", with a margin. Longer than the cooldown, which is
 *  why a charge still in flight has to be asked about separately. */
const PENDING_RECHARGE_MS = 3 * 24 * 60 * 60 * 1000;

export interface AutoTopupRow {
  organizationId: string;
  subscriptionId: string | null;
  thresholdCents: number;
  amountCents: number;
  lastChargedAt: Date | null;
  lastError: string | null;
}

/** The arming, or null. One indexed read on the primary key - the cost every
 *  caller pays, including the overwhelming majority who have not armed it. */
export async function readAutoTopup(
  d1: D1Database,
  organizationId: string,
): Promise<AutoTopupRow | null> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select()
    .from(schema.autoTopup)
    .where(eq(schema.autoTopup.organizationId, organizationId))
    .limit(1);
  const row = rows[0];
  return row
    ? {
        organizationId: row.organizationId,
        subscriptionId: row.subscriptionId,
        thresholdCents: row.thresholdCents,
        amountCents: row.amountCents,
        lastChargedAt: row.lastChargedAt,
        lastError: row.lastError,
      }
    : null;
}

/** Start an arming. Written BEFORE the mandate exists, with a null
 *  subscription, so the builder coming back from Dodo lands on a row that is
 *  already theirs and only needs the handle filling in. */
export async function armAutoTopup(
  d1: D1Database,
  params: {
    organizationId: string;
    thresholdCents: number;
    amountCents: number;
    /** Set when the checkout this arming leads to charges the first recharge
     *  itself. Starts the cooldown, so the mandate going active before that
     *  payment's credit lands cannot trigger a second, unattended charge. */
    chargedAt?: Date;
  },
): Promise<void> {
  const db = drizzle(d1, { schema });
  const values = {
    organizationId: params.organizationId,
    thresholdCents: params.thresholdCents,
    amountCents: params.amountCents,
    ...(params.chargedAt ? { lastChargedAt: params.chargedAt, lastError: null } : {}),
  };
  await db
    .insert(schema.autoTopup)
    .values(values)
    .onConflictDoUpdate({
      target: schema.autoTopup.organizationId,
      // The subscription is deliberately NOT cleared on a re-arm: a builder
      // changing their threshold has not revoked their mandate, and wiping
      // the handle would silently switch recharging off.
      set: {
        thresholdCents: params.thresholdCents,
        amountCents: params.amountCents,
        ...(params.chargedAt ? { lastChargedAt: params.chargedAt, lastError: null } : {}),
      },
    });
}

/** Attach the mandate Dodo just confirmed. Called from the webhook. */
export async function attachMandate(
  d1: D1Database,
  params: { organizationId: string; subscriptionId: string },
): Promise<void> {
  const db = drizzle(d1, { schema });
  await db
    .update(schema.autoTopup)
    .set({ subscriptionId: params.subscriptionId, lastError: null })
    .where(eq(schema.autoTopup.organizationId, params.organizationId));
}

/**
 * Switch it off completely.
 *
 * DELETES THE ROW rather than flipping a flag, and that is the safety
 * property: the thing that authorizes an unattended charge is the row's
 * existence, so there is no state in which a disabled arming is still holding
 * a live mandate handle. Called by the builder, and by the webhook when Dodo
 * says the mandate is cancelled, expired or on hold.
 */
export async function disarmAutoTopup(
  d1: D1Database,
  organizationId: string,
  /** Only disarm if the row still holds this mandate. Turning it off here
   *  does not cancel the mandate at Dodo, so after an off and on an OLD
   *  mandate can still be cancelled or put on hold - and that must not switch
   *  off the new one. */
  subscriptionId?: string | null,
): Promise<void> {
  const db = drizzle(d1, { schema });
  const org = eq(schema.autoTopup.organizationId, organizationId);
  await db
    .delete(schema.autoTopup)
    .where(subscriptionId ? and(org, eq(schema.autoTopup.subscriptionId, subscriptionId)) : org);
}

/**
 * Whether the wallet is already under `thresholdCents`, asked when arming so
 * the first recharge can be taken in the checkout with the builder present.
 * Unlike `maybeAutoTopUp` this does not need the usage read: the accrual only
 * lowers what is left, so a balance under the trigger is under it regardless,
 * and the builder is on Dodo's page choosing to pay.
 */
export async function underThreshold(
  env: CloudflareEnv,
  organizationId: string,
  thresholdCents: number,
): Promise<boolean> {
  const [wallet, usage] = await Promise.all([
    readWallet(env.DB, organizationId),
    readMonthUsage(env, organizationId),
  ]);
  const accrued = usage.ok ? priceMonth(usage.usage).totalCents : 0;
  return wallet.balanceCents - accrued < thresholdCents;
}

/**
 * Whether an automatic recharge that just landed is no longer wanted, and is
 * refunded rather than kept (owner, 25 Sep 2026). On an Indian card it lands
 * two days after it started, and in between the builder may have topped up
 * by hand or switched recharging off. Dodo documents no way to stop a charge
 * in flight, so the refund is the cancel.
 *
 * Kept when recharging is still on AND either nothing was topped up since it
 * started or the wallet is still under the trigger without it. Ask BEFORE
 * this payment is credited, or it counts as its own top-up.
 */
export async function autoChargeUnwanted(
  env: CloudflareEnv,
  organizationId: string,
  startedAt: Date | null,
): Promise<boolean> {
  const row = await readAutoTopup(env.DB, organizationId);
  if (!row) return true;
  const since = startedAt ?? row.lastChargedAt;
  if (!since || !(await toppedUpSince(env.DB, organizationId, since))) return false;
  return !(await underThreshold(env, organizationId, row.thresholdCents));
}

/**
 * When the last recharge started, if it is still being debited. On an Indian
 * card a mandate charge lands ~48 hours after it starts (RBI pre-debit rule),
 * so past the 24-hour cooldown the wallet still looks empty - and without
 * this, a second charge started on day two and both landed (25 Sep 2026).
 * Only a live mandate's successful start counts: a declined attempt carries
 * `lastError` and is retried after the cooldown as before.
 */
export async function rechargePendingSince(
  d1: D1Database,
  row: AutoTopupRow,
  now = new Date(),
): Promise<Date | null> {
  const since = row.subscriptionId && !row.lastError ? row.lastChargedAt : null;
  if (!since || now.getTime() - since.getTime() >= PENDING_RECHARGE_MS) return null;
  return (await toppedUpSince(d1, row.organizationId, since)) ? null : since;
}

/**
 * Take the right to charge, as one compare-and-swap on `lastChargedAt`.
 * Customer turns call `maybeAutoTopUp` concurrently, and a read followed by a
 * write let two of them both see the stale stamp and both charge. Only the
 * request whose write still matches what it read goes on.
 */
async function claimAttempt(d1: D1Database, row: AutoTopupRow, at: Date): Promise<boolean> {
  const db = drizzle(d1, { schema });
  const result = await db
    .update(schema.autoTopup)
    .set({ lastChargedAt: at, lastError: null })
    .where(
      and(
        eq(schema.autoTopup.organizationId, row.organizationId),
        row.lastChargedAt
          ? eq(schema.autoTopup.lastChargedAt, row.lastChargedAt)
          : isNull(schema.autoTopup.lastChargedAt),
      ),
    );
  return result.meta.changes > 0;
}

/** Record an attempt, successful or not, which also starts the cooldown. */
async function noteAttempt(
  d1: D1Database,
  organizationId: string,
  error: string | null,
  at: Date,
): Promise<void> {
  const db = drizzle(d1, { schema });
  await db
    .update(schema.autoTopup)
    .set({ lastChargedAt: at, lastError: error })
    .where(eq(schema.autoTopup.organizationId, organizationId));
}

export type AutoTopupOutcome =
  | { acted: false; reason: "not armed" | "no mandate" | "cooling off" | "in flight" | "above threshold" }
  | { acted: true; amountCents: number; paymentId: string | null }
  | { acted: false; reason: "charge failed"; error: string };

/**
 * Recharge if it is needed, allowed and due.
 *
 * WHAT "LEFT" MEANS, and it is not the wallet balance. A month's usage is
 * charged when the month ends, so mid-month the balance says nothing about
 * what is still owed. What the gate refuses on is balance minus this month's
 * accrual, and a threshold measured against anything else would fire either
 * far too late or never - so this computes the same number the gate does.
 *
 * THE COOLDOWN IS CLAIMED BEFORE THE CHARGE, not after, and claimed as a
 * compare-and-swap (`claimAttempt`): two concurrent requests both reading a
 * stale `lastChargedAt` both charged when it was a plain write. It costs a
 * wasted cooldown window on a failed attempt, which is the cheap direction to
 * be wrong in.
 */
export async function maybeAutoTopUp(
  env: CloudflareEnv,
  organizationId: string,
  now = new Date(),
): Promise<AutoTopupOutcome> {
  const row = await readAutoTopup(env.DB, organizationId);
  if (!row) return { acted: false, reason: "not armed" };
  if (!row.subscriptionId) return { acted: false, reason: "no mandate" };
  if (row.lastChargedAt && now.getTime() - row.lastChargedAt.getTime() < COOLDOWN_MS) {
    return { acted: false, reason: "cooling off" };
  }
  if (await rechargePendingSince(env.DB, row, now)) return { acted: false, reason: "in flight" };

  const [wallet, usage] = await Promise.all([
    readWallet(env.DB, organizationId),
    readMonthUsage(env, organizationId),
  ]);
  // A usage read that failed is not a reason to charge. Being unable to see
  // the accrual means being unable to say whether anything is needed, and the
  // safe answer to that is to do nothing and look again next time.
  if (!usage.ok) return { acted: false, reason: "above threshold" };

  const remainingCents = wallet.balanceCents - priceMonth(usage.usage).totalCents;
  if (remainingCents >= row.thresholdCents) return { acted: false, reason: "above threshold" };

  if (!(await claimAttempt(env.DB, row, now))) return { acted: false, reason: "cooling off" };
  const charged = await chargeOnDemand(env, {
    subscriptionId: row.subscriptionId,
    amountCents: row.amountCents,
    organizationId,
  });
  if (!charged.ok) {
    await noteAttempt(env.DB, organizationId, charged.error, now);
    return { acted: false, reason: "charge failed", error: charged.error };
  }
  // NOTHING IS CREDITED HERE. The `payment.succeeded` webhook writes the
  // wallet row, keyed on Dodo's payment id, exactly as it does for a manual
  // top-up - see the route.
  return { acted: true, amountCents: row.amountCents, paymentId: charged.paymentId };
}
