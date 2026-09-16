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

/**
 * Which of a team's agents a CUSTOMER may reach over inbound MCP.
 *
 * The builder's grant (`team_agents.end_user_mcp`, 16 Sep 2026), narrowed from
 * the same fan-out set every other caller uses rather than filtered
 * independently - so an agent can only ever be reachable over MCP if it is
 * reachable at all. Built on `agentNamesForFanout` for the reason
 * `describeAgentRoster` gives for doing the same: a list that advertises a
 * name the guard then rejects is worse than no list.
 *
 * ONE SET, READ ONCE, USED THREE TIMES - the roster in the tool descriptions,
 * the `list_agents` answer, and the name check `ask_agent`/`get_usage` run
 * first. That is what makes the grant a chokepoint rather than a rule three
 * handlers have to remember: a fourth tool added to that server gets the same
 * answer from the same variable, and an agent the builder has not opened up
 * is not merely hidden from the list but unreachable by name.
 */
export function endUserMcpAgentNames(
  agents: readonly Pick<TeamAgentRow, "name" | "status" | "end_user_mcp">[],
): string[] {
  const allowed = new Set(
    agents.filter((a) => a.end_user_mcp === 1).map((a) => a.name),
  );
  return agentNamesForFanout(agents).filter((name) => allowed.has(name));
}

/**
 * Which of a team's agents is THE one, for every route that takes an optional
 * agent name and has to mean something when it is absent.
 *
 * RESOLVED FROM THE REGISTRY FLAG, NOT FROM A CONSTANT (15 Sep 2026). Those
 * routes used to fall back to the literal string `agent_default`, which was
 * correct only for as long as that was every team's primary agent's actual
 * name. A builder now chooses that name during onboarding - it is what their
 * customers see in the public URL - so on a team whose primary is `triage` the
 * old fallback named an agent that does not exist. The callers all validate
 * against `agentNamesForFanout` immediately afterwards, so the symptom was not
 * a stray Durable Object but a flat 404 on approvals, vendor connects and
 * anything else that omitted the name.
 *
 * `null` when the team has no usable primary: no rows, or the only primary is
 * mid-teardown. Every caller already has to handle "no such agent", and
 * inventing a name here would hand `getAgentByName` a string that lazily
 * CREATES the Durable Object it names - the one thing agentNamesForFanout
 * exists to prevent.
 *
 * Falls back to the first live agent rather than giving up when no row carries
 * the flag: a team whose primary is mid-destroy still has agents, and a
 * best-effort answer beats a 404 on every name-optional route until the
 * teardown finishes.
 */
export function primaryAgentName(
  agents: readonly Pick<TeamAgentRow, "name" | "status" | "is_primary">[],
): string | null {
  const live = agents.filter((a) => a.status !== "destroying");
  return live.find((a) => a.is_primary === 1)?.name ?? live[0]?.name ?? null;
}

// The same roster, spelled out for a model rather than for a lookup.
//
// `run_agent`/`get_task` take an optional `agentName` and fall back to the
// primary. Nothing ever told the caller what the alternatives were: the tool
// description was a static string, there is no `list_agents` tool, and the
// only place a team's real names appeared was the error you got for guessing
// one wrong. So a coding agent connected to a five-agent team could either
// hit the primary or discover the other four by failing first - which on a
// product whose entire distribution is one MCP endpoint is the difference
// between a tool being used and a tool being findable.
//
// Built FROM agentNamesForFanout rather than filtering again, so the
// description can only ever advertise names the validation in those two
// handlers already accepts. A description listing an agent the guard then
// rejects would be worse than no description at all.
export function describeAgentRoster(
  agents: readonly Pick<
    TeamAgentRow,
    "name" | "display_name" | "is_primary" | "status" | "purpose"
  >[],
): string {
  const byName = new Map(agents.map((a) => [a.name, a]));
  return agentNamesForFanout(agents)
    .map((name) => {
      const row = byName.get(name);
      // The display name is what a person typed and the `name` is what the
      // parameter takes; they differ (agent-naming.ts slugifies), so both go
      // in - the model needs the second and recognises the team by the first.
      const label =
        row?.display_name && row.display_name !== name ? ` (${row.display_name})` : "";
      // What the agent is FOR. Names alone are a coin flip on a team whose
      // agents are called "Bot 1" and "Bot 2", and the handlers' guard only
      // checks that a name EXISTS - a valid-but-wrong one sails through it.
      // Absent for any agent whose config has not been saved since the column
      // shipped, which degrades to exactly the previous behaviour.
      const purpose = row?.purpose ? ` - ${row.purpose}` : "";
      return `${name}${label}${row?.is_primary ? " [default]" : ""}${purpose}`;
    })
    .join(", ");
}
