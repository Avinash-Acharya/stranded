import { describe, expect, it } from "vitest";
import { railState } from "./setup-rail";

describe("railState", () => {
  it("starts on the brain when there is no key", () => {
    const { status, finished } = railState({ active: true, progress: {} }, false);
    expect(status.name).toBe("done");
    expect(status.brain).toBe("current");
    expect(finished).toBe(1);
  });

  it("does not stall on a step the model forgot to mark", () => {
    const { status } = railState({ active: true, progress: { job: "done", listing: "done" } }, true);
    expect(status.tools).toBe("done");
    expect(status.customers).toBe("done");
    expect(status.test).toBe("current");
  });

  it("shows a skipped step as skipped, not done", () => {
    const { status, finished } = railState({ active: true, progress: { job: "done", tools: "skipped" } }, true);
    expect(status.tools).toBe("skipped");
    expect(status.customers).toBe("current");
    expect(finished).toBe(4);
  });
});
