import { generateObject } from "ai";
import { z } from "zod";
import { createWorkersAI } from "workers-ai-provider";
import type { TeamDO } from "./team";

const extractionSchema = z.object({
  facts: z.array(
    z.object({
      key: z
        .string()
        .describe(
          "Short stable slug for this fact's subject, e.g. 'deploy_cadence' - reuse an existing key when this is an update to a previously-stated fact, so it supersedes instead of duplicating.",
        ),
      content: z.string().describe("The durable fact itself, one sentence."),
    }),
  ),
});

// KB §9a.6: "the four rules, one small-model call at the end of each run."
// Rule 1 (extract only durable facts) and the key-naming instruction covering
// rules 2/3 (dedupe/supersede) live in the prompt below. True near-match-via-
// FTS5 dedup isn't available: AgentSearchProvider's public read API
// (get()/search()) returns formatted summary strings, not raw per-entry rows
// with keys (KB §9a.5's "known limits, accepted") - so dedup here is
// key-based upsert, relying on the model choosing a consistent slug across
// turns rather than a server-side semantic-similarity search.
//
// KB §11: internal small-model work (memory extraction, summarising) runs on
// Workers AI, not the customer's configured chat model - a bare "hi" should
// not burn a frontier-model call and hold the DO's wall-clock meter open.
const EXTRACTION_MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";

// Row 12 of the memory build-out: a deterministic backstop for rule 1
// (§9a.6, "extract only durable facts"). The extraction prompt below already
// tells the small model not to extract events/self-description/questions,
// but the 2026-08-25 verification run (KB §13) showed the same pattern
// twice now - a model told to do something in prose doesn't reliably do it
// (§13's digest run never called search_context despite being explicitly
// instructed to). This runs on every candidate fact, chat turn or scheduled
// digest alike (extractAndWriteMemory fires unconditionally in both cases -
// see server.ts's onChatResponse), before it ever reaches
// TeamDO.setKnowledgeEntry.
//
// Biased toward over-rejecting on purpose: a real fact dropped here just
// gets re-extracted the next time it comes up in conversation; a bad one
// written to team knowledge pollutes every future digest read for the whole
// team (§9a.6: "one bad note pollutes the whole company"). Pure and
// synchronous so it's directly unit-testable without a Workers AI binding -
// same reasoning as tools/propose-config.ts's withProposeConfigIfLive.
// Broadened 2026-08-25, live-caught by row 13's own verification run: the
// original pattern only caught first-person self-description ("I am",
// "my tools"). A real scheduled-digest run against this team's *actual*
// seeded task wrote 5 entries that were really just the model paraphrasing
// DEFAULT_TASK_PROMPT (agent-profile.ts) and the no-LLM-key boilerplate
// back as if they were team facts - none of them said "I" anywhere, so
// none were caught. "the digest (should|will)", "search_context",
// "search the team's knowledge", "knowledge block", "onboarding",
// "activate the agent", and "llm key" are the concrete phrases that slipped
// through, added here by name rather than guessed in the abstract.
const SELF_REFERENTIAL_PATTERN =
  /\b(I am|I'm|as an AI|as your agent|this agent('s)?|the digest (should|will|includes?)|my (instructions|tools|configuration|capabilities)|I (?:can|could|don't|do not) (?:help|have access)|search_context|search the team's knowledge|knowledge block|onboarding|activate the agent|llm key)\b/i;

// A specific count of something transient ("3 new issues", "found 2 alerts")
// is the strongest deterministic signal of a one-off run status report
// rather than a standing team policy - row 9's "events" failure mode,
// concretely: a Sentry digest's own assistantText ("found 3 new issues
// today, ignored NODE-1") is exactly the kind of turn that flows through
// this same extraction path.
const EVENT_COUNT_PATTERN = /\b\d+\s+(?:new\s+)?(?:issues?|errors?|alerts?|emails?|messages?|events?|incidents?)\b/i;

const MIN_FACT_LENGTH = 12;

