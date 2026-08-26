import type { ThinkScheduledTask, ThinkScheduledTasks } from "@cloudflare/think";
import { PRIMARY_AGENT_NAME } from "./agent-destroy";
import { scheduleAcceptsTimezone } from "./schedule-validation";
import type { BucketATool } from "./tools/registry";
import { sentryTool } from "./tools/sentry";
import { imapTool } from "./tools/imap";

// Task 1 of the onboarding redesign (see .superpowers/sdd/onboarding-redesign-tasks):
// turns the single hardcoded agent (fixed tools, fixed daily Sentry digest,
// no instructions block) into a stored, editable row the agent DO reads on
// wake. This module holds the DO-independent logic - row shapes, the
// id -> BucketATool catalog, the default-seed row, and the pure mapping from
// `agent_tasks` rows to `ThinkScheduledTasks` - so it can be unit tested
// without a real Durable Object SQLite instance (this repo's vitest setup
// has no @cloudflare/vitest-pool-workers; every other DO-backed table in
// server.ts/team.ts is likewise untested at the `this.sql` layer). The
// `this.sql` CREATE TABLE / SELECT / INSERT glue itself stays in
// server.ts's `StrandedAgent`, mirroring how `agent_meta`
// (ensureAgentMetaReady) is already done there.

export interface AgentProfileRow {
  id: number;
  name: string;
  instructions: string;
  tools: string; // JSON array of tool ids, e.g. ["sentry"]
  // JSON array of vendor MCP server ids (tools/mcp-servers.ts + TeamDO's
  // custom servers) this agent is allowed to connect to on wake. Final
  // verdict on tool connectivity (Aug 2026), Part 2: "This is your
  // permission model, and it's free. An agent physically cannot call a tool
  // it isn't connected to." Deliberately never patchable via
  // applyConfigPatch/propose_config - only the Connections page's
  // connect/disconnect actions write this, so nothing the model reads can
  // widen it mid-run (KB §16, §8.7's security line).
  enabled_vendors: string;
  // Which LLM credential this agent uses - an id into TeamDO's `credentials`
  // vault ("llm" for the team's default key, "llm:<slug>" for a named one
  // added later), not a bare model-id string. Selecting a whole credential
  // rather than just a model string is what lets one agent run on a
  // different key entirely, not only a different model off the same one -
  // see llmCredentialIdFromRow below. `null` means "use the team default."
  // Column name kept as `model_override` (no migration needed - nothing
  // ever wrote to it before this).  Same security posture as
  // `enabled_vendors`: never patchable via applyConfigPatch/propose_config,
  // only through the dedicated setLlmCredentialId RPC a human's edit-form
  // save calls (KB §16 - nothing the model reads may pick its own model).
  model_override: string | null;
  updated_at: string;
}

export interface AgentTaskRow {
  id: string;
  name: string;
  schedule: string; // Think DSL string - see Global Constraint 3
  timezone: string;
  prompt: string;
  tools: string | null; // JSON array or NULL (NULL = use agent_profile.tools)
  enabled: number; // SQLite boolean: 0 or 1
  last_run_at: string | null;
  last_run_status: string | null;
  created_at: string;
  updated_at: string;
}

// Task 3's seam: the id -> BucketATool catalog lives in exactly one place,
// so adding a second bucket-A tool (or Task 7's conditional `propose_config`)
// is a new entry here, not new wiring in server.ts.
const TOOL_CATALOG: Record<string, BucketATool<any>> = {
  sentry: sentryTool,
  imap: imapTool,
};

export const DEFAULT_PROFILE_TOOL_IDS: string[] = ["sentry"];

export interface ToolCatalogEntry {
  id: string;
  label: string;
  description: string;
}

// Task 6's edit-page checkbox list needs id + human label pairs, not just
// the bare id list TOOL_CATALOG above already has - kept as a thin export
// alongside it rather than a second, separately-maintained catalog, so
// adding a new bucket-A tool is still exactly one place (TOOL_CATALOG) plus
// one more line here for its display label.
export const TOOL_CATALOG_ENTRIES: ToolCatalogEntry[] = [
  { id: "sentry", label: "Sentry", description: sentryTool.description },
  { id: "imap", label: "Email (IMAP)", description: imapTool.description },
];

