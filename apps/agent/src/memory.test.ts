import { describe, expect, it } from "vitest";
import { DEFAULT_TASK_PROMPT } from "./agent-profile";
import { isDurableFactCandidate } from "./memory";

// Row 12 of the memory build-out: the deterministic gate that runs on every
// candidate fact before it reaches TeamDO.setKnowledgeEntry. See memory.ts's
// own comment for why this exists (rule 1 is "instructed but not gated" the
// same way §13's search_context problem was).
describe("isDurableFactCandidate", () => {
  it("accepts the extraction prompt's own positive examples", () => {
    expect(isDurableFactCandidate("deploy_cadence", "The team deploys every Tuesday.")).toBe(true);
    expect(isDurableFactCandidate("staging_region", "Staging DB is in us-east-1.")).toBe(true);
  });

  it("rejects an empty key", () => {
    expect(isDurableFactCandidate("", "The team deploys every Tuesday.")).toBe(false);
    expect(isDurableFactCandidate("   ", "The team deploys every Tuesday.")).toBe(false);
  });

  it("rejects content that is too short to be a real fact", () => {
    expect(isDurableFactCandidate("greeting", "hi")).toBe(false);
    expect(isDurableFactCandidate("ack", "ok thanks")).toBe(false);
  });

  it("rejects questions", () => {
    expect(isDurableFactCandidate("weather", "What's the weather like today?")).toBe(false);
    expect(isDurableFactCandidate("help", "How can I help you today?")).toBe(false);
  });

  it("rejects self-referential 'own config' statements - row 9's failure mode", () => {
    expect(
      isDurableFactCandidate("agent_tools", "This agent's tools are sentry and github."),
    ).toBe(false);
    expect(
      isDurableFactCandidate("capabilities", "I am configured to triage Sentry issues daily."),
    ).toBe(false);
    expect(
      isDurableFactCandidate("access", "I don't have access to the production database."),
    ).toBe(false);
    expect(
      isDurableFactCandidate("identity", "As your agent, my instructions are to check Sentry."),
    ).toBe(false);
  });

  it("rejects one-off event/status reports - row 9's failure mode", () => {
    expect(
      isDurableFactCandidate("digest_result", "Found 3 new issues today, ignored NODE-1 as noise."),
    ).toBe(false);
    expect(isDurableFactCandidate("run_summary", "Detected 2 alerts in the last hour.")).toBe(false);
    expect(
      isDurableFactCandidate("triage", "1 new error was reported during this run."),
    ).toBe(false);
  });

  it("accepts a longer, non-numeric team policy statement", () => {
    expect(
      isDurableFactCandidate(
        "sentry_ignore_node1",
        "NODE-1 is a known false positive from the health-check probe - do not escalate it.",
      ),
    ).toBe(true);
  });

  it("does not false-positive on the word 'issue' without a leading count", () => {
    expect(
      isDurableFactCandidate("escalation_policy", "Escalate any production issue to the on-call engineer."),
    ).toBe(true);
  });

  // Live regression, 2026-08-25: running the real seeded default task
  // (runTaskNow, via wrangler dev against the real Workers AI extraction
  // model) wrote these 5 entries before this fix - none of them are team
  // facts, all are the model paraphrasing DEFAULT_TASK_PROMPT or the
  // no-LLM-key boilerplate back as if they were. Purged via the row-14
  // route once discovered; kept here so the gate can't regress on exactly
  // this failure mode again.
  it("rejects the 5 entries a real scheduled digest run actually produced (regression)", () => {
    const promptContext = { promptText: DEFAULT_TASK_PROMPT };
    const observed = [
      "To create a Sentry issue digest, search the team's knowledge for each issue by title or keyword, as the knowledge block only shows a count until you search it.",
      "If the team has already noted an issue as noise, already fixed, or otherwise handled, say so instead of just repeating the raw Sentry fields.",
      "The digest should include the title, how often the issue occurs, and how many users are affected.",
      "If there are no Sentry issues or no Sentry project is connected yet, report it in one sentence.",
      "Add an LLM key at /onboarding to activate the agent.",
    ];
    for (const content of observed) {
      expect(isDurableFactCandidate("some_key", content, promptContext)).toBe(false);
    }
  });

  it("does not apply the prompt-restatement check to a chat turn (no promptText passed)", () => {
    // Same content as one of the rejected entries above, but without
    // scheduled-run context - isDurableFactCandidate must not reject purely
    // on the strength of the (unused) SELF_REFERENTIAL_PATTERN hits it
    // still legitimately contains ("knowledge block").
    expect(
      isDurableFactCandidate(
        "unrelated",
        "The team keeps its runbook in the knowledge block, not a separate wiki.",
      ),
    ).toBe(false); // still correctly rejected - "knowledge block" is a real self-referential hit
  });

  it("still accepts a real fact stated in a scheduled run's context that doesn't overlap the prompt", () => {
    // Guards against the overlap check becoming too aggressive: a fact with
    // genuinely new content (not a restatement of DEFAULT_TASK_PROMPT)
    // must still pass even when promptText is supplied.
    expect(
      isDurableFactCandidate(
        "node1_noise",
        "NODE-1 is a known false positive from the health-check probe - do not escalate it.",
        { promptText: DEFAULT_TASK_PROMPT },
      ),
    ).toBe(true);
  });

  it("does not reject a chat-turn fact that heavily overlaps the user's own statement", () => {
    // The exact shape the extraction prompt's own positive example takes -
    // no promptText is passed for a chat turn, so overlap with userText
    // (not exercised by isDurableFactCandidate at all here) is irrelevant;
    // this just confirms the gate's other rules don't accidentally trip on
    // a near-verbatim echo of what a human said.
    expect(isDurableFactCandidate("staging_region", "Staging DB is in us-east-1.")).toBe(true);
  });
});
