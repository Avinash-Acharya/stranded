import { desc, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";

/**
 * The cross-team half of pivot doc §10's "visibility into what is running".
 *
 * WHY THIS LIVES IN `web` AND NOT IN `agent`. The kill switch shipped first
 * (15 Sep 2026) and is scoped to one team per call, because suspending needs
 * a team id the operator already has. Answering "what is running *on the
 * platform*" needs the opposite: the list of every team, which exists in
 * exactly one place - web's D1 `organization` table. The agent Worker cannot
 * read it (`agent` never reads D1 is a standing rule, and the only
 * cross-team object it owns - PlatformDO - is already the hardest scaling
 * ceiling in the system and must not grow a registry of every agent). So the
 * index is not built at all: the team list is read where it lives, and the
 * per-team rows are fetched from the Worker that owns them.
 *
 * THE SECRET STAYS IN ONE WORKER. `PLATFORM_ADMIN_SECRET` is hand-typed, and
 * only whoever runs this deployment holds it; a second copy on `web` would
 * mean two things to rotate and two places to leak it from. These routes
 * therefore take the secret from the caller's own header, verify it against
 * `agent` via `/admin/whoami` over the AGENT service binding, and forward
 * that same header on every per-team call. Nothing is stored here.
 */

const WHOAMI_PATH = "https://agent/admin/whoami";

export const PLATFORM_ADMIN_HEADER = "x-platform-admin-secret";

/**
 * How many teams one call may fan out over.
 *
 * Both Workers run with `limits.subrequests: 200`, and a page of this size
 * costs one subrequest per team plus the verification call plus D1 - so the
 * ceiling is a comfortable distance away rather than a thing to tune. It is
 * also roughly a screenful in the operator console, which is the only client
 * this has.
 */
export const PLATFORM_PAGE_LIMIT = 25;
export const PLATFORM_MAX_LIMIT = 50;

export type PlatformAdminCheck =
  | { ok: true; secret: string }
  | { ok: false; status: number; error: string };

/**
 * Verifies the caller holds `PLATFORM_ADMIN_SECRET`, by asking the Worker
 * that actually has it.
 *
 * A network/binding failure is reported as 502 and NOT as a pass - a route
 * that fell open when `agent` was unreachable would turn a deploy blip into
 * an unauthenticated listing of every team on the platform.
 */
export async function verifyPlatformAdmin(
  agent: Fetcher,
  headers: Headers,
): Promise<PlatformAdminCheck> {
  const secret = headers.get(PLATFORM_ADMIN_HEADER);
  // Rejected here rather than sent on: an empty header is never valid, and
  // there is no reason to spend a subrequest proving it.
  if (!secret) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  let res: Response;
  try {
    res = await agent.fetch(WHOAMI_PATH, {
      headers: { [PLATFORM_ADMIN_HEADER]: secret },
    });
  } catch {
    return { ok: false, status: 502, error: "Could not reach the agent Worker" };
  }
  if (res.status === 200) {
    return { ok: true, secret };
  }
  if (res.status === 401) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  return { ok: false, status: 502, error: `Agent Worker returned ${res.status}` };
}

export type PlatformTeamRow = {
  teamId: string;
  slug: string;
  name: string;
  createdAt: string | null;
  memberCount: number;
};

/**
 * One page of teams, newest first, with each team's member count.
 *
 * OFFSET PAGINATION, DELIBERATELY. A keyset cursor is the right answer for a
 * public feed; this is an operator console over a table that has tens of
 * rows and will have hundreds, read by one person at a time, and offset is
 * the shape whose "page 3 of 7" the reader can act on. If this ever grows
 * past the point where the offset scan matters, the table has bigger news in
 * it than the pagination.
 */
export async function listPlatformTeams(
  d1: D1Database,
  opts: { limit?: number; offset?: number } = {},
): Promise<{ teams: PlatformTeamRow[]; total: number; limit: number; offset: number }> {
  const limit = clampLimit(opts.limit);
  const offset = Math.max(0, Math.trunc(opts.offset ?? 0) || 0);
  const db = drizzle(d1, { schema });

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)` })
    .from(schema.organization);

  const rows = await db
    .select({
      teamId: schema.organization.id,
      slug: schema.organization.slug,
      name: schema.organization.name,
      createdAt: schema.organization.createdAt,
      memberCount: sql<number>`(
        select count(*) from ${schema.member}
        where ${schema.member.organizationId} = ${schema.organization.id}
      )`,
    })
    .from(schema.organization)
    .orderBy(desc(schema.organization.createdAt))
    .limit(limit)
    .offset(offset);

  return {
    teams: rows.map((row) => ({
      teamId: row.teamId,
      slug: row.slug,
      name: row.name,
      // `timestamp_ms` mode hands back a Date; the wire format everywhere
      // else in this product is an ISO string, so it is one here too.
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : null,
      memberCount: Number(row.memberCount ?? 0),
    })),
    total: Number(total ?? 0),
    limit,
    offset,
  };
}

export function clampLimit(value: number | undefined): number {
  if (!Number.isFinite(value ?? NaN)) return PLATFORM_PAGE_LIMIT;
  const n = Math.trunc(value as number);
  if (n < 1) return 1;
  if (n > PLATFORM_MAX_LIMIT) return PLATFORM_MAX_LIMIT;
  return n;
}

export type PlatformAgentRow = {
  name: string;
  displayName: string | null;
  status: string;
  purpose: string | null;
  taskCount: number | null;
  scheduleSummary: string | null;
  createdAt: string | null;
  suspendedAt: string | null;
  suspendedReason: string | null;
};

export type PlatformTeamAgents = PlatformTeamRow & {
  agents: PlatformAgentRow[];
  /** Set when this one team's fetch failed; `agents` is then empty. */
  error: string | null;
};

/**
 * Fans out over one page of teams and collects each one's agent registry
 * from `agent`'s existing `/admin/agents?teamId=` route.
 *
 * ONE TEAM'S FAILURE IS THAT TEAM'S FAILURE. Each result carries its own
 * `error` rather than rejecting the page, because the reason an operator
 * opens this screen is usually that something is already wrong - a view that
 * goes blank when one TeamDO is unhappy is useless exactly when it is needed.
 *
 * WHAT THIS DOES NOT DO: create anything. `/admin/agents` addresses a TeamDO
 * by id, and addressing one creates it - but every id here came out of D1's
 * `organization` table, so each of these DOs already exists by definition.
 * That is the difference between this route and typing a team id by hand
 * into the kill switch, which the kill switch's own comment warns about.
 */
export async function fetchPlatformAgents(
  agent: Fetcher,
  secret: string,
  teams: PlatformTeamRow[],
): Promise<PlatformTeamAgents[]> {
  return Promise.all(
    teams.map(async (team) => {
      try {
        const res = await agent.fetch(
          `https://agent/admin/agents?teamId=${encodeURIComponent(team.teamId)}`,
          { headers: { [PLATFORM_ADMIN_HEADER]: secret } },
        );
        if (!res.ok) {
          return { ...team, agents: [], error: `agent Worker returned ${res.status}` };
        }
        const data = await res.json<{ agents?: PlatformAgentRow[] }>();
        return { ...team, agents: data.agents ?? [], error: null };
      } catch (error) {
        return {
          ...team,
          agents: [],
          error: error instanceof Error ? error.message : "unknown error",
        };
      }
    }),
  );
}

/** Platform-wide counts for the header of the operator view. */
export function summarizePlatformAgents(teams: PlatformTeamAgents[]): {
  teams: number;
  agents: number;
  active: number;
  suspended: number;
  archived: number;
  failed: number;
} {
  let agents = 0;
  let active = 0;
  let suspended = 0;
  let archived = 0;
  let failed = 0;
  for (const team of teams) {
    if (team.error) failed += 1;
    for (const row of team.agents) {
      agents += 1;
      // Suspension is checked FIRST and is not a status value - it is its own
      // column precisely so an operator action cannot be cleared by a builder
      // archiving and unarchiving. A suspended agent counts as suspended here
      // whatever its status says.
      if (row.suspendedAt) suspended += 1;
      else if (row.status === "archived") archived += 1;
      else active += 1;
    }
  }
  return { teams: teams.length, agents, active, suspended, archived, failed };
}
