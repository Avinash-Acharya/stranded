import type { ThinkScheduledTask, ThinkScheduledTasks } from "@cloudflare/think";
import { scheduleAcceptsTimezone } from "./schedule-validation";
import type { BucketATool } from "./tools/registry";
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
//
// DEFINITION vs INSTANCE (pivot doc §8, 14 Sep 2026 - see agent-instance.ts):
// `instructions`, `tools`, `enabled_vendors` and `model_override` below are
// conceptually DEFINITION data - what the builder authored, what would be
// listed/rated in a marketplace - even though physically this table still
// lives on the agent's own (instance) Durable Object, the same place its
// schedules/triggers/transcript do. That physical split - moving this data
// to a store multiple instances of one definition could share - is
// deliberately NOT done yet: nothing creates a second instance of any
// definition today, so there is nothing to share it with, and the move
// would touch 60+ read/write sites in a single 7,800-line file with no
// integration test harness for a benefit that doesn't exist until end-user
// auth ships the first non-owner instance. Do it then, against a real
// second instance to test with - not speculatively now.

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
  // Live-caught bloat investigation (Aug 2026): JSON Record<string,
  // string[]> mapping a connected vendor's id to the bare tool names
  // disabled on this agent - the write side of the "Prompt footprint"
  // panel's per-tool toggle. A vendor missing from the map, or an empty
  // array, means every one of its tools stays active - the default
  // preserves whatever capability was already there; a human opts a
  // specific tool OUT rather than having to opt every tool IN, so a vendor
  // that adds tools later doesn't silently go quiet. Same security posture
  // as `enabled_vendors`/`model_override`: never patchable via
  // applyConfigPatch/propose_config, only through the dedicated
  // setVendorToolDenylist RPC a human's UI toggle calls.
  disabled_mcp_tools: string;
  // Chat history retention, in days: how long a message survives in this
  // agent's transcript before the sweep alarm deletes it. 0 (the default)
  // means "keep forever" - retention is opt-in, because the alternative is a
  // default that silently destroys a team's history the first time they
  // leave the product alone for a week. Same security posture as
  // `enabled_vendors`/`model_override`: never patchable via
  // applyConfigPatch/propose_config, only through the dedicated
  // setChatRetentionDays RPC a human's edit-form save calls - a model that
  // could shorten its own retention window could erase what it did.
  // When a *person* actually configured this agent, or null if nobody has.
  //
  // This exists because "has an agent_profile row" turned out to be a bad
  // proxy for "has been configured", and the gap silently broke the new-agent
  // wizard (Sep 2026). Four RPCs write this table without configuring
  // anything - setLlmCredentialId, setChatRetentionDays, setVendorEnabled,
  // setVendorToolDenylist - so choosing a model for a brand-new agent created
  // a row with empty instructions, and every "is this agent unconfigured?"
  // check went false. Builder mode then never engaged and the setup chat had
  // an ordinary conversation instead of proposing a config, leaving the agent
  // with no instructions and no sign of why.
  //
  // Only mergeProfilePatch sets it, because that is the only path a human's
  // save or a confirmed propose_config goes through. The four setters above
  // carry it through untouched and must keep doing so - if one of them ever
  // stamps this, the bug comes straight back.
  //
  // It preserves the distinction the old row-existence check was reaching
  // for: a deliberately blank-but-configured agent has a configured_at and an
  // empty instructions string, and is correctly not offered builder mode.
  configured_at: string | null;
  // JSON array of RecommendedConnection (below) - what the onboarding chat
  // decided this agent will need to reach, so the connect step that follows
  // can offer exactly those instead of a cold vendor catalog.
  //
  // READ THIS BEFORE TOUCHING IT: this is NOT `enabled_vendors`, and the
  // difference is the whole security story. `enabled_vendors` is the
  // permission model - an agent physically cannot call a tool it isn't
  // connected to - and is deliberately unpatchable by the model for that
  // reason. This column grants nothing, connects nothing, and is never read
  // when resolving what an agent may call. It is a note for the human,
  // written by the model, rendered as text and acted on only by a person
  // clicking Connect. Keep it that way: the moment anything reads this to
  // decide what an agent can reach, the model is choosing its own
  // permissions (KB §16).
  recommended_connections: string;
  // End-user auth (pivot doc §8, build-order item 2, 14 Sep 2026): a counter
  // on the OWNER instance's row, incremented on every write that changes one
  // of the fields ProfileResyncFields names below (mergeProfilePatch,
  // setVendorEnabled, setLlmCredentialId, setVendorToolDenylist - the only
  // four call sites that construct a row with a real profile_version rather
  // than carrying an existing one through). An end-user instance's own row
  // carries whatever version it was last seeded/resynced AT, not a counter
  // of its own - see profileResyncPatch/cloneProfileForNewInstance below and
  // server.ts's getProfileVersion/seedProfileFromOwner/applyProfileResync.
  // This is the pull half of the propagation story: push (a resync fan-out
  // on every owner save) is the fast path, but a fan-out that silently
  // missed one instance leaves it stale forever unless something can notice
  // - comparing this instance's stored value against a fresh
  // getProfileVersion() call on the owner, at the start of every end-user
  // turn, is that something.
  profile_version: number;
}

