import { describe, expect, it, vi } from "vitest";
import {
  DO_WALLCLOCK_CEILING_MS,
  TOKEN_CEILING,
  turnPolicy,
  turnTokenBudgetFromRow,
} from "./loop-policy";

/** A completed step carrying `tokens` of usage and `n` tool calls. */
function step(tokens: number, n = 1) {
  return { usage: { totalTokens: tokens }, toolCalls: new Array(n).fill({}) };
}

function stops(policy: ReturnType<typeof turnPolicy>, steps: ReturnType<typeof step>[]) {
  return policy.stopWhen.some((p) => p({ steps }));
}

describe("turnPolicy", () => {
  it("lets an ordinary turn through", () => {
    const p = turnPolicy();
    expect(stops(p, [step(900), step(400)])).toBe(false);
    expect(p.shouldWrapUp([step(900)])).toBe(false);
  });

  // The ten-call ceiling is gone: many cheap calls under budget keep going.
  it("does not stop on tool-call count", () => {
    const steps = Array.from({ length: 40 }, () => step(1_000));
    expect(stops(turnPolicy(), steps)).toBe(false);
  });

  // Wrap up AT the budget, stop only above it, so the closing tool-free
  // answer has room to happen.
  it("wraps up at the budget and hard-stops above it", () => {
    const p = turnPolicy(100_000);
    expect(p.shouldWrapUp([step(100_000)])).toBe(true);
    expect(stops(p, [step(100_000)])).toBe(false);
    expect(stops(p, [step(125_000)])).toBe(true);
  });

  it("honours a builder's larger budget", () => {
    const p = turnPolicy(1_000_000);
    expect(p.shouldWrapUp([step(500_000)])).toBe(false);
  });

  it("wraps up before the wall clock and stops at it", () => {
    vi.useFakeTimers();
    try {
      const p = turnPolicy();
      vi.advanceTimersByTime(DO_WALLCLOCK_CEILING_MS - 30_000);
      expect(p.shouldWrapUp([])).toBe(true);
      expect(stops(p, [])).toBe(false);
      vi.advanceTimersByTime(30_000);
      expect(stops(p, [])).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("turnTokenBudgetFromRow", () => {
  it("defaults when absent or not a listed choice", () => {
    expect(turnTokenBudgetFromRow(null)).toBe(TOKEN_CEILING);
    expect(turnTokenBudgetFromRow({ turn_token_budget: null })).toBe(TOKEN_CEILING);
    expect(turnTokenBudgetFromRow({ turn_token_budget: 123 })).toBe(TOKEN_CEILING);
    expect(turnTokenBudgetFromRow({ turn_token_budget: 500_000 })).toBe(500_000);
  });
});
