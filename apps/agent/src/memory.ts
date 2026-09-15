import { generateObject } from "ai";
import { z } from "zod";
import { createWorkersAI } from "workers-ai-provider";
import type { TeamDO } from "./team";
import { estimateTokens } from "./agent-profile";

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

// 2026-08-28, live-caught: a stuck SentryErrorMonitor task (its MCP
// connection was never completed) wrote a dozen near-duplicate entries
// across a handful of runs - "the schedule disables itself", "the agent
// posts to the main channel", "needs to be added [to Connections] before
// the tool will appear", "the schedule can be manually re-enabled" - none
// said "I" or "this agent", so SELF_REFERENTIAL_PATTERN missed all of them,
// and isRestatementOfPrompt's overlap check didn't catch them either (each
// run phrased its own prompt slightly differently, so word overlap against
// that one turn's exact prompt text stayed under the 60% cutoff even though
// every one of these is unmistakably "what this task/schedule/agent does or
// needs," never a team-wide fact). That pile of junk then got re-injected
// into every subsequent run's prompt (existingSubjectsPromptBlock) - by the
// time it was caught, one run's request had grown to ~31k tokens against an
// 8k-token model limit. Same remediation as SELF_REFERENTIAL_PATTERN's own
// history: the exact phrases that slipped through, added by name.
const TASK_SELF_DESCRIPTION_PATTERN =
  /\b(needs to be added|will appear (as a callable function|once)|the (?:\w+ )?(schedule|task) (runs?|disables?|queries?|can be)|the agent (posts|saves|disables) |sav(?:es?|ed) .*\bto (?:long-term )?memory|paste your .*\burl|does not self-heal|manually re-enabled|re-enables? it)\b/i;

// 2026-08-26, live-caught via an Activity log spot-check: a candidate can be
// a complete, non-question declarative sentence and still not be a team
// fact - "let me know what criteria you're using (e.g., severity, impact)
// and we can dive deeper into the specific error details for each node" is
// the assistant extending an offer to keep talking, not a policy. It ends
// with a period, says nothing self-referential, and names no event count, so
// none of the three checks above catch it. These phrases are near-
// exclusively how a chat model closes a turn, never how a durable fact
// reads.
const ASSISTANT_OFFER_PATTERN =
  /\b(let me know|feel free to|we can dive deeper|happy to help|don't hesitate|if you(?:'d| would)? (?:like|want|need))\b/i;

// 2026-09-09, live-caught on /memory: six entries, written across two runs a
// minute apart, every one of them the model paraphrasing its own system
// prompt back as a team fact - "No webhook is used", "No schedule is used for
// the agent", "The team prefers a minimal schedule (e.g., every 15 minutes)
// over instant response via webhook", "The maximum number of agents is 5".
//
// This is the 2026-08-25 failure mode exactly (DEFAULT_TASK_PROMPT restated
// as knowledge), recurring against a *different* prompt: server.ts's
// PLATFORM_CAPABILITIES, which shipped 2026-09-08 and is prepended to
// AGENT_GUARDRAILS on every single turn. It enumerates the seven triggers,
// the schedule floor and the plan's agent cap, so it is a standing supply of
// fluent, declarative, entirely non-team sentences sitting in every
// transcript this extractor reads. The existing filters were written against
// the phrases of the previous incident and covered none of it.
//
// isRestatementOfPrompt cannot help here twice over: it is deliberately not
// applied to chat turns (see its own comment), and these came from a chat
// turn - and pointing it at PLATFORM_CAPABILITIES instead would be worse
// than useless, because its ratio is "how many of the *fact's* words appear
// in the prompt", so a 350-word platform description of common product nouns
// would reject half of every real fact a team ever states. So this stays
// what the previous two waves settled on: the exact phrases that got
// through, added by name.
//
// One of these numbers had already gone stale on the way in - the schedule
// floor became 10 minutes on 2026-09-09 and the entry says 15 - which is the
// second-order argument for the gate. The prompt interpolates
// MIN_SCHEDULE_INTERVAL_MINUTES precisely so a constant cannot drift; memory
// copied the rendered sentence and drifted inside a day.
const PLATFORM_RESTATEMENT_PATTERN =
  /\b(?:configured role is|(?:max|maximum) number of agents|plan allows up to|up to \d+ agents?|shortest (?:allowed )?interval|minimum (?:allowed |schedule )?interval|minimal schedule|instant response via|the agent will (?:automatically )?(?:answer|reply|respond|run)|inbound quer(?:y|ies)|delay between (?:a|the) user)\b/i;