/** One connection the onboarding chat decided the agent needs. Advisory
 *  only - see `recommended_connections` above. */
export interface RecommendedConnection {
  /** A one-click catalog vendor id (tools/mcp-servers.ts) when the model
   *  found the vendor already listed there; `null` when it isn't, which is
   *  what tells the UI to show the paste-a-URL card instead of a Connect
   *  button. */
  vendorId: string | null;
  /** Human name for the vendor, e.g. "Linear". Displayed, never resolved. */
  label: string;
  /** Why this agent needs it, in the model's own words - so the connect
   *  step can say what it is for rather than just naming it. */
  reason: string;
}

// Same defensive parse as parseToolIds below, for the same reason: a
// malformed row must degrade to "no recommendations" (a cold but working
// vendor card) rather than throw inside a config read.
export function parseRecommendedConnections(
  json: string | null | undefined,
): RecommendedConnection[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (v): v is RecommendedConnection =>
        !!v &&
        typeof v === "object" &&
        typeof v.label === "string" &&
        typeof v.reason === "string" &&
        (v.vendorId === null || typeof v.vendorId === "string"),
    );
  } catch {
    return [];
  }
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
  imap: imapTool,
};

// No bucket-A tool is enabled by a brand-new agent - same "short default
// list, not a thing users discover" reasoning DEFAULT_ENABLED_VENDOR_IDS
// below already uses for bucket B. A tool becomes enabled only once a human
// actually picks it (chat, or the agent edit form's checkbox list) - never
// an assumption about which vendor this team happens to use.
export const DEFAULT_PROFILE_TOOL_IDS: string[] = [];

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
  { id: "imap", label: "Email (IMAP)", description: imapTool.description },
];

// No agent - primary or not - is seeded with a task of any kind. A brand-new
// agent's `agent_tasks` starts genuinely empty; a team gets a scheduled task
// only once a human writes one (chat, or the agent edit form), pointed at
// whichever tool(s) they actually connected. Nothing here should assume a
// vendor - not even Sentry, the only bucket-A tool this product shipped
// with - since that assumption is exactly what silently spun up a live,
// scheduled "Sentry triage digest" for teams that never touched Sentry.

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

// Same "malformed JSON falls back rather than throwing" idiom as
// parseToolIds above, shaped for a keyed map instead of a flat array -
// disabled_mcp_tools' own doc comment on AgentProfileRow has the full
// reasoning for why "missing/empty = every tool active" is the right
// default here.
export function disabledMcpToolsFromRow(row: AgentProfileRow | null): Record<string, string[]> {
  if (!row?.disabled_mcp_tools) return {};
  try {
    const parsed: unknown = JSON.parse(row.disabled_mcp_tools);
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      !Array.isArray(parsed) &&
      Object.values(parsed as Record<string, unknown>).every(
        (v) => Array.isArray(v) && v.every((x) => typeof x === "string"),
      )
    ) {
      return parsed as Record<string, string[]>;
    }
    return {};
  } catch {
    return {};
  }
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
// showed exactly this gap - `search_context` was never called during a
// scheduled digest run despite its own prompt explicitly instructing it to.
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
// gate doesn't reliably catch a task prompt's own "say so if there's
// nothing to report" instruction being echoed back by the model and later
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

/**
 * One line saying what this agent is FOR, derived from its instructions.
 *
 * The registry (`team_agents`) knows every agent's name and display name and
 * nothing about its job, because the job lives in `agent_profile.instructions`
 * on that agent's own Durable Object. That was fine while the only reader was
 * a person looking at /agents, who can open the agent to find out. It stopped
 * being fine when the inbound MCP server started listing the roster to a
 * model choosing which agent to send a message to: "Bot 1" and "Bot 2" are a
 * coin flip, and `run_agent`'s guard only checks that a name EXISTS, never
 * that it was the intended one.
 *
 * Deliberately the first line rather than a summary. Generating one would
 * mean a model call on the config-save path, and the first line of an
 * instruction block is already, by convention and in every agent this product
 * has created, the sentence that says what the agent does.
 *
 * WHITESPACE IS FLATTENED AND THE RESULT IS CAPPED, and both matter. This
 * string is interpolated into an MCP tool description - a newline or a run of
 * markdown would let a stored instruction restructure the text around it,
 * and the roster repeats once per agent (up to five on the Pro plan) inside a
 * description the model re-reads on every tools/list. Instructions are
 * first-party config a human confirmed, not fetched third-party content
 * (KB §16), so this is structural hygiene rather than a trust boundary - but
 * it is free and the alternative is a description whose shape a config write
 * can change.
 */
export const AGENT_PURPOSE_MAX_LENGTH = 100;

