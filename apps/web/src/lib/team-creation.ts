import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";

/**
 * One team created per user (KB §14c item 8) - the single definition of that
 * rule, called by both the enforcement hook (auth.ts's
 * beforeCreateOrganization) and the UI that decides whether to offer "New
 * team" at all. Two call sites, one predicate, so the button and the server
 * can never disagree about who is allowed to create.
 *
 * Two signals, not one, and the second is the load-bearing half:
 *
 * 1. `organization.createdBy` - recorded at creation, exact, but only for
 *    organizations created after that column shipped.
 * 2. An `owner` membership anywhere.
 *
 * Live-caught (Aug 2026): the cap shipped on signal 1 alone and bound
 * nobody. Confirmed by querying production - `created_by` is NULL on every
 * organization that existed before the column, which is all of them, so
 * every owner still saw "New team" and, worse, could actually create a
 * second one. Signal 2 fixes that without a data migration: it is true for
 * pre-migration rows too, since a creator has always been written in as
 * `owner`.
 *
 * Signal 2 is only safe to treat as "created it" because owner is no longer
 * a grantable role (auth.ts's beforeUpdateMemberRole /
 * beforeCreateInvitation) - nobody can be made an owner of a team they
 * didn't create, so an owner membership cannot be a false positive. If
 * ownership transfer is ever built, revisit this: the two signals would
 * diverge and `createdBy` becomes the truthful one again.
 *
 * Roles are stored as a comma-joined string by better-auth, so this splits
 * rather than comparing the whole value - matching their own creatorRole
 * checks in crud-members.mjs.
 */
export async function userAlreadyOwnsATeam(d1: D1Database, userId: string): Promise<boolean> {
  const db = drizzle(d1, { schema });
  const [created, memberships] = await Promise.all([
    db
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(eq(schema.organization.createdBy, userId))
      .limit(1),
    db
      .select({ role: schema.member.role })
      .from(schema.member)
      .where(eq(schema.member.userId, userId)),
  ]);
  if (created.length > 0) return true;
  return memberships.some((m) => m.role.split(",").includes("owner"));
}
