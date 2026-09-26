import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";
import { summariseLedger, type LedgerRow } from "./entitlements";
import type { PlanPeriod } from "./plans";

// EVERY PLAN THIS PERSON IS ON, ACROSS EVERY OPERATOR (22 Sep 2026).
//
// WHY IT IS ONE D1 READ AND NO DURABLE OBJECT. A customer's per-agent Billing
// tab asks the operator's own TeamDO what is LEFT, because only the meter
// knows what has been spent. This page asks a different question - what am I
// on, what does it cost, and when does the next payment fall due - and every
// part of that answer was written by a webhook into D1. Answering it from the
// ledger means one query for a page listing every operator, instead of one
// Durable Object wake per row.
//
// SO THIS PAGE NEVER SHOWS A BALANCE, deliberately. Two numbers that look
// alike and come from different stores, side by side, is how a customer
// learns to trust neither. Runs remaining is on the agent's own Billing tab
// and stays there; this is the calendar.
//
// "RENEWS" IS A DUE DATE, NEVER A PROMISE. Nothing renews on a timer here - a
// new period exists because the next payment arrived (CLAUDE.md), so what the
// column really says is when the current grant dies. The page says that in
// words rather than only in this comment.

export type SubscriptionRow = {
  teamSlug: string;
  teamName: string;
  agentName: string;
  /** The tier the live grant came from, or null for a comped or pre-tier row
   *  that carries no `plan_id`. */
  planName: string | null;
  priceAmount: number | null;
  currency: string | null;
  period: PlanPeriod | null;
  /** Runs granted by every grant that has not expired - the same arithmetic
   *  the Billing tab does, from the same function. */
  granted: number;
  /** ISO. When the soonest-expiring live grant runs out. Null means nothing
   *  expires, which is what a prepaid pack is. */
  renewsAt: string | null;
  cancelled: boolean;
  paymentFailed: boolean;
  /** THE ONLY EXIT (22 Sep 2026). This operator's own Stripe customer
   *  portal, or null when they have not pasted one. Stranded holds no key to
   *  anybody's processor, so cancelling is somewhere we can point rather than
   *  something we can do - and a customer who cannot find the door reaches
   *  for their bank instead. Not a secret: the portal mails a one-time code
   *  to whatever address is typed into it, so the link authenticates nobody. */
  portalUrl: string | null;
};

export type SubscriptionSort = "renewal" | "price-high" | "price-low" | "operator";
export type SubscriptionFilter = "all" | "due-soon" | "month" | "year" | "once" | "attention";

/** A renewal inside this many days is "due soon" - the filter's whole
 *  definition, and a constant rather than a setting because a customer
 *  picking their own window is a preference nobody has. */
export const DUE_SOON_DAYS = 14;

export function daysUntil(renewsAt: string | null, now: Date): number | null {
  if (!renewsAt) return null;
  const at = Date.parse(renewsAt);
  if (Number.isNaN(at)) return null;
  return Math.ceil((at - now.getTime()) / 86_400_000);
}

/** Price in a comparable unit. Minor units differ per currency, so two
 *  currencies are not strictly comparable - sorting on the raw number is
 *  honest enough for a list somebody is scanning, and an unpriced row sorts
 *  last in both directions rather than reading as free. */
function priceKey(row: SubscriptionRow): number | null {
  return typeof row.priceAmount === "number" ? row.priceAmount : null;
}

export function sortSubscriptions(
  rows: readonly SubscriptionRow[],
  sort: SubscriptionSort,
): SubscriptionRow[] {
  const out = [...rows];
  if (sort === "operator") {
    out.sort(
      (a, b) => a.teamName.localeCompare(b.teamName) || a.agentName.localeCompare(b.agentName),
    );
    return out;
  }
  if (sort === "price-high" || sort === "price-low") {
    const direction = sort === "price-high" ? -1 : 1;
    out.sort((a, b) => {
      const left = priceKey(a);
      const right = priceKey(b);
      // A row with no price attached is not a free row, it is a row we cannot
      // price. It goes to the bottom of both directions rather than topping
      // the cheap list.
      if (left === null && right === null) return a.agentName.localeCompare(b.agentName);
      if (left === null) return 1;
      if (right === null) return -1;
      return (left - right) * direction;
    });
    return out;
  }
  out.sort((a, b) => {
    // Soonest first, and "never expires" last: a pack with no end date is not
    // a renewal due in the year 9999.
    if (a.renewsAt === null && b.renewsAt === null) return a.agentName.localeCompare(b.agentName);
    if (a.renewsAt === null) return 1;
    if (b.renewsAt === null) return -1;
    return a.renewsAt.localeCompare(b.renewsAt);
  });
  return out;
}

export function filterSubscriptions(
  rows: readonly SubscriptionRow[],
  filter: SubscriptionFilter,
  now: Date,
): SubscriptionRow[] {
  if (filter === "all") return [...rows];
  if (filter === "attention") return rows.filter((row) => row.cancelled || row.paymentFailed);
  if (filter === "due-soon") {
    return rows.filter((row) => {
      const days = daysUntil(row.renewsAt, now);
      return days !== null && days <= DUE_SOON_DAYS;
    });
  }
  return rows.filter((row) => row.period === filter);
}

