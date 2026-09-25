import { describe, expect, it } from "vitest";
import { blockingStep, markSetupStepTool, parseSetupJourney, setupGuideInstructions, withStep } from "./setup-journey";

describe("setup journey", () => {
  // Marking pricing out of order put the payment wall up at the start.
  it("refuses to mark a step while an earlier one is open", async () => {
    const marked: string[] = [];
    const j = { active: true, progress: { name: "done" as const, brain: "done" as const } };
    const t = markSetupStepTool((step) => marked.push(step), () => j).mark_setup_step!;
    const run = (step: string) =>
      (t.execute as (i: unknown, o: unknown) => Promise<{ recorded: boolean }>)({ step, status: "skipped" }, {});
    expect((await run("pricing")).recorded).toBe(false);
    expect((await run("job")).recorded).toBe(true);
    expect(marked).toEqual(["job"]);
  });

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

  it("gives the model the real menu, with coming-soon items marked unavailable", () => {
    const text = setupGuideInstructions(false);
    expect(text).toMatch(/knowledge base/);
    expect(text).toMatch(/THE BUILDER'S SIDE/);
    expect(text).toMatch(/THE CUSTOMER'S SIDE/);
    expect(text).toMatch(/SOME FEATURES EXIST ON BOTH SIDES/);
    expect(text).toMatch(/NOT available yet: opening or browsing web pages, and running code/);
  });
});
