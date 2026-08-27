import type { TeamAgentRow } from "./team-agents";

// The set of agent DO names it is safe to fan a team-wide RPC out to (used by
// GET /api/team/approvals to poll every agent's pending approvals, and by
// every route that validates a `:name` path segment before addressing a DO).
//
// No name is ever force-included here, including the primary
// (`agent_default`, agent-destroy.ts's PRIMARY_AGENT_NAME) - a team's
// registry (`team_agents`, written only by registerAndTouchAgent) is the one
// source of truth for "this agent actually exists." Addressing a DO that
// isn't in the registry (getAgentByName lazily *creates* the Durable Object
// on first contact, and Think's onStart seeds a default task and schedules
// its alarm) would form a live, scheduled agent as a side effect of a GET or
// a background poll instead of a real user action - exactly the "no agent
// forms until the user makes one" invariant every caller of this function
// needs to hold.
//
// A row with status 'destroying' is also excluded: addressing a Durable
// Object stub that no longer exists recreates it the same way an unregistered
// name would, so RPCing (or polling) a destroying agent for anything other
// than the destroy sequence itself resurrects a DO offboarding is actively
// tearing down.
//
// Pure and DI-free on purpose, same reason as agent-naming.ts/agent-destroy.ts:
// this repo's vitest setup has no @cloudflare/vitest-pool-workers, so this is
// the only shape that's actually testable.
export function agentNamesForFanout(
  agents: readonly Pick<TeamAgentRow, "name" | "status">[],
): string[] {
  return agents.filter((a) => a.status !== "destroying").map((a) => a.name);
}