// The absence of a configuration is never a durable fact. "No webhook is
// used" is true until somebody clicks Create, at which point it is a lie
// that outlives the click - and unlike a stale positive fact, nothing will
// ever contradict it in a later transcript to trigger a supersede, because
// nobody says "a webhook is used" out loud once one exists.
//
// Scoped to configuration nouns rather than any negated sentence on purpose:
// "No customer data leaves the EU" is a real, durable team policy and has to
// keep getting through. This file is biased toward over-rejecting, but not
// toward rejecting every sentence that begins with "no".
const NEGATIVE_CONFIGURATION_PATTERN =
  /\bno\s+(?:\w+\s+){0,2}(?:webhook|schedule|cron|trigger|integration|connection|credential|api key|mcp server|tool|task)s?\s+(?:is|are)\s+(?:used|configured|set|set up|enabled|connected|in use)\b/i;

const MIN_FACT_LENGTH = 12;

// The extraction prompt's own few-shot examples, as data rather than as
// prose baked into the prompt string - because the model echoes them back
// as real facts, and the gate below has to know what they are in order to
// catch that.
//
// Live-caught 14 Sep 2026, and it is the exact failure this file has now
// hit four times: a new prompt block is a new source of extractable junk.
// Here the prompt block is this extractor's *own* examples. A turn whose
// real content was "rdgrg" -> "ight" produced
// `{key: "deploy_cadence", content: "The team deploys every Tuesday."}` -
// verbatim example #1 - and it landed on /memory as a team fact nobody had
// ever said. A small model given nothing to extract does not reliably
// return the empty list the prompt asks for; it returns the nearest thing
// it was shown.
//
// Keeping the examples here (and interpolating them into the prompt) is
// what stops the gate and the prompt drifting apart - the same
// one-source-of-truth reasoning describeAgentRoster already applies to the
// MCP tool descriptions it is built from.
export const EXTRACTION_EXAMPLES = [
  { said: "we deploy every Tuesday", key: "deploy_cadence", content: "The team deploys every Tuesday." },
  { said: "our staging DB is in us-east-1", key: "staging_region", content: "Staging DB is in us-east-1." },
] as const;

