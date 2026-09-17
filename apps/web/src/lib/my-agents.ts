import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";

/**
 * "Which builders' agents does this person use?" - the one D1 question the
 * per-customer dashboard is built on (pivot doc §1/§3, 15 Sep 2026).
 *
 * THE ANSWER ALREADY EXISTED and nothing read it. `end_user` gets a row the
 * first time someone opens any `/<team>/<agent>` page (end-user-token.ts's
 * mint path, self-provisioning with no separate signup), one per person per
 * organization. So the set of teams a person is a customer of is a plain
 * indexed lookup on `end_user.user_id` - no new table, no new index, and no
 * PlatformDO, which public path routing is explicitly forbidden from
 * resolving anything through.
 *
 * WHAT IS DELIBERATELY *NOT* HERE: the agents themselves. `team_agents` lives
 * in agent-side Durable Object SQLite and `web` may not read it - so the
 * caller takes this list of teams and asks the agent Worker once per team
 * (`/api/end-user/overview`). That fan-out is bounded by how many builders one
 * person buys from, which is a small number for a long time yet; if it ever
 * is not, the fix is a cap on this list, not a denormalized copy of another
 * Worker's registry into D1.
 *
 * ONE PERSON, MANY ROLES. Someone can be a builder of one team and a customer
 * of another - pivot doc §7's "shared identity, role by relationship", no
 * `is_builder` flag anywhere. This query says nothing about membership and
 * deliberately does not exclude a team the person also builds on: a builder
 * who uses their own agent from the customer side is a real and useful thing
 * to be able to do, and hiding it would make the dashboard lie about what
 * exists.
 */
export interface EndUserTeam {
  /** The `organization.slug` - the `<team>` segment of every public URL, and
   *  the routing key for the agent Worker calls that follow. */
  slug: string;
  /** The builder's own name for their team, as shown to their customers. */
  name: string;
  /** This person's opaque, per-organization id. NEVER leaves the server: it is
   *  what goes into a capability token's `sub`, and the whole point of it
   *  being per-organization is that two builders cannot compare theirs and
   *  discover they have the same customer (pivot doc §7). */
  endUserId: string;
  /** When they first used anything from this team. */
  since: Date;
  /** The owning `organization.id`. Carried because the callers that have a
   *  slug almost always need the id next, and looking it up again is a second
   *  read of a row this query has already joined. */
  organizationId: string;
}

export async function listEndUserTeams(
  d1: D1Database,
  userId: string,
): Promise<EndUserTeam[]> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({
      slug: schema.organization.slug,
      name: schema.organization.name,
      endUserId: schema.endUser.id,
      since: schema.endUser.createdAt,
      organizationId: schema.endUser.organizationId,
    })
    .from(schema.endUser)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.endUser.organizationId))
    .where(eq(schema.endUser.userId, userId));
  // Oldest relationship first: the dashboard reads as a list of the services
  // this person subscribes to, and a list that reorders itself whenever one of
  // them is used is a list nobody can build muscle memory for.
  return rows.sort((a, b) => a.since.getTime() - b.since.getTime());
}

/**
 * Resolve one team by slug, for this person, WITHOUT creating anything.
 *
 * The distinction from `mintEndUserToken`'s own lookup is the whole reason
 * this exists. That path is the public chat page's, and it is deliberately
 * self-provisioning: a stranger who opens `/acme/triage` gets an `end_user`
 * row written for them on the spot, because that first visit IS the signup.
 * Every dashboard route instead asks about a relationship that must ALREADY
 * exist - "show me my connections for this agent" is not a sentence a stranger
 * can say - so this returns null rather than quietly enrolling somebody into a
 * team they have never used.
 *
 * That also makes it the gate on the end-user MCP endpoint: a coding agent can
 * connect to `/api/mcp/u/<team>` only for a team this person is genuinely a
 * customer of, which is a real, checkable fact rather than a guess.
 */
export async function findEndUserTeamBySlug(
  d1: D1Database,
  params: { userId: string; slug: string },
): Promise<EndUserTeam | null> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({
      slug: schema.organization.slug,
      name: schema.organization.name,
      endUserId: schema.endUser.id,
      since: schema.endUser.createdAt,
      organizationId: schema.endUser.organizationId,
    })
    .from(schema.endUser)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.endUser.organizationId))
    .where(
      and(
        eq(schema.endUser.userId, params.userId),
        // Slugs are stored lowercase by better-auth on create; a slug typed by
        // hand into a URL may not be. Normalised here rather than shape-checked
        // - the value is only ever compared, never interpolated into SQL.
        eq(schema.organization.slug, params.slug.trim().toLowerCase()),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Every entitlement this person holds, as `<slug>/<agentName>` -> status.
 *
 * Derived from the event log rather than stored (`end_user_entitlement_event`
 * is append-only and becomes the billing ledger the day BYOP webhooks exist),
 * so this is "the latest event per pair" and never a column that could drift
 * from the log it summarises.
 *
 * NOTHING IS ENFORCED ON IT YET, here or anywhere, and the dashboard says so
 * in those words rather than drawing a "Subscribed" badge that means nothing.
 * Today every first visit writes one `granted` event noted "comped -
 * pre-billing"; showing that honestly now is what makes the same surface true
 * later, when a builder's webhook starts writing `renewed`/`revoked` and this
 * map starts deciding something.
 */
export async function listEntitlements(
  d1: D1Database,
  endUserIds: readonly string[],
): Promise<Map<string, { agentName: string; status: string; note: string | null; at: Date }>> {
  const result = new Map<string, { agentName: string; status: string; note: string | null; at: Date }>();
  if (endUserIds.length === 0) return result;
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({
      endUserId: schema.endUserEntitlementEvent.endUserId,
      agentName: schema.endUserEntitlementEvent.agentName,
      eventType: schema.endUserEntitlementEvent.eventType,
      note: schema.endUserEntitlementEvent.note,
      occurredAt: schema.endUserEntitlementEvent.occurredAt,
    })
    .from(schema.endUserEntitlementEvent)
    // Bounded by the caller's own ids, never a full-table scan filtered in
    // JS: this table is append-only and never pruned, so it is the one in
    // this schema most certain to grow without limit.
    .where(inArray(schema.endUserEntitlementEvent.endUserId, [...endUserIds]));

  for (const row of rows) {
    const key = `${row.endUserId}/${row.agentName}`;
    const existing = result.get(key);
    // "Most recent event wins" is the whole derivation - see the doc comment.
    if (existing && existing.at.getTime() >= row.occurredAt.getTime()) continue;
    result.set(key, {
      agentName: row.agentName,
      status: row.eventType,
      note: row.note,
      at: row.occurredAt,
    });
  }
  return result;
}
