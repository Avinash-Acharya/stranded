import { describe, expect, it } from "vitest";
import {
  deriveSentryIssueSubject,
  existingSubjectsPromptBlock,
  isDurableFactCandidate,
} from "./memory";

// The prompt of the team's real scheduled task at the time of the 2026-08-25
// regression below - a Sentry digest this particular team had actually set
// up, not anything the product seeds automatically (agent-profile.ts ships
// no default task or default tool for any agent). Kept verbatim as sample
// text so the regression test below still exercises the exact overlap this
// gate has to catch.
const SAMPLE_SCHEDULED_TASK_PROMPT =
  "This is a scheduled daily check, not a user request. Look up the " +
  "team's unresolved Sentry issues sorted by frequency. Before writing " +
  "the digest, search the team's knowledge for each issue by title or " +
  "keyword - the knowledge block only shows a count until you search it, " +
  "so you must call search_context yourself, it will not appear on its " +
  "own. If the team has already noted an issue as noise, already fixed, " +
  "or otherwise handled, say so instead of just repeating the raw Sentry " +
  "fields. Then give a short digest of the top ones (title, how often, " +
  "how many users affected). If there are none, or no Sentry project is " +
  "connected yet, say so in one sentence - don't pad it out.";

// Row 12 of the memory build-out: the deterministic gate that runs on every
// candidate fact before it reaches TeamDO.setKnowledgeEntry. See memory.ts's
// own comment for why this exists (rule 1 is "instructed but not gated" the
// same way §13's search_context problem was).
describe("isDurableFactCandidate", () => {
  // These are the extraction prompt's own examples, so they now need a
  // transcript that actually supports them - see the example-echo block
  // below for the failure that made that necessary. A team that really does
  // say "we deploy every Tuesday" must still get the fact written down.
  it("accepts the extraction prompt's own positive examples when the turn states them", () => {
    expect(
      isDurableFactCandidate("deploy_cadence", "The team deploys every Tuesday.", {
        turnText: "we deploy every Tuesday\nGot it.",
      }),
    ).toBe(true);
    expect(
      isDurableFactCandidate("staging_region", "Staging DB is in us-east-1.", {
        turnText: "our staging DB is in us-east-1\nNoted.",
      }),
    ).toBe(true);
  });

  // 14 Sep 2026, live-caught on /memory: a turn whose entire content was
  // "rdgrg" -> "ight" wrote `deploy_cadence: The team deploys every
  // Tuesday.` - the extraction prompt's first example, returned verbatim by
  // a small model that had nothing real to extract and did not return the
  // empty list it was asked for. No keyword gate could catch it: the
  // examples were chosen to look exactly like a good fact.
  it("rejects an example echoed back off a turn that never said it", () => {
    expect(
      isDurableFactCandidate("deploy_cadence", "The team deploys every Tuesday.", {
        turnText: "rdgrg\night",
      }),
    ).toBe(false);
    expect(
      isDurableFactCandidate("staging_region", "Staging DB is in us-east-1.", {
        turnText: "fff\night",
      }),
    ).toBe(false);
  });

  it("rejects an example when there is no transcript to vouch for it", () => {
    // Fails closed: nothing can confirm the turn said this, so it is
    // treated as an echo rather than trusted.
    expect(isDurableFactCandidate("deploy_cadence", "The team deploys every Tuesday.")).toBe(false);
  });

  it("does not reject an ordinary fact that merely resembles an example", () => {
    expect(
      isDurableFactCandidate("deploy_cadence", "The team deploys every Thursday.", {
        turnText: "rdgrg\night",
      }),
    ).toBe(true);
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

  // Live regression, 2026-08-26 (Activity log spot-check): a candidate that
  // reads as a complete, non-question sentence and still isn't a fact - it's
  // the assistant's own offer to keep talking.
  it("rejects the assistant's own offer to keep talking - 'let me know' failure mode", () => {
    expect(
      isDurableFactCandidate(
        "important_node_update_criteria",
        "If you need to prioritize one over the other, let me know what criteria you're " +
          "using (e.g., severity, impact) and we can dive deeper into the specific error " +
          "details for each node.",
      ),
    ).toBe(false);
    expect(
      isDurableFactCandidate("help_offer", "Feel free to reach out if you'd like more detail."),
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

  // Live regression, 2026-08-25: running a real scheduled Sentry-digest task
  // (runTaskNow, via wrangler dev against the real Workers AI extraction
  // model) wrote these 5 entries before this fix - none of them are team
  // facts, all are the model paraphrasing its own task prompt or the
  // no-LLM-key boilerplate back as if they were. Purged via the row-14
  // route once discovered; kept here so the gate can't regress on exactly
  // this failure mode again.
  it("rejects the 5 entries a real scheduled digest run actually produced (regression)", () => {
    const promptContext = { promptText: SAMPLE_SCHEDULED_TASK_PROMPT };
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

  // 2026-08-28: a stuck SentryErrorMonitor task (its MCP connection was
  // never completed) wrote these across several runs before this fix - each
  // one is unmistakably "what this task/schedule/agent does or needs," not
  // a team-wide fact, but none said "I"/"this agent" and each run's exact
  // prompt wording kept individual overlap-with-prompt under the 60% cutoff.
  // That pile then got re-injected into every later run's prompt, and by
  // the time it was caught one run's request had grown to ~31k tokens
  // against an 8k-token model limit. Kept here so the gate can't regress on
  // this failure mode again, same convention as the row-14 regression above.
  it("rejects the 11 entries a real stuck SentryErrorMonitor task actually produced (regression)", () => {
    const observed = [
      "The Sentry remote MCP server connection needs to be added to the agent's Connections.",
      "The MCP server connection needs to be added to the agent's Connections before the Sentry query tool will appear.",
      "The Sentry query tool will appear as a callable function once the MCP server connection is added.",
      "The agent posts to the main channel a clear log of the error including project, error title, event ID, URL, and other identifying details Sentry provides when an error is found.",
      "The agent saves the same error details to long-term memory so the team can review it later when an error is found.",
      "The agent disables the every-1-minute schedule task itself so no further runs happen automatically until a human re-enables it when an error is found.",
      "The monitoring schedule runs every 1 minute in UTC.",
      "The schedule disables itself when an error is found.",
      "The schedule can be manually re-enabled in the UI.",
      "The schedule does not self-heal or use flags to resume.",
      "The schedule queries Sentry for errors every 1 minute.",
      "Paste your Sentry remote MCP server URL to fetch recent events.",
    ];
    for (const content of observed) {
      expect(isDurableFactCandidate("some_key", content)).toBe(false);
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
    // genuinely new content (not a restatement of the task's own prompt)
    // must still pass even when promptText is supplied.
    expect(
      isDurableFactCandidate(
        "node1_noise",
        "NODE-1 is a known false positive from the health-check probe - do not escalate it.",
        { promptText: SAMPLE_SCHEDULED_TASK_PROMPT },
      ),
    ).toBe(true);
  });

  it("does not reject a chat-turn fact that heavily overlaps the user's own statement", () => {
    // The exact shape the extraction prompt's own positive example takes -
    // no promptText is passed for a chat turn, so overlap with userText is
    // never grounds for rejection on this branch; this confirms the gate's
    // other rules don't accidentally trip on a near-verbatim echo of what a
    // human actually said. `turnText` carries that human statement, which
    // is also what distinguishes this from the example-echo case above.
    expect(
      isDurableFactCandidate("staging_region", "Staging DB is in us-east-1.", {
        turnText: "our staging DB is in us-east-1\nNoted.",
      }),
    ).toBe(true);
  });
});

// KB §13's memory-write-path directive, task 2 - "code derives the subject
// where the domain is known." Regression fixtures are the exact 10 real
// contents production actually wrote as 10 separate keys for the same two
// facts (2026-08-25, purged from prod after this was measured) - all NODE-1
// variants must collapse onto the same subject, all NODE-2 variants onto
// theirs, whatever key each one arrived carrying.
describe("deriveSentryIssueSubject", () => {
  it("normalizes every real NODE-1 variant onto the same subject", () => {
    const node1Contents = [
      "NODE-1 is currently marked as ignore_issue:NODE-1 for monitoring purposes.",
      "NODE‑1 is marked as ignored in Sentry.", // real content used U+2011 non-breaking hyphen
      "NODE-1 is an error that we're set to ignore.",
      "**NODE-1** will be treated as a false-positive and ignored in future checks.",
    ];
    for (const content of node1Contents) {
      expect(deriveSentryIssueSubject(content)).toBe("sentry:NODE-1");
    }
  });

  it("normalizes every real NODE-2 variant onto the same subject", () => {
    const node2Contents = [
      "NODE-2 should be ignored.",
      "There is a fatal error in Sentry (NODE‑2).", // real content used U+2011 non-breaking hyphen
      "NODE-2 is being ignored as a false positive.",
      "The fatal issue NODE-2 is flagged to be ignored.",
      "The only active error that needs attention right now is NODE-2.",
      "The only active error we need to address is NODE-2, a fatal ReferenceError.",
    ];
    for (const content of node2Contents) {
      expect(deriveSentryIssueSubject(content)).toBe("sentry:NODE-2");
    }
  });

  it("is case-insensitive on the letters but always uppercases the subject", () => {
    expect(deriveSentryIssueSubject("node-1 is noise, ignore it going forward.")).toBe(
      "sentry:NODE-1",
    );
  });

  it("does not fire without a nearby Sentry-issue-shaped context word", () => {
    // Same PROJECTSLUG-NUMBER shape, but not describing a Sentry issue -
    // the guard exists specifically so this doesn't get mis-filed under a
    // fabricated "sentry:" subject.
    expect(
      deriveSentryIssueSubject("The team's API returns timestamps in ISO-8601 format."),
    ).toBeNull();
    expect(deriveSentryIssueSubject("GPT-4 is the model this agent uses for chat.")).toBeNull();
  });

  it("returns null for a fact with no shortId-shaped token at all", () => {
    expect(deriveSentryIssueSubject("The team deploys to staging every Tuesday at 2pm.")).toBeNull();
  });
});

// Task 3 - "show existing subjects at write time," upgraded 2026-08-26 to
// carry content, not just keys, so the model can catch a contradiction, not
// only recognize a subject by its key name. Pure prompt-text builder, same
// reasoning as buildTaskMessageWithKnowledge (agent-profile.ts) for why this
// is exported and tested directly rather than only through the live
// extraction call.
describe("existingSubjectsPromptBlock", () => {
  it("returns an empty string when there are no existing entries yet", () => {
    expect(existingSubjectsPromptBlock([])).toBe("");
  });

  it("lists existing subjects with their content and instructs reuse over inventing a new key", () => {
    const block = existingSubjectsPromptBlock([
      { key: "staging_deploy_window", content: "Deploys happen Tuesdays at 2pm." },
      { key: "sentry:NODE-1", content: "NODE-1 is known noise, ignore it." },
    ]);
    expect(block).toContain("staging_deploy_window: Deploys happen Tuesdays at 2pm.");
    expect(block).toContain("sentry:NODE-1: NODE-1 is known noise, ignore it.");
    expect(block.toLowerCase()).toContain("do not invent a new key");
  });

  it("truncates one long value rather than dropping the whole entry", () => {
    const longContent = "x".repeat(500);
    const block = existingSubjectsPromptBlock([{ key: "long_fact", content: longContent }]);
    expect(block).toContain("long_fact:");
    expect(block).toContain("...");
    expect(block.length).toBeLessThan(longContent.length);
  });

  it("keeps the most recent entries and drops from the tail once the token budget is exceeded", () => {
    const entries = Array.from({ length: 15 }, (_, i) => ({
      key: `fact_${i}`,
      content: "word ".repeat(150), // large enough that not all 15 fit under the token cap
    }));
    const block = existingSubjectsPromptBlock(entries);
    expect(block).toContain("fact_0:"); // most recent (first in the caller's order) always included
    expect(block).not.toContain("fact_14:"); // oldest of the batch, dropped first
  });
});

// 2026-09-09, live-caught on /memory. Six entries written across two runs a
// minute apart, every one of them server.ts's PLATFORM_CAPABILITIES block
// paraphrased back as though the team had decided it. Kept verbatim - the
// same discipline the 2026-08-25 and 2026-08-28 waves used - because a
// paraphrase of the incident is not what has to be caught.
//
// All six came from a *chat* turn, which is why none of the existing defences
// applied: isRestatementOfPrompt is deliberately not run against chat turns,
// and the three keyword patterns were written against the phrasing of the
// previous incidents.
const PLATFORM_PROMPT_RESTATEMENTS: [string, string][] = [
  [
    "monitoring_role",
    "The team's configured role is to monitor the GitHub repository for new issues, pull requests, or commits.",
  ],
  ["github_pr_webhook", "No webhook is used."],
  [
    "schedule_interval_max",
    "The team prefers a minimal schedule (e.g., every 15 minutes) over instant response via webhook.",
  ],
  ["agent_schedule_source", "No schedule is used for the agent."],
  [
    "schedule_delay",
    "The agent will automatically answer any inbound query each time it runs, though there will be up to a 15-minute delay between a user's message and the reply.",
  ],
  ["agents_max", "The maximum number of agents is 5."],
  // The prior value agents_max superseded, one run earlier: the same fact in
  // different words, which is also why key-slug dedupe did not collapse them.
  ["agents_max", "The team's plan allows up to 5 agents."],
];

describe("isDurableFactCandidate: the platform's own prompt is not a team fact", () => {
  it.each(PLATFORM_PROMPT_RESTATEMENTS)(
    "rejects %s as written on 2026-09-08",
    (key, content) => {
      expect(isDurableFactCandidate(key, content)).toBe(false);
    },
  );

  // Rejected with no scheduled-run context at all, i.e. through the keyword
  // gates alone - these arrived on a chat turn, where promptText is never
  // passed. Asserted separately so a future change that starts passing
  // promptText for chat turns cannot make this suite pass for the wrong
  // reason.
  it("rejects them without any promptText to compare against", () => {
    for (const [key, content] of PLATFORM_PROMPT_RESTATEMENTS) {
      expect(isDurableFactCandidate(key, content, {})).toBe(false);
    }
  });

  // The gate is biased toward over-rejecting, but not toward rejecting every
  // negated sentence or every sentence that names a trigger: these are real,
  // durable team facts and each must still get through.
  // `turnText` is the human's own words for each - two of these rows are the
  // extraction prompt's own examples, which the example-echo gate only lets
  // through when the turn actually states them. Supplying it for every row
  // keeps this table testing the thing it is for (a real fact gets through)
  // rather than accidentally testing the echo gate a second time.
  it.each([
    ["data_residency", "No customer data leaves the EU.", "no customer data leaves the EU"],
    [
      "staging_policy",
      "No staging environment is used for hotfixes.",
      "we never use staging for hotfixes",
    ],
    ["deploy_cadence", "The team deploys every Tuesday.", "we deploy every Tuesday"],
    ["staging_region", "Staging DB is in us-east-1.", "our staging DB is in us-east-1"],
    [
      "alert_channel",
      "Deploy webhooks from GitHub go to the #eng-releases channel.",
      "deploy webhooks from GitHub go to #eng-releases",
    ],
    [
      "oncall",
      "Priya is on call for the payments service this quarter.",
      "Priya has payments oncall this quarter",
    ],
  ])("still accepts %s", (key, content, turnText) => {
    expect(isDurableFactCandidate(key, content, { turnText })).toBe(true);
  });
});

// Knowledge ingestion (Tier 1, pivot doc §9). CLAUDE.md's standing rule is
// that every new source of text entering a turn is a new source of
// extractable junk for team memory, and that the gate ships in the same
// commit. `search_knowledge` is that new source: the passages never reach the
// extractor directly - it only ever sees userText and assistantText - but the
// assistant's reply is routinely a paraphrase of them, and a paraphrased
// manual looks exactly like a fact a teammate stated.
//
// Unchecked, every question answered from an uploaded document copies a
// sentence of that document into team memory, merging the two stores
// CLAUDE.md requires to stay separate.
describe("isDurableFactCandidate: retrieved documents are not team facts", () => {
  const retrievedText =
    "Refunds are issued within fourteen business days of an approved return. " +
    "Shipping charges are not refundable. Customers must include the original " +
    "packing slip with any returned merchandise.";

  it("rejects a candidate that is mostly a restatement of a retrieved passage", () => {
    expect(
      isDurableFactCandidate(
        "refund_window",
        "Refunds are issued within fourteen business days of an approved return.",
        { retrievedText },
      ),
    ).toBe(false);
  });

  it("rejects a reworded restatement, not just a verbatim copy", () => {
    expect(
      isDurableFactCandidate(
        "refunds",
        "Approved returns get refunds within fourteen business days; shipping charges are not refundable.",
        { retrievedText },
      ),
    ).toBe(false);
  });

  // The gate must not swallow the turn entirely. A real team fact stated in
  // the same conversation that happened to consult a document still belongs
  // in team memory - overlap is measured against the passages, so something
  // that is not a restatement of them still gets through.
  it("still accepts a genuine team fact stated in a turn that consulted a document", () => {
    expect(
      isDurableFactCandidate("deploy_cadence", "The team deploys every Tuesday.", {
        retrievedText,
        turnText: "we deploy every Tuesday",
      }),
    ).toBe(true);
  });

  // Applied on every branch, unlike promptText - a builder chatting with
  // their own agent is the commonest way this fires, not a scheduled run.
  it("is independent of whether the turn was scheduled", () => {
    const content = "Shipping charges are not refundable.";
    expect(isDurableFactCandidate("shipping", content, { retrievedText })).toBe(false);
    expect(
      isDurableFactCandidate("shipping", content, { retrievedText, promptText: "unrelated" }),
    ).toBe(false);
  });

  it("changes nothing when the turn retrieved no documents", () => {
    expect(
      isDurableFactCandidate("deploy_cadence", "The team deploys every Tuesday.", {
        turnText: "we deploy every Tuesday",
      }),
    ).toBe(true);
  });
});