function normalizeForEcho(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// Rejects a candidate that reproduces one of the examples above *and* has
// no support in the turn it was supposedly extracted from.
//
// Deliberately not a flat "never extract this sentence": a team that really
// does deploy every Tuesday, and says so, must still get that fact written
// down - the example was picked precisely because it is the shape of a real
// fact. The discriminator is the transcript. If the turn shares not one
// significant word with the example, the model did not extract it from the
// turn; it copied it from its own instructions.
export function isExtractionExampleEcho(content: string, turnText: string | undefined): boolean {
  const normalized = normalizeForEcho(content);
  const example = EXTRACTION_EXAMPLES.find((e) => normalizeForEcho(e.content) === normalized);
  if (!example) return false;
  // No transcript to check against - treat a verbatim example as an echo,
  // since nothing can vouch for it.
  if (!turnText?.trim()) return true;
  const turnWords = significantWords(turnText);
  for (const word of significantWords(example.content)) {
    if (turnWords.has(word)) return false;
  }
  return true;
}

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
  context?: { promptText?: string; turnText?: string; retrievedText?: string },
): boolean {
  const text = content.trim();
  if (!key.trim() || text.length < MIN_FACT_LENGTH) return false;
  // Checked before every keyword gate below: an echoed example is a
  // well-formed, plausible-looking fact by construction - none of the
  // pattern gates can catch it, because the examples were chosen to look
  // exactly like the thing this extractor is supposed to produce.
  if (isExtractionExampleEcho(text, context?.turnText)) return false;
  if (text.endsWith("?")) return false; // questions aren't facts
  if (SELF_REFERENTIAL_PATTERN.test(text)) return false; // "own config" failure mode
  if (TASK_SELF_DESCRIPTION_PATTERN.test(text)) return false; // "own config", 2nd wave
  if (PLATFORM_RESTATEMENT_PATTERN.test(text)) return false; // "own config", 3rd wave
  if (NEGATIVE_CONFIGURATION_PATTERN.test(text)) return false; // absence isn't a fact
  if (EVENT_COUNT_PATTERN.test(text)) return false; // "events" failure mode
  if (ASSISTANT_OFFER_PATTERN.test(text)) return false; // "let me know" failure mode
  if (context?.promptText && isRestatementOfPrompt(text, context.promptText)) return false;
  // Knowledge ingestion (Tier 1, pivot doc §9). A turn that called
  // `search_knowledge` had passages of the builder's own uploaded documents
  // put in front of the model, and the reply is routinely a paraphrase of
  // them - which this extractor cannot distinguish from a fact a teammate
  // stated, because by construction it looks exactly like one. Unchecked,
  // every question answered from a manual copies a sentence of that manual
  // into team memory, and the two stores CLAUDE.md requires to stay separate
  // merge one row at a time.
  //
  // Same overlap test as `promptText` above, and for the same underlying
  // reason: this is text the model was HANDED, not text a human on the team
  // chose to say. Applied to chat turns as well as scheduled ones, unlike
  // `promptText` - a builder chatting with their own agent is exactly when
  // this fires most.
  //
  // It does not catch a genuinely new fact stated in the same turn, which is
  // correct: overlap is measured against the retrieved passages, so a fact
  // that is not mostly a restatement of them still gets through.
  if (context?.retrievedText && isRestatementOfPrompt(text, context.retrievedText)) return false;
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

// KB §13's memory-write-path directive, task 3, upgraded 2026-08-26 (KB
// §9a.6, "pre-write contradiction context"): "show existing subjects at
// write time... the model wrote `ignore_node` because it never saw
// `ignored_node` existed." A bare key list fixed the naming half of that but
// not the actual problem it was named for - the model could reuse a key by
// guessing the subject match from its slug, but never saw whether the new
// fact it was about to write agreed or disagreed with what's already there.
// This sends content too, so it can. Caveat, and it stays a caveat, not a
// solved problem: this reduces the odds of a contradictory write, it doesn't
// eliminate them - the model still has to notice and choose to reuse the
// key. That's the accepted trade at this stage; see KB §9a.6 for why it's
// not filed as done.
//
// team.ts's listRecentKnowledgeEntries already bounds row count
// (MAX_PREWRITE_SUBJECTS, most-recently-touched first); this applies the
// token ceiling on top, using the same estimateTokens accounting
// MAX_PRESEARCH_TOKENS (server.ts) uses for the same kind of budget.
// Truncates one long value rather than dropping the whole entry, then drops
// from the tail (the oldest end of the already most-recent-first list) if
// the running total still doesn't fit - a partial entry beats a missing one
// for catching a contradiction.
const MAX_PREWRITE_TOKENS = 1200;
const MAX_PREWRITE_VALUE_CHARS = 300;

export function existingSubjectsPromptBlock(
  entries: { key: string; content: string }[],
): string {
  if (entries.length === 0) return "";
  const lines: string[] = [];
  let tokens = 0;
  for (const { key, content } of entries) {
    const value =
      content.length > MAX_PREWRITE_VALUE_CHARS
        ? `${content.slice(0, MAX_PREWRITE_VALUE_CHARS)}...`
        : content;
    const line = `- ${key}: ${value}`;
    const lineTokens = estimateTokens(line);
    if (lines.length > 0 && tokens + lineTokens > MAX_PREWRITE_TOKENS) break;
    lines.push(line);
    tokens += lineTokens;
  }
  return (
    `\n\nKNOWN TEAM FACTS — if a fact below updates or contradicts one of ` +
    `these, write it under that exact key. Do not invent a new key for it:\n` +
    lines.join("\n")
  );
}

// Never let a malformed structured-output response or a transient model
// error break the chat turn that already completed and was persisted -
// memory writing is a nice-to-have on any given turn, the turn is not.
export async function extractAndWriteMemory(
  ai: Ai,
  team: DurableObjectStub<TeamDO>,
  turn: {
    userText: string;
    assistantText: string;
    isScheduledRun?: boolean;
    /**
     * The passages `search_knowledge` returned during this turn, if any -
     * see `isDurableFactCandidate`'s `retrievedText` gate for why a turn
     * that read the builder's documents must not mine them into team memory.
     */
    retrievedText?: string;
  },
  attribution: { writtenBy: string; agentName: string; runId: string },
): Promise<void> {
  if (!turn.assistantText.trim()) return;
  try {
    // Task 3: fetched before the extraction call so the model can see it -
    // see existingSubjectsPromptBlock's own comment: this now carries
    // content, not just keys, so the model can catch a contradiction, not
    // only recognize a subject by its key name.
    const existingEntries = await team.listRecentKnowledgeEntries();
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
        EXTRACTION_EXAMPLES.map(
          (e) => `- "${e.said}" -> extract {key: "${e.key}", content: "${e.content}"}\n`,
        ).join("") +
        `- "hi" / "how can I help today?" -> extract nothing (empty list)\n` +
        `- "what's the weather like?" -> extract nothing\n\n` +
        `The examples above are illustrations, not facts about this team. Never ` +
        `return one of them unless this exchange actually states it.\n\n` +
        `If in doubt, return an empty list - a wrong or trivial entry pollutes the ` +
        `whole team's shared memory, and returning nothing is always safe.` +
        `${existingSubjectsPromptBlock(existingEntries)}\n\n` +
        `User: ${turn.userText}\nAssistant: ${turn.assistantText}`,
    });
    // See isDurableFactCandidate's own comment for why promptText is only
    // passed for a scheduled run - turn.userText there is the task's own
    // instructional prompt (agent_tasks.prompt / DEFAULT_TASK_PROMPT), never
    // itself a team fact; for a chat turn it's a human's own words, where
    // overlap with the extracted fact is expected and correct.
    // `turnText` is passed on every branch, unlike `promptText`: the
    // example-echo gate needs the transcript to tell "the team said this"
    // from "the model copied this out of its own prompt", and that question
    // is just as live on a chat turn as on a scheduled one.
    const gateContext = {
      turnText: `${turn.userText}\n${turn.assistantText}`,
      ...(turn.isScheduledRun ? { promptText: turn.userText } : {}),
      // Passed on every branch, like turnText and unlike promptText: a
      // builder chatting with their own agent is the commonest way a
      // knowledge document gets paraphrased into a plausible-looking "team
      // fact", not a scheduled run.
      ...(turn.retrievedText ? { retrievedText: turn.retrievedText } : {}),
    };
    for (const fact of object.facts) {
      if (!isDurableFactCandidate(fact.key, fact.content, gateContext)) {
        console.log("[memory] gate rejected candidate fact", { key: fact.key, content: fact.content });
        continue;
      }
      // Task 2: code overrides the model's key when the subject is
      // deterministically derivable from the content itself - see
      // deriveSentryIssueSubject's own comment. 2026-08-26, live-caught: that
      // override ran unconditionally, so it could clobber a correct reuse
      // the model had just made from existingSubjectsPromptBlock's contents
      // - a fact naming "NODE-1" alongside "issues" forced `sentry:NODE-1`
      // even when the model had already (correctly) chosen to update a
      // pre-existing non-sentry key covering the same subject (e.g.
      // `important_node`), producing two contradictory rows instead of one
      // updated row. The override exists to collapse the model's own *novel*
      // key guesses onto one canonical form across turns - it was never
      // meant to overrule a key the model picked because it already saw it
      // in the known-facts block. Skip the override when the model's key is
      // already one of the entries it was just shown.
      const subject = existingEntries.some((e) => e.key === fact.key)
        ? fact.key
        : (deriveSentryIssueSubject(fact.content) ?? fact.key);
      const result = await team.setKnowledgeEntry(subject, fact.content, attribution);
      if (result.outcome === "conflict") {
        console.log("[memory] write blocked: unattended run vs. human-authored subject", {
          subject,
          conflictId: result.conflictId,
        });
      } else if (result.outcome === "capped") {
        console.log("[memory] write blocked: team knowledge is at its entry cap", { subject });
      } else if (result.evicted) {
        console.log("[memory] rule 4: evicted coldest scheduler-authored entry to make room", {
          subject,
          evicted: result.evicted,
        });
      }
    }
  } catch (error) {
    console.error("[memory] extraction failed, turn already persisted:", error);
  }
}
