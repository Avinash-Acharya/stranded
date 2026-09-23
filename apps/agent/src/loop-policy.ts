// WHAT ENDS A TURN THAT WILL NOT END ITSELF.
//
// Two ceilings: tokens and wall clock. Confirmed against the `ai` package's
// types: every `stopWhen` predicate is handed every completed step's full
// StepResult (usage, toolCalls, content) and ends the turn by returning true.
//
// Lifted out of server.ts on 22 Sep 2026 so the arithmetic could be tested
// without a Workers runtime, which is the only reason this file exists.
// Anything needing the Durable Object belongs back in server.ts.
//
// WHOSE LIMIT IS WHICH (owner, 23 Sep 2026). The token budget spends the
// BUILDER's model key, so the builder sets it per agent
// (`agent_profile.turn_token_budget`); TOKEN_CEILING is only the default.
// The wall clock holds OUR Durable Object awake, so it stays ours and fixed.
// The old ten-tool-call ceiling is gone: every tool call is a model step and
// every model step resends the transcript, so the token budget already
// bounds a loop of cheap calls - the count was a second, blunter copy of the
// same limit, and it was the one that ended real jobs mid-way.
//
// A TURN ENDS ON AN ANSWER, NOT ON A TOOL STEP. `shouldWrapUp` goes true
// before the hard stop; server.ts's `beforeStep` then takes the tools away
// (toolChoice "none") so the next step has to be words. The hard stop sits
// above the budget so that closing step has room to happen.

export const TOKEN_CEILING = 100_000;
// 15 minutes (owner, 23 Sep 2026; was 5). An awake Durable Object costs
// about $0.0001 a minute, so the ceiling is about runaway, not money.
export const DO_WALLCLOCK_CEILING_MS = 15 * 60 * 1000;

/** What a builder may choose for the per-message token budget. The lowest
 *  still fits a real tool-using turn; the highest is a deliberate choice to
 *  let one message run long on their own key. */
export const TURN_TOKEN_BUDGETS = [50_000, 100_000, 250_000, 500_000, 1_000_000, 2_000_000] as const;

/** Headroom above the budget for the closing, tool-free answer. */
const HARD_STOP_FACTOR = 1.25;
/** Wrap up this long before the wall-clock ceiling: longer than one tool
 *  call may take (TOOL_CALL_TIMEOUT_MS, 3 min), so a call already in flight
 *  finishes and there is still time left for the answer. */
const WALLCLOCK_WRAP_UP_MS = 4 * 60 * 1000;

/**
 * Think's own step bound (its default is 10, which was a second, hidden
 * ten-call ceiling). Set high on purpose: tokens and wall clock are what end
 * a turn now, and this only exists so a pathological zero-token step loop
 * still terminates.
 */
export const MAX_STEPS = 200;

/** The shape each predicate reads off a completed step. Deliberately the
 *  narrowest view of `StepResult` - a wider type would tie this file to the
 *  SDK's version. */
interface PolicyStep {
  usage?: { totalTokens?: number };
}

function tokensSpent(steps: ReadonlyArray<PolicyStep>): number {
  return steps.reduce((sum, s) => sum + (s.usage?.totalTokens ?? 0), 0);
}

/** A stored budget, or the default when absent or not one of the choices. */
export function turnTokenBudgetFromRow(row: { turn_token_budget?: number | null } | null): number {
  const v = row?.turn_token_budget;
  return (TURN_TOKEN_BUDGETS as readonly number[]).includes(v ?? -1) ? (v as number) : TOKEN_CEILING;
}

/**
 * One turn's limits. `startedAt` is captured in the closure rather than on
 * `this` in server.ts - a plain instance field has bitten this codebase
 * across a hibernation gap before (currentUserId, KB Block 10).
 *
 * Known limitation: stopWhen and prepareStep run only BETWEEN steps, so one
 * tool call that hangs is caught by the per-call timeout in
 * tools/registry.ts (and the MCP SDK's own request timeout), not here.
 */
export function turnPolicy(tokenBudget: number = TOKEN_CEILING) {
  const startedAt = Date.now();
  const stopWhen: Array<(options: { steps: PolicyStep[] }) => boolean> = [
    ({ steps }) => tokensSpent(steps) >= tokenBudget * HARD_STOP_FACTOR,
    () => Date.now() - startedAt >= DO_WALLCLOCK_CEILING_MS,
  ];
  return {
    stopWhen,
    shouldWrapUp: (steps: ReadonlyArray<PolicyStep>) =>
      tokensSpent(steps) >= tokenBudget ||
      Date.now() - startedAt >= DO_WALLCLOCK_CEILING_MS - WALLCLOCK_WRAP_UP_MS,
  };
}

/** The stop predicates alone, for the canned-model turns that never call a
 *  tool and need no wrap-up. */
export function loopPolicyStopWhen(tokenBudget?: number) {
  return turnPolicy(tokenBudget).stopWhen;
}
