import type { TeamAgentRow } from "./team-agents";
import { PRIMARY_AGENT_NAME } from "./agent-destroy";

// Task 5 of the onboarding redesign (see .superpowers/sdd/onboarding-redesign-tasks):
// the set of agent DO names it is safe to fan a team-wide RPC out to (used by
// GET /api/team/approvals to poll every agent's pending approvals instead of
// just the hardcoded primary).
//
// The brief's own shape - "for (const a of await team.listAgents())" - is
// right for agents created via Task 3's POST /api/team/agent, but wrong on
// its own for two reasons already documented elsewhere in this codebase:
//
//   1. `agent_default` (PRIMARY_AGENT_NAME) is *not* registered in
//      `team_agents` for most teams today. Nothing writes that row until
//      Task 8's calibration flow ships, or a team goes through offboarding's
//      backfill (see agent-destroy.ts's `needsPrimaryBackfill` doc comment,
//      and server.ts's `ensurePrimaryAgentRegistered`, which is deliberately
//      scoped to the offboarding path only - "a bridge for existing teams,
//      not a second creation path"). A fan-out that trusted the registry
//      alone would return zero approvals for every team that hasn't hit one
//      of those two paths - which today is every team. So the primary is
//      force-included below unless the registry explicitly says it's
//      mid-teardown.
//   2. a row with status 'destroying' must never be RPC'd for anything other
//      than the destroy sequence itself: addressing a Durable Object stub
//      that no longer exists recreates it (Think's onStart reseeds a
//      default task and reschedules its alarm) - agent-destroy.ts calls
//      this out explicitly ("a probe would resurrect a live, scheduled,
//      billing agent as a side effect of checking that it is dead"). Polling
//      a destroying agent's approvals is exactly that probe, so those rows
//      are excluded - including a destroying primary, which is the one case
//      the force-include above must not override.
//
// Pure and DI-free on purpose, same reason as agent-naming.ts/agent-destroy.ts:
// this repo's vitest setup has no @cloudflare/vitest-pool-workers, so this is
// the only shape that's actually testable.
export function agentNamesForFanout(
  agents: readonly Pick<TeamAgentRow, "name" | "status">[],
): string[] {
  const names = new Set(agents.filter((a) => a.status !== "destroying").map((a) => a.name));
  const primaryRow = agents.find((a) => a.name === PRIMARY_AGENT_NAME);
  if (!primaryRow || primaryRow.status !== "destroying") {
    names.add(PRIMARY_AGENT_NAME);
  }
  return [...names];
}
