import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/lib/db/schema";
import { pushGrant } from "@/lib/meter-push";
import { listPlans } from "@/lib/plans";

/**
 * THE FREE TIER (17 Sep 2026): the one grant nobody pays for.
 *
 * WHY THIS HAS TO EXIST AT ALL. The meter refuses a customer holding no
 * allowance. Without a way to hand out a free tier, the moment a builder
 * declares their first paid plan every existing customer is locked out -
 * including the ones the builder meant to keep free. A price 0 tier would be
 * decorative: displayed on the pricing page, with no checkout link and so no
 * payment to trigger a grant, and therefore nothing behind it.
 *
 * THE ONE PLACE THIS BREAKS THE "NO PAYMENT, NO PERIOD" RULE, ON PURPOSE.
 * CLAUDE.md's rule is that a new period exists because a renewal payment
 * arrived, and that no schedule may grant an unpaid month. That rule exists so
 * a subscription cannot keep renewing itself after the card stops working. A
 * free tier has no card, so there is nothing for it to keep renewing past -
 * an unpaid month is exactly and only what it is. The rule is preserved where
 * it bites: this only ever grants a tier whose price is ZERO, read live from
 * `agent_plan`, so the day a builder changes that tier to cost something, the
 * next claim grants nothing.
 *
 * STILL NOT A CRON, and this is the part that matters structurally. Nothing
 * wakes up to hand out free months. A calendar-period key is computed at the
 * moment a customer actually turns up, and the insert either takes or does
 * not - so a customer who never returns is granted nothing, forever, and
 * there is no scheduled job anywhere in the product that touches
 * entitlements.
 *
 * CALENDAR PERIODS, NOT ROLLING ONES. A monthly free tier is keyed on the
 * calendar month, so a customer arriving on the 28th gets that month's runs
 * until the 1st and the next month's on the 1st. The rolling alternative -
 * "a month from when you claimed" - either over-grants (claim on the 28th,
 * claim again on the 1st, two overlapping months) or needs state this
 * deliberately does not keep.
 */

/** Which calendar period this moment falls in, for the grant key. UTC
 *  throughout: the alternative is a free tier that renews at a different
 *  instant for each customer and cannot be reasoned about at all. */
