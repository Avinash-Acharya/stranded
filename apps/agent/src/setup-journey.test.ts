import { describe, expect, it } from "vitest";
import { blockingStep, parseSetupJourney, setupGuideInstructions, withStep } from "./setup-journey";

describe("setup journey", () => {
  it("refuses a card while an earlier step is open", () => {
    const j = { active: true, progress: { name: "done" as const } };
    expect(blockingStep(j, "tools")).toBe("job");
    expect(blockingStep(j, "job")).toBeNull();
    const later = { active: true, progress: { name: "done" as const, job: "done" as const, tools: "skipped" as const } };
    expect(blockingStep(later, "customers")).toBeNull();
    expect(blockingStep(later, "live")).toBe("customers");
    expect(blockingStep(null, "live")).toBeNull();
  });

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
