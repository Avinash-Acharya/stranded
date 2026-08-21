import { PRIMARY_AGENT_NAME } from "./agent-destroy";
import { agentsWithPrimaryFallback } from "./agent-fanout";
import type { TeamAgentRow } from "./team-agents";

// Task 3 of the onboarding redesign (see .superpowers/sdd/onboarding-redesign-tasks):
// a pure, unit-testable slug generator for agent names, plus the
// "is this creation allowed" decision (plan limit + uniqueness) the new
// POST /api/team/agent route (server.ts) delegates to. Global Constraint 3
// makes the slug a one-shot decision, not a rename-later field: the
// returned name becomes the agent's Durable Object id (`${teamId}:${name}`)
// the moment `registerAgent` writes it, and never changes after that. Kept
// as a standalone module (no Workers-only API, no DO access, only a
// type-only import from team-agents.ts) so it's directly testable against
// plain arrays - the same "extract the pure logic" idiom agent-profile.ts
// and team-agents.ts already use in this codebase (this repo's vitest setup
// has no @cloudflare/vitest-pool-workers, so server.ts's route bodies
// themselves aren't unit-testable).

/**
 * Lowercases, collapses runs of anything that isn't [a-z0-9] into a single
 * hyphen, and trims leading/trailing hyphens. A display name that's empty or
 * entirely punctuation/whitespace (e.g. "" or "!!!") would otherwise slugify
 * to "" - falls back to "agent" so the DO-id segment is never empty.
 */
export function slugify(displayName: string): string {
  const slug = displayName
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "agent";
}

export interface UniqueAgentNameResult {
  name: string;
  /** True if the literal slug of `displayName` collided with an existing
   * agent name and a numeric suffix had to be appended - callers use this to
   * tell the caller a different name than requested was actually used. */
  suffixed: boolean;
}

/**
 * Resolves `slugify(displayName)` against a team's existing agent names,
 * appending -2, -3, ... until unique. Per the plan's "clear rejection with a
 * suggested alternative" - an auto-resolved suffix is acceptable here (the
 * caller surfaces the final name back to the UI); this never silently
 * collides two agents onto the same DO id.
 */
export function uniqueAgentName(
  displayName: string,
  existingNames: readonly string[],
): UniqueAgentNameResult {
  const base = slugify(displayName);
  const existing = new Set(existingNames);
  if (!existing.has(base)) return { name: base, suffixed: false };

  let suffix = 2;
  while (existing.has(`${base}-${suffix}`)) suffix++;
  return { name: `${base}-${suffix}`, suffixed: true };
}

export type AgentCreationPlan =
  | { ok: true; name: string; displayName: string; suffixed: boolean }
  | { ok: false; status: number; error: string };

/**
 * The full "is this creation allowed" decision for POST /api/team/agent,
 * given a team's current registry rows (`team.listAgents()`), the token's
 * `maxAgents` claim, and the requested display name. Role gating happens
 * one layer up in server.ts, before this is ever called (and before any
 * registry read at all) - everything here assumes the caller already
 * cleared that check. Checks the plan limit *before* resolving slug
 * uniqueness so a rejected request never even computes a name that would
 * then go unused - not load-bearing, just avoids doing extra work for a
 * request that's about to be rejected either way.
 *
 * Final whole-branch review finding: `existingAgents` is run through
 * `agentsWithPrimaryFallback` (agent-fanout.ts) before either check below -
 * a legacy team whose primary was never backfilled into `team_agents` has a
 * real, running `agent_default` DO that `team.listAgents()` doesn't know
 * about. Without this, `activeCount` undercounts by one for exactly that
 * team, and a free-tier team (maxAgents: 1) could create a *second* agent
 * via "+ New agent" without ever hitting its real cap.
 */
export function planAgentCreation(
  existingAgents: readonly Pick<TeamAgentRow, "name" | "status">[],
  maxAgents: number,
  displayName: string,
): AgentCreationPlan {
  const agents = agentsWithPrimaryFallback(existingAgents, () => ({
    name: PRIMARY_AGENT_NAME,
    status: "active" as const,
  }));
  const activeCount = agents.filter((a) => a.status === "active").length;
  if (activeCount >= maxAgents) {
    return {
      ok: false,
      status: 409,
      error: `This team's plan allows up to ${maxAgents} agent(s) - archive one or upgrade to add another.`,
    };
  }

  const { name, suffixed } = uniqueAgentName(
    displayName,
    agents.map((a) => a.name),
  );
  return { ok: true, name, displayName, suffixed };
}