export const DEFAULT_TASK_NAME = "Sentry triage digest";
// Think's scheduling DSL (Global Constraint 3): `every day at HH:mm`.
export const DEFAULT_TASK_SCHEDULE = "every day at 09:00";
export const DEFAULT_TASK_TIMEZONE = "UTC";

// Verbatim from the pre-Task-1 hardcoded handler (server.ts, the
// sentryTriageDigest literal) - preserves the zero-configuration default for
// a brand-new agent exactly as it behaved before this table existed.
export const DEFAULT_TASK_PROMPT =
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

// Pure builder for the one seed row a brand-new agent gets - kept separate
// from the INSERT itself so the exact field values are directly testable
// without touching `this.sql`.
export function buildDefaultTaskRow(id: string, now: string): AgentTaskRow {
  return {
    id,
    name: DEFAULT_TASK_NAME,
    schedule: DEFAULT_TASK_SCHEDULE,
    timezone: DEFAULT_TASK_TIMEZONE,
    prompt: DEFAULT_TASK_PROMPT,
    tools: null,
    enabled: 1,
    last_run_at: null,
    last_run_status: null,
    created_at: now,
    updated_at: now,
  };
}

// Brief item 2's "seed-on-empty" decision, isolated as a pure function of
// "what rows already exist" so it's testable independent of `this.sql`:
// zero existing rows means a brand-new agent, so it gets exactly the one
// default row; any existing rows (including a team that deliberately
// deleted every task) are returned unchanged - never re-seeded.
export function seedDefaultTaskIfEmpty(
  existingRows: AgentTaskRow[],
  id: string,
  now: string,
): AgentTaskRow[] {
  if (existingRows.length > 0) return existingRows;
  return [buildDefaultTaskRow(id, now)];
}

// Task 9 fix (onboarding redesign): the "which agent" half of the
// seed-on-empty decision, split out from seedDefaultTaskIfEmpty's "how many
// rows exist" half so both are independently unit-testable. Written under
// Task 1, before a team could have more than one agent, seedDefaultTaskIfEmpty
// alone answered "should this brand-new agent get the default digest" - true
// at the time, since "zero rows" and "this is the team's one and only agent"
// were the same fact. Task 3 added the ability to create additional agents
// without updating the seeding call site, so a brand-new *secondary* agent
// (this task's own "+ New agent" flow) silently inherited the daily Sentry
// digest the moment its DO was first touched - contradicting this task's own
// verification requirement ("confirm it starts empty - no default Sentry
// task, that's only for the primary agent"). server.ts's
// ensureDefaultTaskSeeded calls this before ever calling
// seedDefaultTaskIfEmpty.
export function shouldSeedDefaultTask(agentName: string): boolean {
  return agentName === PRIMARY_AGENT_NAME;
}