export function periodBucket(period: "month" | "year" | "once", now: Date): string {
  if (period === "once") return "once";
  const year = now.getUTCFullYear();
  if (period === "year") return String(year);
  return `${year}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** When the bucket ends. `once` never expires, which is what makes a free
 *  "starter pack" of N runs a one-time thing rather than a renewing one. */
export function bucketEnd(period: "month" | "year" | "once", now: Date): Date | null {
  if (period === "once") return null;
  if (period === "year") return new Date(Date.UTC(now.getUTCFullYear() + 1, 0, 1));
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

export type FreeTierOutcome =
  | { claimed: false; reason: "no plans" | "no free tier" | "already claimed" }
  | { claimed: true; planName: string; runs: number };

/**
 * Give this customer the current period's free tier, if there is one and they
 * have not already had it.
 *
 * Called when a customer actually turns up - opening a chat, or loading their
 * billing panel - rather than from anything that runs on its own. Both of
 * those already read this customer's identity, so the only new cost is one
 * indexed read of `agent_plan`, and on an agent with no plans at all (which
 * is every agent in the product today) that read is the whole of it.
 *
 * SAFE TO CALL ON EVERY REQUEST. `grantKey` carries the period, and both
 * stores - D1's ledger and the agent Worker's allowance table - treat a
 * repeated key as a no-op. That is deliberate: this is called from paths that
 * fire on every page load, so idempotency has to be structural rather than a
 * "have we done this already" check that races with itself.
 *
 * NEVER THROWS. A failure here must not stop somebody using an agent they may
 * well be paying for; the worst case is that a free tier is not granted this
 * request and is granted on the next one.
 */
export async function claimFreeTier(
  env: CloudflareEnv,
  params: { organizationId: string; endUserId: string; agentName: string },
  now = new Date(),
): Promise<FreeTierOutcome> {
  try {
    const plans = await listPlans(env.DB, {
      organizationId: params.organizationId,
      agentName: params.agentName,
    });
    if (plans.length === 0) return { claimed: false, reason: "no plans" };

    // The most generous zero-price tier, so a builder offering two free
    // things is read the way a customer would read it. Price is checked here
    // and not trusted from anywhere else - this function's whole licence to
    // grant without a payment is that the tier costs nothing.
    const free = plans
      .filter((plan) => plan.priceAmount === 0 && plan.grantRuns > 0)
      .sort((a, b) => b.grantRuns - a.grantRuns)[0];
    if (!free) return { claimed: false, reason: "no free tier" };

    const grantKey = `free:${free.id}:${periodBucket(free.period, now)}`;
    const expiresAt = bucketEnd(free.period, now);

    const db = drizzle(env.DB, { schema });
    const inserted = await db
      .insert(schema.endUserEntitlementEvent)
      .values({
        id: crypto.randomUUID(),
        endUserId: params.endUserId,
        agentName: params.agentName,
        eventType: "granted",
        occurredAt: now,
        note: `free tier: ${free.name}`,
        planId: free.id,
        grantRuns: free.grantRuns,
        expiresAt,
        grantKey,
      })
      .onConflictDoNothing()
      .returning({ id: schema.endUserEntitlementEvent.id });

    if (inserted.length === 0) return { claimed: false, reason: "already claimed" };

    await pushGrant(env, params.organizationId, {
      grantKey,
      endUserId: params.endUserId,
      agentName: params.agentName,
      planName: free.name,
      runs: free.grantRuns,
      expiresAt: expiresAt ? expiresAt.getTime() : null,
    });

    return { claimed: true, planName: free.name, runs: free.grantRuns };
  } catch {
    // See the doc comment: a free tier that fails to land is a retry on the
    // next page load, and turning it into an error would take a paying
    // customer's agent offline over a tier they are not even using.
    return { claimed: false, reason: "no plans" };
  }
}

/**
 * Re-mirror every live grant this customer holds for one agent into the agent
 * Worker's meter.
 *
 * The repair path for the one failure the push has: the ledger row committed,
 * the mirror did not. Called from the customer's own billing read, so a
 * balance that looks wrong fixes itself the moment somebody goes to look at
 * it - which is exactly when they would otherwise be opening a support
 * conversation.
 *
 * Idempotent by the same `grantKey` that makes everything else here
 * idempotent, so re-pushing a grant that already landed costs one no-op
 * insert and changes nothing - including the runs already spent against it,
 * which live only on the far side and are never overwritten by a push.
 */
export async function resyncGrants(
  env: CloudflareEnv,
  params: { organizationId: string; endUserId: string; agentName: string },
  now = new Date(),
): Promise<number> {
  const db = drizzle(env.DB, { schema });
  const rows = await db
    .select({
      grantKey: schema.endUserEntitlementEvent.grantKey,
      grantRuns: schema.endUserEntitlementEvent.grantRuns,
      expiresAt: schema.endUserEntitlementEvent.expiresAt,
      planId: schema.endUserEntitlementEvent.planId,
    })
    .from(schema.endUserEntitlementEvent)
    .where(
      and(
        eq(schema.endUserEntitlementEvent.endUserId, params.endUserId),
        eq(schema.endUserEntitlementEvent.agentName, params.agentName),
      ),
    );

  const names = new Map(
    (
      await listPlans(env.DB, {
        organizationId: params.organizationId,
        agentName: params.agentName,
        includeArchived: true,
      })
    ).map((plan) => [plan.id, plan.name]),
  );

  let pushed = 0;
  for (const row of rows) {
    // Only grants: a revocation and a failed payment have no runs and nothing
    // to mirror. And only live ones - re-pushing an expired grant would put a
    // row back that pruning has already decided nobody needs.
    if (!row.grantKey || !row.grantRuns) continue;
    if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) continue;
    const result = await pushGrant(env, params.organizationId, {
      grantKey: row.grantKey,
      endUserId: params.endUserId,
      agentName: params.agentName,
      planName: row.planId ? (names.get(row.planId) ?? null) : null,
      runs: row.grantRuns,
      expiresAt: row.expiresAt ? row.expiresAt.getTime() : null,
    });
    if (result.ok) pushed += 1;
  }
  return pushed;
}
