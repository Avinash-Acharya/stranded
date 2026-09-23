import { describe, expect, it } from "vitest";
import { parseSetupJourney, setupGuideInstructions, withStep } from "./setup-journey";

describe("setup journey", () => {
  it("reads nothing, garbage and unknown steps as no journey or dropped", () => {
    expect(parseSetupJourney(undefined)).toBeNull();
    expect(parseSetupJourney("{not json")).toBeNull();
    expect(parseSetupJourney(JSON.stringify({ active: true, progress: { job: "done", bogus: "done", tools: "meh" } }))).toEqual({
      active: true,
      progress: { job: "done" },
    });
  });

  it("never downgrades a done step to skipped", () => {
    const j = { active: true, progress: { tools: "done" as const } };
    expect(withStep(j, "tools", "skipped").progress.tools).toBe("done");
    expect(withStep(j, "listing", "skipped").progress.listing).toBe("skipped");
  });

  it("tells the model never to collect secrets in the chat", () => {
    expect(setupGuideInstructions(false)).toMatch(/Never ask for a URL, token, client id or secret/);
  });
});
