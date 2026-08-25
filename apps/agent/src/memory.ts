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
const SELF_REFERENTIAL_PATTERN =
  /\b(I am|I'm|as an AI|as your agent|this agent('s)?|my (instructions|tools|configuration|capabilities)|I (?:can|could|don't|do not) (?:help|have access))\b/i;

// A specific count of something transient ("3 new issues", "found 2 alerts")
// is the strongest deterministic signal of a one-off run status report
// rather than a standing team policy - row 9's "events" failure mode,
// concretely: a Sentry digest's own assistantText ("found 3 new issues
// today, ignored NODE-1") is exactly the kind of turn that flows through
// this same extraction path.
const EVENT_COUNT_PATTERN = /\b\d+\s+(?:new\s+)?(?:issues?|errors?|alerts?|emails?|messages?|events?|incidents?)\b/i;

const MIN_FACT_LENGTH = 12;

export function isDurableFactCandidate(key: string, content: string): boolean {
  const text = content.trim();
  if (!key.trim() || text.length < MIN_FACT_LENGTH) return false;
  if (text.endsWith("?")) return false; // questions aren't facts
  if (SELF_REFERENTIAL_PATTERN.test(text)) return false; // "own config" failure mode
  if (EVENT_COUNT_PATTERN.test(text)) return false; // "events" failure mode
  return true;
}

// Never let a malformed structured-output response or a transient model
// error break the chat turn that already completed and was persisted -
// memory writing is a nice-to-have on any given turn, the turn is not.
export async function extractAndWriteMemory(
  ai: Ai,
  team: DurableObjectStub<TeamDO>,
  turn: { userText: string; assistantText: string },
  attribution: { writtenBy: string; agentName: string; runId: string },
): Promise<void> {
  if (!turn.assistantText.trim()) return;
  try {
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
        `whole team's shared memory, and returning nothing is always safe.\n\n` +
        `User: ${turn.userText}\nAssistant: ${turn.assistantText}`,
    });
    for (const fact of object.facts) {
      if (!isDurableFactCandidate(fact.key, fact.content)) {
        console.log("[memory] gate rejected candidate fact", { key: fact.key, content: fact.content });
        continue;
      }
      await team.setKnowledgeEntry(fact.key, fact.content, attribution);
    }
  } catch (error) {
    console.error("[memory] extraction failed, turn already persisted:", error);
  }
}
