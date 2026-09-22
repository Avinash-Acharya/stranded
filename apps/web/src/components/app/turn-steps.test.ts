import { describe, expect, it } from "vitest";
import { applyStage, formatElapsed, type TurnStep } from "./turn-steps";

// A whole turn's worth of frames, in the order the agent sends them:
// beforeToolCall pushes the tool's label, afterToolCall pushes the generic
// one back, and the end of the turn pushes null.
function run(frames: [string | null, number][]): TurnStep[] {
  return frames.reduce<TurnStep[]>((steps, [stage, now]) => applyStage(steps, stage, now), []);
}

describe("applyStage", () => {
  it("keeps every tool step, in order, instead of replacing one with the next", () => {
    const steps = run([
      ["Searching team knowledge…", 1_000],
      ["Thinking…", 3_000],
      ["Calling sentry_list_issues…", 4_000],
      ["Thinking…", 9_000],
    ]);
    expect(steps.map((s) => s.label)).toEqual([
      "Searching team knowledge…",
      "Calling sentry_list_issues…",
    ]);
    // Closed by the generic frame that followed each one, so the trail can
    // show how long the step took rather than only that it happened.
    expect(steps.map((s) => (s.endedAt ?? 0) - s.startedAt)).toEqual([2_000, 5_000]);
  });

  it("never makes the generic label a step of its own", () => {
    expect(run([["Thinking…", 1_000]])).toEqual([]);
  });

  it("treats a repeated label as the same step", () => {
    const steps = run([
      ["Calling gmail_send…", 1_000],
      ["Calling gmail_send…", 2_000],
    ]);
    expect(steps).toHaveLength(1);
    expect(steps[0].endedAt).toBeNull();
  });

  it("closes the open step when the turn ends", () => {
    const steps = run([
      ["Calling gmail_send…", 1_000],
      [null, 6_000],
    ]);
    expect(steps[0].endedAt).toBe(6_000);
  });
});

describe("formatElapsed", () => {
  it("counts seconds, then minutes", () => {
    expect(formatElapsed(5_400)).toBe("5s");
    expect(formatElapsed(65_000)).toBe("1m 05s");
  });
});