export function agentPurpose(instructions: string | null | undefined): string | null {
  const firstLine = (instructions ?? "")
    .split(/\r?\n/)
    .map((line) =>
      line
        // Markdown a person legitimately writes at the top of an instruction
        // block: a heading, a bullet, a bolded lead-in. Stripped so the
        // purpose reads as a sentence rather than as source.
        .replace(/^\s*[#>\-*+]+\s*/, "")
        .replace(/\*\*/g, "")
        .trim(),
    )
    .find((line) => line.length > 0);
  if (!firstLine) return null;
  const flattened = firstLine.replace(/\s+/g, " ").trim();
  if (flattened.length <= AGENT_PURPOSE_MAX_LENGTH) return flattened;
  // Cut on a word boundary where there is one in reach, so the tail is not a
  // half word - but never search so far back that the result is a fragment.
  const cut = flattened.slice(0, AGENT_PURPOSE_MAX_LENGTH);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > AGENT_PURPOSE_MAX_LENGTH * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}...`;
}

// End-user auth, the agent_profile propagation problem (pivot doc §8,
// build-order item 2, 14 Sep 2026 - see agent-instance.ts). The
// definition/instance split shipped addressing and a registry but
// deliberately left `agent_profile` physically instance-resident - moving it
// to a shared definition-level store needs a real second instance to test
// the move against, and end-user auth is the first thing that creates one.
// That "real second instance" problem is solved here with clone-on-create +
// resync-on-save rather than the full move: a brand-new end-user instance
// starts as a copy of the owner's row, and every owner-instance save fans a
// patch out to every other instance - see server.ts's seedProfileFromOwner/
// applyProfileResync RPCs for the DO-level wiring this feeds.
//
// One field list, used by both the clone (new instance) and the resync
// (existing instance, after an owner save) paths, so they cannot drift into
// copying different things - a resync that copied fewer fields than the
// clone that seeded the same instance would make "seeded" and "in sync"
// mean two different states.
export type ProfileResyncFields = Pick<
  AgentProfileRow,
  | "instructions"
  | "tools"
  | "enabled_vendors"
  | "model_override"
  | "disabled_mcp_tools"
  | "configured_at"
  | "profile_version"
>;

export function profileResyncPatch(ownerRow: AgentProfileRow): ProfileResyncFields {
  return {
    instructions: ownerRow.instructions,
    tools: ownerRow.tools,
    enabled_vendors: ownerRow.enabled_vendors,
    model_override: ownerRow.model_override,
    disabled_mcp_tools: ownerRow.disabled_mcp_tools,
    configured_at: ownerRow.configured_at,
    profile_version: ownerRow.profile_version,
  };
}

// The whole owner row, for a brand-new instance that has no row of its own
// yet - `name`/`updated_at` are the two fields that must NOT be copied
// verbatim (this instance's own definitionName, and a fresh timestamp);
// everything else, including `profile_version`, starts as a byte-identical
// copy of whatever the owner currently has, which is what "seeded" means.
// `ownerRow: null` (the owner itself has never been configured) seeds an
// equally-unconfigured instance, using the same defaults writeAgentProfile's
// other callers fall back to - a blank owner should never appear to produce
// a *more* configured clone than itself.
export function cloneProfileForNewInstance(
  ownerRow: AgentProfileRow | null,
  definitionName: string,
): AgentProfileRow {
  const now = new Date().toISOString();
  if (!ownerRow) {
    return {
      id: 1,
      name: definitionName,
      instructions: "",
      tools: JSON.stringify(DEFAULT_PROFILE_TOOL_IDS),
      enabled_vendors: JSON.stringify(DEFAULT_ENABLED_VENDOR_IDS),
      model_override: null,
      updated_at: now,
      disabled_mcp_tools: "{}",
      recommended_connections: "[]",
      configured_at: null,
      profile_version: 1,
    };
  }
  return { ...ownerRow, name: definitionName, updated_at: now };
}

// The merge half of a resync: applies a ProfileResyncFields patch onto
// whatever row this instance already has (or the same "brand new" defaults
// cloneProfileForNewInstance falls back to, if a resync somehow reaches an
// instance that was never seeded at all - defensive, not an expected path).
// `id`/`name`/`recommended_connections` are carried through from the
// instance's own current row, never from the patch - recommended_connections
// in particular is onboarding-chat advisory text for a human, not part of
// what keeps an instance's actual behavior in sync with its definition, so a
// resync must never overwrite it with the owner's (likely stale-for-this-
// instance, or simply different) copy.
export function mergeProfileResync(
  current: AgentProfileRow | null,
  patch: ProfileResyncFields,
  definitionName: string,
): AgentProfileRow {
  return {
    id: 1,
    name: current?.name ?? definitionName,
    instructions: patch.instructions,
    tools: patch.tools,
    enabled_vendors: patch.enabled_vendors,
    model_override: patch.model_override,
    updated_at: new Date().toISOString(),
    disabled_mcp_tools: patch.disabled_mcp_tools,
    recommended_connections: current?.recommended_connections ?? "[]",
    configured_at: patch.configured_at,
    profile_version: patch.profile_version,
  };
}
