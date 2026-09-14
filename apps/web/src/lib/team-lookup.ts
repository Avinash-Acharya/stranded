import { eq } from "drizzle-orm";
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