type QueryRow = {
  teamSlug: string;
  teamName: string;
  endUserId: string;
  agentName: string;
  eventType: string;
  occurredAt: Date;
  grantRuns: number | null;
  expiresAt: Date | null;
  planName: string | null;
  priceAmount: number | null;
  currency: string | null;
  period: string | null;
  portalUrl: string | null;
};

/**
 * Every agent this person holds a billing history with.
 *
 * ONE QUERY, and the per-pair answer is `summariseLedger` - the same pure
 * function the per-agent Billing tab and the builder's customer list both
 * run, so the three surfaces cannot disagree about what "granted" means. A
 * GROUP BY re-implementing its expiry rule in SQL would be a fourth opinion.
 */
export async function listSubscriptions(
  d1: D1Database,
  params: { userId: string; now?: Date },
): Promise<SubscriptionRow[]> {
  const db = drizzle(d1, { schema });
  const now = params.now ?? new Date();

  const mine = await db
    .select({ id: schema.endUser.id })
    .from(schema.endUser)
    .where(eq(schema.endUser.userId, params.userId));
  const endUserIds = mine.map((row) => row.id);
  if (endUserIds.length === 0) return [];

  const rows: QueryRow[] = await db
    .select({
      teamSlug: schema.organization.slug,
      teamName: schema.organization.name,
      endUserId: schema.endUserEntitlementEvent.endUserId,
      agentName: schema.endUserEntitlementEvent.agentName,
      eventType: schema.endUserEntitlementEvent.eventType,
      occurredAt: schema.endUserEntitlementEvent.occurredAt,
      grantRuns: schema.endUserEntitlementEvent.grantRuns,
      expiresAt: schema.endUserEntitlementEvent.expiresAt,
      planName: schema.agentPlan.name,
      priceAmount: schema.agentPlan.priceAmount,
      currency: schema.agentPlan.currency,
      period: schema.agentPlan.period,
      // LEFT-joined by ORGANIZATION, not by plan: the portal belongs to the
      // builder's Stripe account, so every agent an operator sells shares one
      // - the same reason `processor_endpoint` is keyed per team.
      portalUrl: schema.processorEndpoint.portalUrl,
    })
    .from(schema.endUserEntitlementEvent)
    .innerJoin(schema.endUser, eq(schema.endUser.id, schema.endUserEntitlementEvent.endUserId))
    .innerJoin(schema.organization, eq(schema.organization.id, schema.endUser.organizationId))
    // LEFT, because a comped row and every row written before tiers existed
    // carry no `plan_id`. Those are real entitlements with no price attached,
    // and dropping them would hide an agent somebody actually holds.
    .leftJoin(schema.agentPlan, eq(schema.agentPlan.id, schema.endUserEntitlementEvent.planId))
    .leftJoin(
      schema.processorEndpoint,
      eq(schema.processorEndpoint.organizationId, schema.endUser.organizationId),
    )
    // Bounded by this person's own ids, never a scan of an append-only table.
    .where(inArray(schema.endUserEntitlementEvent.endUserId, endUserIds));

  const groups = new Map<string, QueryRow[]>();
  for (const row of rows) {
    const key = `${row.endUserId}/${row.agentName}`;
    const existing = groups.get(key);
    if (existing) existing.push(row);
    else groups.set(key, [row]);
  }

  const out: SubscriptionRow[] = [];
  for (const group of groups.values()) {
    // `summariseLedger` documents that it reads rows newest first - the first
    // one is also "the most recent thing that happened".
    group.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
    const ledger: LedgerRow[] = group.map((row) => ({
      eventType: row.eventType,
      grantRuns: row.grantRuns,
      expiresAt: row.expiresAt,
    }));
    const balance = summariseLedger(ledger, now);
    // The tier behind a grant that is still alive - not simply the newest
    // event, which may well be the revocation or the failed charge. The PAID
    // one when there are several (27 Sep 2026): beside a free tier, the row
    // is about what this person pays for, and a free refill landing after a
    // pack must not turn the row into "Free". Newest first among equals,
    // because the sort is stable.
    const live = group
      .filter(
        (row) =>
          (row.eventType === "granted" || row.eventType === "renewed") &&
          (row.expiresAt === null || row.expiresAt.getTime() > now.getTime()) &&
          row.planName !== null,
      )
      .sort((a, b) => (b.priceAmount ?? 0) - (a.priceAmount ?? 0))[0];
    const first = group[0]!;
    out.push({
      teamSlug: first.teamSlug,
      teamName: first.teamName,
      agentName: first.agentName,
      planName: live?.planName ?? null,
      priceAmount: live?.priceAmount ?? null,
      currency: live?.currency ?? null,
      period: (live?.period as PlanPeriod | undefined) ?? null,
      granted: balance.granted,
      // THAT tier's own end, not the soonest across everything held: a pack
      // beside a free tier read "Pack · $5 · runs out 1 Oct" - the free
      // refill's date under a pack that never expires.
      renewsAt: live ? (live.expiresAt?.toISOString() ?? null) : balance.resetsAt,
      cancelled: balance.cancelled,
      paymentFailed: balance.paymentFailed,
      portalUrl: first.portalUrl,
    });
  }
  return sortSubscriptions(out, "renewal");
}
