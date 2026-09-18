// MAY THIS AGENT RUN CODE (18 Sep 2026)?
//
// Tier 2 of the pivot doc's roadmap (§9), and the capability with the most
// gates in front of it in the whole product. Three, and each one is
// answering a different question:
//
//   1. Does this TEAM hold the add-on?      operator's answer, TeamDO
//   2. Has the BUILDER switched it on for   builder's answer, agent_profile
//      this agent?
//   3. Has this team used its day up?       arithmetic, TeamDO
//
// WHY THREE, when browsing needed two. A browser hour is bounded by how
// long a page takes to load. A container bills for every second it is
// AWAKE - including the sixty seconds it sits there after the program
// finished - so the cost of one run is not set by the work, it is set by
// how often runs arrive. That makes it the first capability where we want
// to choose the teams, rather than offer it and cap it.
//
// AND THE ADD-ON IS AN OPERATOR SWITCH, NOT A PLAN TIER, because there is
// no builder billing to hang a tier on: `free-pro.ts` records that there
// is no checkout and no processor, and `DEFAULT_PLAN` is "pro" for every
// account that exists. Gating on a tier nobody is charged for would be a
// gate in name only. Granted per team, by hand, through the same
// platform-admin surface as the kill switch.

/**
 * How many code runs one TEAM may make per day.
 *
 * A PLACEHOLDER, like every other ceiling here - there is no production
 * traffic to size it against. Deliberately the tightest of the three: at
 * the 60-second sleep this Worker sets, 200 runs is at most ~3.4 hours of
 * container uptime for one team in one day, against the 25 GiB-hours the
 * whole ACCOUNT gets included per month. Two busy teams would clear the
 * monthly allowance in a week, which is the number to remember before
 * loosening this.
 */
export const SANDBOX_RUNS_PER_DAY = 200;

/** Whether the builder switched code execution on for this agent.
 *  Defaults closed for a row that predates the column - the same answer
 *  the column's own DEFAULT gives. */
export function sandboxAccessFromRow(
  row: { sandbox_access?: number | null } | null,
): boolean {
  return row?.sandbox_access === 1;
}

/**
 * The whole gate, in one place and in one order.
 *
 * ORDER MATTERS, and it is cheapest-and-most-decisive first. The add-on is
 * a single row read on a Durable Object the turn has already woken, and it
 * is false for almost every team - so on the overwhelming majority of
 * turns this answers without touching anything else. The per-agent grant
 * is already in memory. The day's ceiling is deliberately NOT consulted
 * here: it is spent per CALL, not per turn, so asking it while deciding
 * whether to offer the tool would either consume budget for a tool the
 * model never uses, or cache an answer that is wrong by the time it does.
 */
export async function sandboxAllowed(input: {
  agentGranted: boolean;
  teamHasAddon: () => Promise<boolean>;
}): Promise<boolean> {
  if (!input.agentGranted) return false;
  return input.teamHasAddon();
}

/** What the model is told when the day's runs are gone. A tool RESULT, the
 *  same as the browser ceilings - the limit is ours, not the builder's
 *  mistake, and it must not kill a scheduled run that could still answer
 *  from what it has. */
export function sandboxLimitMessage(): string {
  return `This agent has used its code runs for today (${SANDBOX_RUNS_PER_DAY}). Work from what you already have, and say that you could not run anything.`;
}