// Safe JSON-array-of-strings parse, used for both agent_profile.tools and a
// task row's own tools override. Malformed/non-array JSON falls back rather
// than throwing - a bad row here must never take down a scheduled run or a
// chat turn's tool set.
export function parseToolIds(json: string | null | undefined, fallback: string[]): string[] {
  if (!json) return fallback;
  try {
    const parsed = JSON.parse(json);
    if (Array.isArray(parsed) && parsed.every((v) => typeof v === "string")) {
      return parsed;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

// Task 3: unknown ids are dropped rather than throwing - a stale id left
// over from a removed catalog entry shouldn't break tool resolution for the
// rest of the list.
export function resolveTools(ids: string[]): BucketATool<any>[] {
  return ids.map((id) => TOOL_CATALOG[id]).filter((t): t is BucketATool<any> => Boolean(t));
}

export function profileToolIdsFromRow(row: AgentProfileRow | null): string[] {
  if (!row) return DEFAULT_PROFILE_TOOL_IDS;
  return parseToolIds(row.tools, DEFAULT_PROFILE_TOOL_IDS);
}

// New agents default to zero enabled vendors, not "all of them" - the Final
// verdict doc's own guidance ("keep the per-agent enabled list short ... as
// the default in the UI, not a thing users discover"). A vendor becomes
// enabled the moment a human connects it via the Connections page
// (connectVendor in server.ts writes this same field), never any other way.
export const DEFAULT_ENABLED_VENDOR_IDS: string[] = [];

export function enabledVendorIdsFromRow(row: AgentProfileRow | null): string[] {
  if (!row) return DEFAULT_ENABLED_VENDOR_IDS;
  return parseToolIds(row.enabled_vendors, DEFAULT_ENABLED_VENDOR_IDS);
}

// The team's always-present default LLM credential's vault id (TeamDO's
// `credentials` table, server.ts's LLM branch of POST /api/team/credential).
// Every other named config a team adds lives under `llm:<slug>`.
export const DEFAULT_LLM_CREDENTIAL_ID = "llm";

export function llmCredentialIdFromRow(row: AgentProfileRow | null): string {
  return row?.model_override || DEFAULT_LLM_CREDENTIAL_ID;
}

// A scheduled task's tool set: its own `tools` override if set, otherwise
// the agent's own agent_profile.tools (brief item 2's "NULL = use
// agent_profile.tools").
export function taskToolIds(row: AgentTaskRow, profileToolIds: string[]): string[] {
  return parseToolIds(row.tools, profileToolIds);
}

// The credential-guard set for one task row: always "llm" (a scheduled turn
// needs a model to run at all, same as the pre-Task-1 hardcoded check) plus
// every credential the row's resolved tools need. Deduped since two tools
// could in principle share a credentialProvider.
export function requiredCredentialProviders(row: AgentTaskRow, profileToolIds: string[]): string[] {
  const tools = resolveTools(taskToolIds(row, profileToolIds));
  return Array.from(new Set(["llm", ...tools.map((t) => t.credentialProvider)]));
}

// Row 13 of the memory build-out: deterministic pre-search, not dependent
// on the model choosing to call search_context. §13's live verification run
// showed exactly this gap - `search_context` was never called during the
// Sentry digest despite DEFAULT_TASK_PROMPT explicitly instructing it to.
// `AgentSearchProvider.search()` ANDs every word of whatever string it's
// given into one FTS5 MATCH query (confirmed by reading
// node_modules/agents/dist/.../session/index.js) - passing an entire task
// prompt as one query would almost never match a real entry, since a stored
// fact is a single short sentence, not a paragraph. This instead pulls a
// handful of content words out of the prompt and searches per-keyword in
// server.ts, merging hits - see buildTaskMessageWithKnowledge below for how
// the merged result gets folded into the submitted message.
//
// A short, task-agnostic stopword list, not a full NLP pipeline - this only
// needs to strip words too common to usefully narrow an FTS5 search
// (articles, prepositions, the digest prompt's own scaffolding language
// like "before"/"instead"/"otherwise"). Deliberately conservative: a
// stopword that leaks through just costs one wasted search call, not a
// wrong answer.
const SEARCH_KEYWORD_STOPWORDS = new Set([
  "about", "affected", "already", "before", "call", "could", "daily", "digest",
  "don't", "each", "every", "give", "instead", "issues", "itself", "just",
  "keyword", "known", "least", "look", "many", "not", "none", "often",
  "otherwise", "other", "own", "raw", "rather", "repeating", "say", "scheduled",
  "short", "sorted", "than", "that", "their", "them", "then", "there", "these",
  "this", "those", "top", "unresolved", "which", "with", "without", "would",
  "yourself",
]);

// Exported for unit testing (server.ts has no @cloudflare/vitest-pool-workers
// available to exercise the real DO-backed search call this feeds).
export function extractSearchKeywords(text: string, max = 8): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 4 && !SEARCH_KEYWORD_STOPWORDS.has(w));
  return Array.from(new Set(words)).slice(0, max);
}

// Folds deterministically-retrieved knowledge into the message actually
// submitted for a scheduled/manual task run. `knowledge` is `null` when
// nothing was found - deliberately produces the prompt unchanged in that
// case rather than injecting a "nothing found" preamble: row 12's write
// gate doesn't reliably catch a phrase like DEFAULT_TASK_PROMPT's own "no
// Sentry project is connected yet" being echoed back by the model and later
// mistaken for a durable fact by the end-of-run extraction pass, so the
// safer fix is to never put that kind of absence claim in the transcript
// from this path at all - see memory.ts's isDurableFactCandidate, which
// this deliberately doesn't lean on as a backstop for this specific risk.
export function buildTaskMessageWithKnowledge(prompt: string, knowledge: string | null): string {
  if (!knowledge) return prompt;
  return (
    `[Retrieved automatically from the team's existing knowledge - reference it if ` +
    `relevant, but do not restate it back as if it were new information]\n${knowledge}\n\n` +
    `---\n\n${prompt}`
  );
}

// Same heuristic as the Cloudflare Agents SDK's own internal
// estimateStringTokens (node_modules/agents/dist/compaction-helpers-*.js) -
// not exported by the package, so replicated here rather than depended on.
// Deliberately the same formula, not a different guess: the KB §13 finding
// this backs (row 13's pre-search tripping an 8,000 TPM provider limit at
// 124 real entries) was measured against the SDK's own accounting, so the
// cap enforcing it needs to agree with that accounting, not a second
// independent estimate that could disagree by a large margin.
const TOKEN_ESTIMATE_WORD_MULTIPLIER = 1.3;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  const charEstimate = text.length / 4;
  const wordEstimate =
    text.split(/\s+/).filter(Boolean).length * TOKEN_ESTIMATE_WORD_MULTIPLIER;
  return Math.ceil(Math.max(charEstimate, wordEstimate));
}

