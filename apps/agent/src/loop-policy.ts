// WHAT ENDS A TURN THAT WILL NOT END ITSELF.
//
// Three ceilings, layered on top of Think's own maxSteps safety bound rather
// than replacing it. Confirmed against the `ai` package's types: every
// `stopWhen` predicate is handed every completed step's full StepResult
// (usage, toolCalls, content) and ends the turn by returning true.
//
// Lifted out of server.ts on 22 Sep 2026, when the third one was added.
// Nothing about the first two changed; they moved so the arithmetic could be
// tested without a Workers runtime, which is the only reason this file
// exists. Anything needing the Durable Object belongs back in server.ts.

// KB §12 ("ship with billing, not after") / open decision #5: the two
// halt-based caps that must exist before real subscription billing, not
// billing itself. Numbers are the KB-decided ones.
export const TOKEN_CEILING = 100_000;
export const DO_WALLCLOCK_CEILING_MS = 5 * 60 * 1000;

/**
 * How many tool calls one turn may make (22 Sep 2026).
 *
 * THE UNIT OF SPEND IS THE MODEL CALL, AND THE UNIT OF PRICE IS NOT. A turn
 * with ten tool calls is eleven provider round-trips on the builder's own
 * key, and it is billed as one run - which is deliberate (per-step pricing is
 * refused in CLAUDE.md, because a unit the buyer cannot count before spending
 * it is not one they can choose between). The consequence of keeping the
 * price unit coarse is that the *quantity* underneath it has to be bounded
 * somewhere, or one sentence can fan out into fifteen steps against a key the
 * person who typed it does not pay for. This is that bound.
 *
 * TEN, because that is the point past which a turn is nearly always a loop
 * rather than a long job: the tools here fetch, search, read and write
 * discrete things, and a genuine ten-call turn is already an outlier. The
 * long-running work this product is actually for does not happen inside one
 * turn - it happens across scheduled runs and multi-day tasks, which each get
 * their own fresh ceiling.
 *
 * NOT A REPLACEMENT FOR THE TOKEN CEILING. A turn can burn 100k tokens in
 * three calls, and a turn can make ten cheap ones; the two catch different
 * runaways, and neither implies the other.
 */
export const TOOL_CALL_CEILING = 10;

/** The shape each predicate reads off a completed step. Deliberately the
 *  narrowest view of `StepResult` that answers these three questions - a
 *  wider type here would tie this file to the SDK's version. */
interface PolicyStep {
  usage?: { totalTokens?: number };
  toolCalls?: ReadonlyArray<unknown>;
}

/**
 * Deliberately a closure, not an instance field, for `startedAt`: this
 * codebase has been bitten once by trusting a plain field across a
 * hibernation gap (currentUserId, KB Block 10) - a value captured in a
 * closure and used only by the predicates returned for *this* turn has no
 * "does this survive a DO wake" question to answer, because nothing is ever
 * stored on `this`. The tool-call count needs no closure at all: it is
 * derived from the steps handed in, so it is correct even on a turn that
 * resumed after a wake.
 *
 * Known limitation, partially addressed: stopWhen is only evaluated
 * *between* AI SDK steps, so a single tool call that hangs sails straight
 * past the wall-clock cap (wrangler.jsonc's limits.cpu_ms doesn't catch it
 * either, since network wait isn't CPU time) - the step containing it never
 * completes, so these predicates never get a chance to run. Fixed at the
 * harness level for the "step never completes" half: tools/registry.ts's
 * `buildToolSet` wraps every tool call in its own hard timeout, so a hang
 * throws a recoverable tool-result error instead of blocking the step
 * forever, letting the checks below actually run on the next step. Still not
 * full cancellation of the underlying operation (KB §12/open decision #5).
 */
export function loopPolicyStopWhen(): Array<(options: { steps: PolicyStep[] }) => boolean> {
  const startedAt = Date.now();
  return [
    ({ steps }) =>
      steps.reduce((sum, s) => sum + (s.usage?.totalTokens ?? 0), 0) >= TOKEN_CEILING,
    () => Date.now() - startedAt >= DO_WALLCLOCK_CEILING_MS,
    // Counted across the whole turn rather than per step, because a model is
    // free to ask for several tools in one step and a per-step cap would
    // bound nothing.
    ({ steps }) =>
      steps.reduce((n, s) => n + (s.toolCalls?.length ?? 0), 0) >= TOOL_CALL_CEILING,
  ];
}
