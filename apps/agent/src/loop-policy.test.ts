import { describe, expect, it, vi } from "vitest";
import {
  DO_WALLCLOCK_CEILING_MS,
  TOKEN_CEILING,
  TOOL_CALL_CEILING,
  loopPolicyStopWhen,
} from "./loop-policy";

/** A completed step carrying `n` tool calls and `tokens` of usage. */
function step(n: number, tokens = 0) {
  return { usage: { totalTokens: tokens }, toolCalls: new Array(n).fill({}) };
}

/** True when ANY predicate says stop - which is how the SDK combines them. */
function stops(
  predicates: ReturnType<typeof loopPolicyStopWhen>,
  steps: ReturnType<typeof step>[],
) {
  return predicates.some((p) => p({ steps }));
}

describe("loopPolicyStopWhen", () => {
  it("lets an ordinary turn through", () => {
    expect(stops(loopPolicyStopWhen(), [step(1, 900), step(0, 400)])).toBe(false);
  });

  it("stops a turn that reached the tool-call ceiling", () => {
    const steps = Array.from({ length: TOOL_CALL_CEILING }, () => step(1));
    expect(stops(loopPolicyStopWhen(), steps)).toBe(true);
  });

  it("lets one call under the ceiling through", () => {
    const steps = Array.from({ length: TOOL_CALL_CEILING - 1 }, () => step(1));
    expect(stops(loopPolicyStopWhen(), steps)).toBe(false);
  });

  // The whole reason the count is across the turn rather than per step: a
  // model may ask for several tools in one round-trip, and a per-step cap
  // would bound nothing.
  it("counts several tool calls made in one step", () => {
    expect(stops(loopPolicyStopWhen(), [step(TOOL_CALL_CEILING)])).toBe(true);
  });

  it("ignores a step with no tool calls", () => {
    const steps = Array.from({ length: TOOL_CALL_CEILING * 2 }, () => step(0, 10));
    expect(stops(loopPolicyStopWhen(), steps)).toBe(false);
  });

  // A step from an older SDK shape, or one the type says nothing about:
  // absent is zero, never NaN.
  it("treats a step with no toolCalls field as zero", () => {
    const predicates = loopPolicyStopWhen();
    expect(predicates.some((p) => p({ steps: [{ usage: { totalTokens: 5 } }] }))).toBe(false);
  });

  it("still stops on tokens alone, with no tool call anywhere", () => {
    expect(stops(loopPolicyStopWhen(), [step(0, TOKEN_CEILING)])).toBe(true);
  });

  it("still stops on wall clock, with an empty turn", () => {
    vi.useFakeTimers();
    try {
      const predicates = loopPolicyStopWhen();
      expect(stops(predicates, [])).toBe(false);
      vi.advanceTimersByTime(DO_WALLCLOCK_CEILING_MS);
      expect(stops(predicates, [])).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