// Same 2026-08-25 finding, the harder half: two of the five bad entries
// weren't catchable by any keyword list without an unreasonable false-
// positive rate - "If the team has already noted an issue as noise... say
// so instead of just repeating the raw fields" reads grammatically like a
// real conditional policy. What actually gives it away is that it's near-
// verbatim DEFAULT_TASK_PROMPT, restated. A scheduled task's own prompt is
// instructional text - never itself a team fact - so a candidate that's
// mostly just a reworded copy of it is rejected on overlap, not keywords.
//
// Deliberately NOT applied to chat turns (isDurableFactCandidate only takes
// `promptText` for a scheduled run - see extractAndWriteMemory below): for
// a chat turn, userText is a human's own statement, and heavy overlap with
// the extracted fact is the *expected*, correct case - the extraction
// prompt's own example, "our staging DB is in us-east-1" -> "Staging DB is
// in us-east-1", is close to 100% overlap by design.
const OVERLAP_STOPWORDS = new Set([
  "about", "after", "again", "against", "also", "before", "being", "between",
  "could", "does", "doing", "during", "each", "even", "every", "from", "further",
  "having", "into", "just", "more", "most", "other", "over", "same", "should",
  "some", "such", "than", "that", "their", "them", "then", "there", "these",
  "this", "those", "through", "under", "until", "very", "were", "what", "when",
  "where", "which", "while", "with", "would",
]);

function significantWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s'-]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3 && !OVERLAP_STOPWORDS.has(w)),
  );
}

function isRestatementOfPrompt(content: string, promptText: string): boolean {
  const contentWords = significantWords(content);
  if (contentWords.size === 0) return false;
  const promptWords = significantWords(promptText);
  let overlap = 0;
  for (const word of contentWords) if (promptWords.has(word)) overlap++;
  return overlap / contentWords.size > 0.6;
}

export function isDurableFactCandidate(
  key: string,
  content: string,
  context?: { promptText?: string },
): boolean {
  const text = content.trim();
  if (!key.trim() || text.length < MIN_FACT_LENGTH) return false;
  if (text.endsWith("?")) return false; // questions aren't facts
  if (SELF_REFERENTIAL_PATTERN.test(text)) return false; // "own config" failure mode
  if (EVENT_COUNT_PATTERN.test(text)) return false; // "events" failure mode
  if (context?.promptText && isRestatementOfPrompt(text, context.promptText)) return false;
  return true;
}

// KB §13's memory-write-path directive, task 2: "code derives the subject
// where the domain is known... a fact about NODE-1 gets `sentry:NODE-1`, no
// model discretion." Live-measured 2026-08-25: the same real "NODE-1 is
// noise" fact landed under 10 different model-chosen keys
// (sentry_ignore_issue, ignored_node, sentry_status_node_1, ...) because the
// model, not code, was choosing the slug every time. Sentry's own short-ID
// format (PROJECTSLUG-NUMBER, e.g. "NODE-1") is a case where the identity of
// the thing the fact is about is already unambiguous in the fact's own
// text - normalizing every fact that names one onto the same
// `sentry:<SHORTID>` subject makes them collapse onto one row via
// setKnowledgeEntry's existing key-upsert (task 1's "already true"
// constraint), regardless of what key the model separately proposed.
//
// Scoped with a nearby-keyword guard, not the bare shortId pattern alone:
// "PROJECTSLUG-NUMBER" as a shape is common outside Sentry too (ISO-8601,
// UTC-5, a PR number written as "GH-404") and this only has prose to work
// from, not the structured issue list the tool call actually returned (that
// would need threading tool-call results into this function, a larger
// change than this fix needs) - false-positives on those don't happen if
// the fact must also read like it's describing an issue's status.
// Hyphen variants observed in real content (KB §13's live 2026-08-25 run):
// ASCII hyphen-minus (-), plus the Unicode hyphen/dash lookalikes a
// model's own prose rendering sometimes substitutes - hyphen (‐),
// non-breaking hyphen (‑, seen literally in that run's "NODE‑1"), figure
// dash (‒), en dash (–), em dash (—), horizontal bar (―).
const SENTRY_SHORT_ID_PATTERN =
  /\b([A-Za-z][A-Za-z0-9]{1,19})[-‐‑‒–—―](\d{1,6})\b/;
const SENTRY_ISSUE_CONTEXT_WORDS = /\b(sentry|issue|error|fatal|noise|ignor|resolv|escalat)/i;

export function deriveSentryIssueSubject(content: string): string | null {
  const match = content.match(SENTRY_SHORT_ID_PATTERN);
  if (!match) return null;
  if (!SENTRY_ISSUE_CONTEXT_WORDS.test(content)) return null;
  return `sentry:${match[1].toUpperCase()}-${match[2]}`;
}

