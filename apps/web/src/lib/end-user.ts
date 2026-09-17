import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";

/**
 * End-user auth (pivot doc §8, build-order item 2, 14 Sep 2026) - see
 * schema.ts's endUser/endUserEntitlementEvent comments for the full design
 * reasoning. This module is the self-serve write path: called from
 * end-user-token.ts's mint route on every mint, with no separate "sign up as
 * an end user" step, the same self-provisioning idiom the MCP OAuth flow
 * already uses.
 */

export type UpsertEndUserResult = { id: string; firstSeen: boolean };

/**
 * `INSERT ... ON CONFLICT DO NOTHING` against end_user's own
 * (organizationId, userId) unique index, then a read-back. Idempotent and
 * cheap to call on every mint (5-minute-TTL tokens are reissued constantly,
 * same as builder tokens) - this guarantees the relationship row exists
 * before the first WS connection is ever attempted, with nothing to forget
 * to call first.
 *
 * `firstSeen: true` only on the call that actually inserted the row - the
 * caller uses that, not a separate query, to decide whether to grant the
 * initial entitlement below.
 */
export async function upsertEndUser(
  d1: D1Database,
  params: { organizationId: string; userId: string },
): Promise<UpsertEndUserResult> {
  const db = drizzle(d1, { schema });
  const id = crypto.randomUUID();
  await db
    .insert(schema.endUser)
    .values({ id, organizationId: params.organizationId, userId: params.userId })
    .onConflictDoNothing({ target: [schema.endUser.organizationId, schema.endUser.userId] });

  const rows = await db
    .select({ id: schema.endUser.id })
    .from(schema.endUser)
    .where(
      and(
        eq(schema.endUser.organizationId, params.organizationId),
        eq(schema.endUser.userId, params.userId),
      ),
    )
    .limit(1);
  const row = rows[0];
  // Can only be missing if the insert above failed for a reason other than
  // the conflict it's guarding against - not a case to paper over.
  if (!row) throw new Error("end-user: upsert did not produce a row");
  return { id: row.id, firstSeen: row.id === id };
}

/**
 * Writes the one-time "granted" event a brand-new end_user row gets - see
 * schema.ts's endUserEntitlementEvent comment for why this is an event log
 * and not a boolean, and why it enforces nothing yet. Called only when
 * upsertEndUser reports firstSeen; a repeat visit must never write a second
 * "granted" event for the same (endUserId, agentName) pair.
 */
export async function grantInitialEntitlement(
  d1: D1Database,
  params: { endUserId: string; agentName: string },
): Promise<void> {
  const db = drizzle(d1, { schema });
  await db.insert(schema.endUserEntitlementEvent).values({
    id: crypto.randomUUID(),
    endUserId: params.endUserId,
    agentName: params.agentName,
    eventType: "granted",
    note: "comped - pre-billing",
  });
}

export type EntitlementStatus =
  | "granted"
  | "renewed"
  | "revoked"
  /** The last charge did not go through. A WARNING STATE, not a locked one:
   *  a processor retries a failed card for days, and access ends by the
   *  grant's own expiry if no payment ever lands - see schema.ts. */
  | "payment_failed"
  | "none";

/**
 * Current status for a (endUserId, agentName) pair, derived as "most recent
 * event ordered by occurredAt" - never a stored column, so there is nothing
 * to keep in sync with the log it summarises. Not called from anywhere yet
 * (nothing enforces entitlements this pass) - exists so a future paywall
 * reads this function rather than re-deriving the query.
 */
export async function currentEntitlementStatus(
  d1: D1Database,
  params: { endUserId: string; agentName: string },
): Promise<EntitlementStatus> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({ eventType: schema.endUserEntitlementEvent.eventType })
    .from(schema.endUserEntitlementEvent)
    .where(
      and(
        eq(schema.endUserEntitlementEvent.endUserId, params.endUserId),
        eq(schema.endUserEntitlementEvent.agentName, params.agentName),
      ),
    )
    .orderBy(desc(schema.endUserEntitlementEvent.occurredAt))
    .limit(1);
  return rows[0]?.eventType ?? "none";
}
