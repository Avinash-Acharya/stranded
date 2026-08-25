import { describe, expect, it } from "vitest";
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
});