export interface ScheduledTaskDeps {
  // Batch credential check for one row's required providers - true only if
  // every required credential is present. Kept as one call per row (not
  // per-provider) so the caller can fetch the Team DO stub once per row,
  // mirroring the original `Promise.all([team.getCredential("llm"), ...])`
  // shape.
  checkCredentials: (providers: string[]) => Promise<boolean>;
  // Runs the row's prompt as a real turn - parameterized submission logic,
  // reusing exactly how the old hardcoded handler submitted its message.
  submit: (row: AgentTaskRow) => Promise<void>;
}

// Replaces the old single hardcoded `sentryTriageDigest` entry: maps every
// `enabled = 1` row into a ThinkScheduledTask, schedule/timezone carried
// through unchanged, credential-guarded per row (brief item 2's "keep the
// existing credential-guard behavior... apply it per-row").
export function buildScheduledTasks(
  rows: AgentTaskRow[],
  profileToolIds: string[],
  deps: ScheduledTaskDeps,
): ThinkScheduledTasks {
  const tasks: ThinkScheduledTasks = {};
  for (const row of rows) {
    if (!row.enabled) continue;
    tasks[row.id] = {
      // Think's DSL type is a template-literal union; the DB column is a
      // plain TEXT column with no validator yet (Task 6's job per Global
      // Constraint 3) - cast at this one boundary rather than widening the
      // type everywhere else.
      schedule: row.schedule,
      // Bug found via live verification (see scheduleAcceptsTimezone's
      // comment, schedule-validation.ts): Think's real parser throws for an
      // interval schedule ("every N minutes/hours") if a timezone is
      // attached at all, even the column's default 'UTC' - only the
      // wall-clock forms accept one. `row.timezone` is a NOT NULL column, so
      // it can't simply be omitted at the DB layer; it's dropped here, at
      // the one place a `ThinkScheduledTask` is actually constructed.
      timezone: scheduleAcceptsTimezone(row.schedule) ? row.timezone : undefined,
      retry: { maxAttempts: 3 },
      handler: async () => {
        const required = requiredCredentialProviders(row, profileToolIds);
        if (!(await deps.checkCredentials(required))) return;
        await deps.submit(row);
      },
    } as ThinkScheduledTask;
  }
  return tasks;
}
