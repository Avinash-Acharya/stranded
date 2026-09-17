import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";

/**
 * Resolves the `{team}` path segment of a public agent URL
 * (`/<team-slug>/<agent>`, build-order item 3) to a real `organizationId`.
 *
 * `organization.slug` is UNIQUE across the whole deployment (schema.ts), so
 * this is a plain indexed lookup - no PlatformDO involved, and no new global
 * index needed. Same "caller names what it wants, the server re-derives it"
 * shape as mcp-team.ts's selectMcpTeam, but simpler: there is no membership
 * to check here, because a public agent page has no notion of who may look
 * it up. A miss is not distinguished from "exists but something else is
 * wrong" - the caller renders a plain 404 either way, so there is nothing
 * for this function to leak by being more specific.
 */
export async function resolveTeamIdBySlug(
  d1: D1Database,
  slug: string,
): Promise<{ teamId: string } | null> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({ id: schema.organization.id })
    .from(schema.organization)
    .where(eq(schema.organization.slug, slug))
    .limit(1);
  const row = rows[0];
  return row ? { teamId: row.id } : null;
}

/**
 * The other direction: an `organizationId` (what a builder session carries) to
 * the slug its public URLs are built from.
 *
 * Needed because the builder's own app knows which team is active but not what
 * it is called in a URL, and anything that has to reach the CUSTOMER side of
 * that team - minting an end-user token to read a demo transcript, linking to
 * an agent's public page - is addressed by slug. Null where a team somehow has
 * none; every caller treats that as "no public address", which is what it is.
 */
export async function resolveTeamSlugById(
  d1: D1Database,
  organizationId: string,
): Promise<string | null> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({ slug: schema.organization.slug })
    .from(schema.organization)
    .where(eq(schema.organization.id, organizationId))
    .limit(1);
  return rows[0]?.slug ?? null;
}

/**
 * The organization behind a public slug, but only if this person is on its
 * team - the check behind a builder previewing their own unpublished listing.
 *
 * Returns the id so the caller can go straight on to read the draft, which is
 * the only thing this is for: one query answers "may you" and "which one" at
 * once, and there is no way to get the id back without passing the check.
 *
 * ROLE IS NOT CHECKED, deliberately. A plain member can already read this
 * agent's whole config in the builder app; a preview of copy they can see
 * anyway protects nothing. Publishing is the owner/admin action, and that gate
 * is on the route that writes.
 */
export async function memberOrgIdBySlug(
  d1: D1Database,
  params: { userId: string; slug: string },
): Promise<string | null> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({ id: schema.organization.id })
    .from(schema.organization)
    .innerJoin(schema.member, eq(schema.member.organizationId, schema.organization.id))
    .where(
      and(eq(schema.organization.slug, params.slug), eq(schema.member.userId, params.userId)),
    )
    .limit(1);
  return rows[0]?.id ?? null;
}