// KB §13's memory-write-path directive, task 3: "show existing subjects at
// write time... the model wrote `ignore_node` because it never saw
// `ignored_node` existed." A plain list, not full facts (team.ts's
// listKnowledgeSubjects keeps content out for the same token-cost reason) -
// the model only needs to recognize a subject it already used, not re-read
// what it said.
export function existingSubjectsPromptBlock(subjects: string[]): string {
  if (subjects.length === 0) return "";
  return (
    `\n\nSubjects already in the team's knowledge (reuse one of these exact ` +
    `keys if a fact below is about the same subject, rather than inventing a ` +
    `new key for it): ${subjects.join(", ")}`
  );
}

// Never let a malformed structured-output response or a transient model
// error break the chat turn that already completed and was persisted -
// memory writing is a nice-to-have on any given turn, the turn is not.
export async function extractAndWriteMemory(
  ai: Ai,
  team: DurableObjectStub<TeamDO>,
  turn: { userText: string; assistantText: string; isScheduledRun?: boolean },
  attribution: { writtenBy: string; agentName: string; runId: string },
): Promise<void> {
  if (!turn.assistantText.trim()) return;
  try {
    // Task 3: fetched before the extraction call so the model can see it -
    // see existingSubjectsPromptBlock's own comment for why this is keys
    // only, not content.
    const existingSubjects = await team.listKnowledgeSubjects();
    const { object } = await generateObject({
      model: createWorkersAI({ binding: ai })(EXTRACTION_MODEL),
      schema: extractionSchema,
      prompt:
        `You extract durable, team-wide facts from one chat exchange for a shared ` +
        `knowledge base. Only extract something that will still be true and useful ` +
        `to a teammate next week - a policy, a convention, a fixed detail about how ` +
        `the team works.\n\n` +
        `Do NOT extract: greetings, small talk, questions, the assistant describing ` +
        `its own capabilities, or anything that isn't a concrete fact about the team.\n\n` +
        `Examples:\n` +
        `- "we deploy every Tuesday" -> extract {key: "deploy_cadence", content: "The team deploys every Tuesday."}\n` +
        `- "hi" / "how can I help today?" -> extract nothing (empty list)\n` +
        `- "what's the weather like?" -> extract nothing\n` +
        `- "our staging DB is in us-east-1" -> extract {key: "staging_region", content: "Staging DB is in us-east-1."}\n\n` +
        `If in doubt, return an empty list - a wrong or trivial entry pollutes the ` +
        `whole team's shared memory, and returning nothing is always safe.` +
        `${existingSubjectsPromptBlock(existingSubjects)}\n\n` +
        `User: ${turn.userText}\nAssistant: ${turn.assistantText}`,
    });
    // See isDurableFactCandidate's own comment for why promptText is only
    // passed for a scheduled run - turn.userText there is the task's own
    // instructional prompt (agent_tasks.prompt / DEFAULT_TASK_PROMPT), never
    // itself a team fact; for a chat turn it's a human's own words, where
    // overlap with the extracted fact is expected and correct.
    const gateContext = turn.isScheduledRun ? { promptText: turn.userText } : undefined;
    for (const fact of object.facts) {
      if (!isDurableFactCandidate(fact.key, fact.content, gateContext)) {
        console.log("[memory] gate rejected candidate fact", { key: fact.key, content: fact.content });
        continue;
      }
      // Task 2: code overrides the model's key when the subject is
      // deterministically derivable from the content itself - see
      // deriveSentryIssueSubject's own comment.
      const subject = deriveSentryIssueSubject(fact.content) ?? fact.key;
      const result = await team.setKnowledgeEntry(subject, fact.content, attribution);
      if (result.outcome === "conflict") {
        console.log("[memory] write blocked: unattended run vs. human-authored subject", {
          subject,
          conflictId: result.conflictId,
        });
      } else if (result.outcome === "capped") {
        console.log("[memory] write blocked: team knowledge is at its entry cap", { subject });
      } else if (result.archived) {
        console.log("[memory] rule 4: archived coldest scheduler-authored entry to make room", {
          subject,
          archived: result.archived,
        });
      }
    }
  } catch (error) {
    console.error("[memory] extraction failed, turn already persisted:", error);
  }
}
