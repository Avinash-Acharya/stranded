import { describe, expect, it } from "vitest";
import {
  blockingStep,
  cardState,
  drewCard,
  markSetupStepTool,
  parseSetupJourney,
  SETUP_TURN_TOOLS,
  setupGuideInstructions,
  setupJourneyTools,
  withStep,
} from "./setup-journey";

describe("setup journey", () => {
  // Marking pricing out of order put the payment wall up at the start.
  it("refuses to mark a step while an earlier one is open", async () => {
    const marked: string[] = [];
    const j = { active: true, progress: { name: "done" as const, brain: "done" as const } };
    const t = markSetupStepTool((step) => marked.push(step), () => j, () => false).mark_setup_step!;
    const run = (step: string) =>
      (t.execute as (i: unknown, o: unknown) => Promise<{ recorded: boolean }>)({ step, status: "skipped" }, {});
    expect((await run("customers")).recorded).toBe(false);
    expect((await run("job")).recorded).toBe(true);
    expect(marked).toEqual(["job"]);
  });

  // gpt-oss-20b marked the job done without drawing the card, and setup
  // ended with empty instructions (25 Sep 2026).
  it("refuses to mark the job done until a job is saved; skipping stays allowed", async () => {
    const marked: string[] = [];
    let saved = false;
    const j = { active: true, progress: { name: "done" as const, brain: "done" as const } };
    const t = markSetupStepTool((step, status) => marked.push(`${step}:${status}`), () => j, () => saved).mark_setup_step!;
    const run = (status: string) =>
      (t.execute as (i: unknown, o: unknown) => Promise<{ recorded: boolean }>)({ step: "job", status }, {});
    expect((await run("done")).recorded).toBe(false);
    saved = true;
    expect((await run("done")).recorded).toBe(true);
    saved = false;
    expect((await run("skipped")).recorded).toBe(true);
    expect(marked).toEqual(["job:done", "job:skipped"]);
  });

  it("refuses a card while an earlier step is open", () => {
    const j = { active: true, progress: { name: "done" as const } };
    expect(blockingStep(j, "tools")).toBe("job");
    expect(blockingStep(j, "job")).toBeNull();
    const later = { active: true, progress: { name: "done" as const, job: "done" as const, tools: "skipped" as const } };
    expect(blockingStep(later, "customers")).toBeNull();
    expect(blockingStep(null, "customers")).toBeNull();
  });

  it("reads nothing, garbage and unknown steps as no journey or dropped", () => {
    expect(parseSetupJourney(undefined)).toBeNull();
    expect(parseSetupJourney("{not json")).toBeNull();
    expect(parseSetupJourney(JSON.stringify({ active: true, progress: { job: "done", pricing: "done", tools: "meh" } }))).toEqual({
      active: true,
      progress: { job: "done" },
    });
  });

  it("never downgrades a done step to skipped", () => {
    const j = { active: true, progress: { tools: "done" as const } };
    expect(withStep(j, "tools", "skipped").progress.tools).toBe("done");
    expect(withStep(j, "customers", "skipped").progress.customers).toBe("skipped");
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

  it("sends every setup card tool on a setup turn, and propose_config", () => {
    const names = [...Object.keys(setupJourneyTools(() => null)), ...Object.keys(markSetupStepTool(() => {}, () => null, () => false))];
    for (const name of [...names, "propose_config"]) expect(SETUP_TURN_TOOLS.has(name)).toBe(true);
    expect(SETUP_TURN_TOOLS.size).toBe(names.length + 1);
  });

  const card = (toolName: string, input: unknown = {}) => ({
    role: "assistant",
    content: [{ type: "tool-call", toolName, input }],
  });
  const user = (text: string) => ({ role: "user", content: [{ type: "text", text }] });

  it("keeps a step open until its card gets a receipt", () => {
    const github = [card("request_connection"), user("whats to be done now?")];
    expect(cardState(github).open.has("tools")).toBe(true);
    expect(cardState([...github, user("✓ Brain changed to x.")]).open.has("tools")).toBe(true);
    const done = cardState([...github, user("✓ GitHub connected.")]);
    expect(done.open.has("tools")).toBe(false);
    expect(done.answered.has("tools")).toBe(true);
  });

  it("refuses to mark a step done while its card waits, and turns a partial skip into done", async () => {
    const marked: string[] = [];
    const j = {
      active: true,
      progress: { name: "done" as const, brain: "done" as const, job: "done" as const },
    };
    const t = markSetupStepTool((step, status) => marked.push(`${step}:${status}`), () => j, () => true).mark_setup_step!;
    const run = (status: string, messages: unknown[]) =>
      t.execute!({ step: "tools", status }, { toolCallId: "x", messages } as never) as Promise<{ recorded: boolean }>;
    expect((await run("done", [card("request_connection")])).recorded).toBe(false);
    const partial = [card("request_connection"), user("✓ GitHub connected."), card("request_connection")];
    expect((await run("skipped", partial)).recorded).toBe(true);
    expect(marked).toEqual(["tools:done"]);
  });

  it("draws one card per turn", async () => {
    const j = {
      active: true,
      progress: { name: "done" as const, brain: "done" as const, job: "done" as const, tools: "done" as const },
    };
    const tools = setupJourneyTools(() => j);
    const offer = (feature: string) =>
      tools.offer_to_customers!.execute!({ feature, reason: "r" }, { toolCallId: feature, messages: [] } as never) as Promise<{
        shown: boolean;
      }>;
    expect((await offer("webhooks")).shown).toBe(true);
    expect((await offer("schedules")).shown).toBe(false);
  });

  it("ends a setup turn on a drawn card, not on a refused one", () => {
    const step = (toolName: string, output: unknown) => ({ toolResults: [{ toolName, input: {}, output }] });
    expect(drewCard({ steps: [step("offer_to_customers", { shown: true })] })).toBe(true);
    expect(drewCard({ steps: [step("offer_to_customers", { shown: false })] })).toBe(false);
    expect(drewCard({ steps: [step("propose_config", { incomplete: true })] })).toBe(false);
    expect(drewCard({ steps: [step("mark_setup_step", { recorded: true })] })).toBe(false);
  });
});
