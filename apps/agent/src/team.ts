import { Agent } from "agents";
import { AgentSearchProvider } from "agents/experimental/memory/session";
import {
  evaluateRateWindow,
  EXPORTS_PER_HOUR,
  KNOWLEDGE_INGESTS_PER_HOUR,
  TEAM_WEBHOOK_FIRES_PER_HOUR,
} from "./agent-webhook";
import { browserDailyCeiling } from "./browser-access";
import { SANDBOX_RUNS_PER_DAY } from "./sandbox-access";
import type { ExportKnowledgeDoc } from "./agent-export";
import {
  chunkText,
  deriveTitle,
  newDocumentId,
  scopeKey,
  validateDocumentText,
} from "./knowledge-ingest";
import {
  deleteDocumentVectors,
  indexDocument,
  searchKnowledge,
  type KnowledgeHit,
} from "./knowledge-index";
import {
  countKnowledgeDocs,
  deleteKnowledgeDoc,
  exportKnowledgeDocs,
  getKnowledgeDoc,
  insertKnowledgeDoc,
  knowledgeDocRefs,
  listKnowledgeDocs,
  PREVIEW_CHARS,
  type KnowledgeDocSummary,
} from "./knowledge-store";
import {
  discoverOAuthServerInfo,
  refreshAuthorization,
  selectResourceURL,
} from "@modelcontextprotocol/client";
import {
  getActivityFacets as getActivityFacetsRows,
  listActivity as listActivityRows,
  type ActivityFacets,
  type ActivityPage,
  type ActivityQueryInput,
} from "./activity-log";
import {
  consumeRun as consumeRunRow,
  dropAgentAllowances as dropAllowancesForAgent,
  listAllowanceHolders as listAllowanceHolderRows,
  pruneAllowances as pruneAllowanceRows,
  recordGrant as recordGrantRow,
  refundRun as refundRunRow,
  summariseAllowance as summariseAllowanceRows,
  type AllowanceGrant,
  type AllowanceHolder,
  type AllowanceSummary,
  type ConsumeResult,
} from "./allowance";
import {
  listEndUserToolCalls,
  recordEndUserToolCall,
  type ToolCallEntry,
} from "./end-user-tool-log";
import {
  billingMonth,
  type BillableUsage,
  getBillableUsage,
  recordBillableRun,
  withinCredit,
} from "./billable-runs";
import {
  getEndUserAgentBriefs as getEndUserAgentBriefRows,
  getUsageByAgent as getUsageByAgentRows,
  getUsageSummary as getUsageSummaryRow,
  listEndUserRuns as listEndUserRunRows,
  rateRun as rateRunRow,
  recordRunOutcome as recordRunOutcomeRow,
  type AgentUsageBrief,
  type EndUserAgentBrief,
  type RunOutcomeEntry,
  type RunOutcomeRow,
  type UsageSummary,
} from "./run-outcomes";
import {
  decryptSecret,
  encryptSecret,
  generateDek,
  importVaultKey,
  unwrapDek,
  wrapDek,
} from "./crypto";
import {
  classifyRestatement,
  DECAY_GRACE_PERIOD_DAYS,
  deleteKnowledgeEntry,
  findColdestEligibleEntry,
  sanitizeFtsQuery,
  searchKnowledgeRows,
  stampRetrieved,
  STAMP_LIMIT,
} from "./knowledge-decay";
import {
  UNUSED_CALLBACK_URL,
  VendorMcpOAuthProvider,
  agentOAuthScope,
  brokenVendorIdsFromKeys,
  createLocalMcpOAuthStorage,
} from "./mcp-oauth-provider";
import { getPlatformSecret } from "./platform";
import * as agentInstances from "./agent-instances";
import { instanceKeyFor, ownerInstance } from "./agent-instance";
import * as teamAgents from "./team-agents";
import type { TeamAgentRow } from "./team-agents";
import { vendorMcpServers, dynamicVendors, findVendorMcpServer, ensureDynamicVendorsLoaded } from "./tools/mcp-servers";

const DEFAULT_SOUL =
  "You are Stranded, this team's persistent operational agent. Be direct, remember durable facts about the team's work, and never claim to have done something you didn't actually do.";

// Final verdict on tool connectivity (Aug 2026), Part 2: the row shape for
// custom_mcp_servers (this file's ensureReady, below), and the public
// contract server.ts's customServerToVendor()/connectVendorMcpServer() build
// on.
export interface CustomMcpServerRow {
  id: string;
  label: string;
  url: string;
  // 'oauth' (Aug 2026, bucket B for custom servers): a custom server whose
  // client id/secret the customer pastes alongside its name/URL, stored via
  // setOAuthAppCredential below - not a fifth credential source, the same
  // secretSource: "team" shape mcp-servers.ts's catalog would use, just
  // reached from the paste-a-URL form instead of a catalog row.
  auth_type: "none" | "token" | "oauth";
  // Header scheme for auth_type = 'token' (Aug 2026, live-caught against a
  // real vendor): most token-auth MCP servers take a plain `Bearer <token>`,
  // but Sentry's own remote MCP server (mcp.sentry.dev) reserves `Bearer`
  // for its OAuth access tokens and requires a pasted personal token to be
  // sent as `Sentry-Bearer <token>` instead (confirmed against getsentry/
  // sentry-mcp's own README) - silently rejecting/ignoring a plain Bearer
  // token rather than erroring, which is why it looked "stuck" rather than
  // clearly wrong. NULL means the default "Bearer", same as every row
  // written before this column existed.
  auth_header_prefix: string | null;
  created_at: string;
}

interface KnowledgeMeta {
  writtenBy: string;
  agentName: string;
  runId: string;
}

// KB §13's final verdict (2026-08-25): "attribution already distinguishes
// scheduler from human (fixed this session)" - row 16 of the memory
// build-out set `writtenBy` to exactly this literal on a scheduled run
// (server.ts's onChatResponse). Exported so setKnowledgeEntry's precedence
// check below and server.ts's attribution logic read the same constant
// instead of two copies of the same magic string that could drift apart.
export const SCHEDULER_ATTRIBUTION = "scheduler";

// 2026-09-09, live-caught on /memory: six entries stamped `written by
// avinash` that no human ever wrote. Row 16 above fixed half of an
// attribution bug and left the other half standing - a *scheduled* run no
// longer wrote facts under whichever human last chatted, but a **chat** turn
// still wrote them under the person who was typing. Extraction is the small
// model reading a transcript either way; the human said something, they did
// not assert a team fact. Stamping their id on the model's paraphrase is
// wrong on its own, and it is load-bearing wrong twice over:
//
//   - knowledge-decay.ts only ever evicts unattributed entries, so a
//     model-written fact wearing a human's id is exempt from rule 4 forever
//   - the precedence check below refuses to let a later run supersede a
//     human-authored subject, so nothing could correct it either
//
// which is how six paraphrases of PLATFORM_CAPABILITIES became permanent.
// One attribution for both channels rather than two: the distinction that
// matters here is "a person decided this" vs "a model inferred it", and
// which trigger the model happened to be inferring under is already on the
// row (agent_name, run_id) and in activity_log. After this, a real userId in
// written_by means a human genuinely chose the fact - today only via
// resolveMemoryConflict's overwrite and the debug seed route.
export const EXTRACTOR_ATTRIBUTION = "extractor";

// End-user auth (14 Sep 2026), live-caught: every turn from the public
// `/<team>/<agent>` chat landed on /activity as `triggered by u_dev` - the
// hardcoded dev-stub identity from before real auth existed. `currentUserId`
// is only ever set on the builder's own WebSocket handshake, so the end-user
// branch fell straight through to onChatResponse's `?? "u_dev"` fallback,
// which made a real external visitor indistinguishable from a local dev
// artifact in the one feed a builder reads to find out what happened.
//
// A constant, deliberately NOT the end user's own opaque id: the activity
// feed is the builder's, `triggered_by` is one of its filter facets
// (getActivityFacets' DISTINCT), and one row per visitor would turn that
// dropdown into a visitor list - handing a builder exactly the per-end-user
// identity surface the per-organization opaque id exists to withhold. Which
// end user ran a turn is recorded in run_outcomes (end_user_id), which is
// where a usage question belongs.
export const END_USER_ATTRIBUTION = "end_user";

// Both machine attributions above, as one predicate. A human-authored fact
// outranks an unattended write and is never a decay candidate; everything
// the model wrote itself is neither. `scheduler` is still matched because
// every row written before 2026-09-09 carries it - this is the compatibility
// seam, not a live second policy.
export function isUnattributedWrite(writtenBy: string): boolean {
  return writtenBy === SCHEDULER_ATTRIBUTION || writtenBy === EXTRACTOR_ATTRIBUTION;
}

// KB §13's memory-write-path directive, "plus a cap": a ceiling on entries
// per team. Rule-2 dedupe is still key-slug-based (§9a.5), so every distinct
// key the model or a deterministic derivation invents is a permanent row.
// Rule 4 (decay by use, knowledge-decay.ts) is what actually keeps this
// number from being one a real team eventually has to fight with: hitting it
// now evicts (deletes, plus one activity_log record - not a soft archive,
// see the "No `archived_at` column" note on ensureReady's ALTER above) the
// coldest eligible entry to make room rather than rejecting the write, so
// 200 no longer needs re-litigating against a growing team's real usage the
// way a hard wall would - "capped" below is the rare true last resort
// (every existing entry is human-authored, or nothing has aged out of its
// grace period yet), not the steady-state outcome.
const MAX_KNOWLEDGE_ENTRIES = 200;

// 2026-08-25's task 3 fed listKnowledgeSubjects()' full, unbounded key list
// into every extraction prompt, bounded only by MAX_KNOWLEDGE_ENTRIES above -
// affordable because a bare slug is cheap. 2026-08-26 (KB §9a.6, "pre-write
// contradiction context") upgraded that list to key+content so the model can
// actually see whether the fact it's about to write contradicts one already
// stored, not just recognize the subject by its key name. Full content is far
// more expensive per row than a slug, so it gets its own, much smaller cap
// instead of continuing to share MAX_KNOWLEDGE_ENTRIES.
const MAX_PREWRITE_SUBJECTS = 15;

/** What `admitTurn` decided. `consumed` is present whenever a metered run was
 *  looked at, so the caller can show the customer their balance either way. */
export type TurnAdmission =
  | { ok: true; consumed: ConsumeResult | null }
  | { ok: false; reason: "suspended" | "out_of_credit" }
  | { ok: false; reason: "out_of_runs"; consumed: ConsumeResult };

export type SetKnowledgeOutcome =
  // `evicted`, when present, is the key knowledge-decay.ts deleted to make
  // room for this write - surfaced so callers (memory.ts) can log a decay
  // event the same way they already log a conflict or a cap.
  | { outcome: "written"; evicted?: string }
  // Task 4: an unattended (scheduler-attributed) write tried to change a
  // subject a human previously wrote. Not applied - see raiseMemoryConflict
  // below for where it landed instead.
  | { outcome: "conflict"; conflictId: string }
  // The team is at MAX_KNOWLEDGE_ENTRIES, this key doesn't exist yet, and
  // rule 4 found nothing eligible to evict to make room (every existing
  // entry is either human-authored or still inside its decay grace period).
  // Not applied.
  | { outcome: "capped" };

interface ActivityEntry {
  // "system" is for housekeeping notices with no user turn behind them
  // (e.g. a vendor OAuth connection that needs reconnecting) - distinct
  // from "scheduled", which is always a real Think turn (getScheduledTasks).
  // "config" is a human-initiated edit to an agent's own
  // instructions/tools/tasks/display name (server.ts's config PATCH route) -
  // distinct from "system" because it has a real actor (identity.userId),
  // not the scheduler, and the Activity page's Type filter should be able to
  // isolate it from both chat turns and housekeeping noise.
  // "webhook" is a real Think turn like "scheduled", kept as its own kind
  // rather than folded into it: on the Activity page "what did the schedule
  // do" and "what did an external system make us do" are different questions,
  // and the second is the one you go looking for after an integration
  // misbehaves. "email" and "slack" join it for the same reason and stay
  // distinct from each other: "an agent ran because mail arrived" and "an
  // agent ran because someone typed in Slack" are answers to different
  // questions, and collapsing all three into one "external" kind would make
  // the Type filter useless exactly when a channel is misbehaving.
  kind: "chat" | "scheduled" | "system" | "config" | "webhook" | "email" | "slack";
  taskName?: string;
  agentName: string;
  runId: string;
  triggeredBy: string;
  userText: string;
  assistantText: string;
  status: "completed" | "error";
}

// §9b.5's 1 GB-per-DO ceiling plus §9c.5's daily prune being a later block
// (not this one) means don't write rows now that make that prune urgent:
// truncate the two free-text columns at insert time.
const MAX_ACTIVITY_TEXT_CHARS = 2000;

/**
 * How long an activity row survives. **Fixed at 30 days for every team since
 * 9 Sep 2026**, up from the 7 the `team_settings` default had been giving
 * everyone.
 *
 * 30 rather than 7 because of what the log is actually for: it is the only
 * customer-facing record of what an unattended agent did while nobody was
 * watching, and a webhook that misfired three weeks ago is exactly the kind
 * of thing someone goes looking for. A week was short enough that the
 * evidence was routinely gone before the question was asked.
 *
 * It is still bounded, and deliberately so - §9b.5's per-object size concern
 * has not gone away, activity is high-volume and low-value-over-time, and
 * "forever" is what the chat transcript used to be before that was fixed in
 * the same pass (chat-retention.ts).
 */
export const ACTIVITY_RETENTION_DAYS = 30;

export class TeamDO extends Agent<Env> {
  private knowledge = new AgentSearchProvider(this);
  private ready = false;
  // KB §9 rule 2 ("one refresh at a time per connection - use a lock...
  // refreshes serialize for free"): moving the refresh call itself here
  // (not just the token storage) closes the actual race - two agent DOs (or
  // two overlapping wakes of the same one) both calling in no longer means
  // two independent discover+refresh+save sequences racing the vendor's
  // rotating refresh_token. A Durable Object only serializes JS execution
  // between awaits, not across an entire multi-await async method, so this
  // in-flight map is the real lock, not an assumption that "single DO"
  // alone was enough.
  private inFlightOAuthRefresh = new Map<string, Promise<void>>();

  // `AgentSearchProvider.init()` happens to be synchronous today, but the
  // interface only promises `void`, not a timing guarantee - guard it rather
  // than lean on that implementation detail.
  private ensureReady(): void {
    if (this.ready) return;
    this.knowledge.init("knowledge");
    this.sql`
      CREATE TABLE IF NOT EXISTS team_soul (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        content TEXT NOT NULL
      )
    `;
    // Cloudflare's AgentSearchProvider owns cf_agents_search_entries - we
    // don't touch that schema. Attribution (KB SS9a.6: "free now and
    // impossible to backfill") lives alongside it in our own table instead.
    // `content` mirrors the current value (so an update has something to
    // preserve) and `superseded_value` holds what it replaced (rule 3:
    // supersede, don't delete) - see setKnowledgeEntry's upsert below.
    this.sql`
      CREATE TABLE IF NOT EXISTS knowledge_meta (
        key TEXT PRIMARY KEY,
        content TEXT NOT NULL,
        superseded_value TEXT,
        written_by TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        run_id TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `;
    // Rule 4 (decay by use, §9a.6), added by idempotent ALTER rather than
    // baked into the CREATE TABLE above - same migration idiom server.ts's
    // ensureAgentProfileReady uses for agent_profile.enabled_vendors: an
    // already-created DO's knowledge_meta from before this column existed
    // needs it added, since CREATE TABLE IF NOT EXISTS is a no-op against an
    // existing table. `last_retrieved` is stamped by knowledge-decay.ts's
    // stampRetrieved, called from searchKnowledge (below) on a narrow top-N
    // of what searchKnowledgeRows retrieves - not on every search hit, and
    // never from searchKnowledgeSilently (the deterministic pre-search
    // block): only a model or human deliberately looking something up
    // counts as "use". The underlying prerequisite the decay directive
    // named: AgentSearchProvider's own search() doesn't report which rows a
    // query matched, so retrieval stopped going through it and runs the
    // same query directly instead.
    //
    // No `archived_at` column - correction, same day, after review: the
    // first pass soft-archived an evicted entry (kept the knowledge_meta row
    // forever with a flag), reasoning it was "consistent with rule 3's
    // supersede, not delete." That reasoning didn't survive contact with
    // what actually reads the row: listRecentKnowledgeEntries/listKnowledgeEntries
    // both exclude archived rows, nothing else queries them, and no UI
    // surfaces them - so the "kept for attribution" benefit was never
    // realized by anything, while the row stuck around forever regardless.
    // That directly undercuts reason #1 MAX_KNOWLEDGE_ENTRIES exists for at
    // all (§9b.5's 1 GB DO ceiling): the cap would bound the *active* count
    // while the underlying table grew without bound anyway - worse than
    // before decay existed, when hitting the cap just stopped growth outright.
    // Eviction is a real delete now (knowledge-decay.ts's deleteKnowledgeEntry,
    // shared with purgeKnowledgeEntry below) plus one activity_log row (see
    // setKnowledgeEntry) - a bounded, already-pruned, already-visible-on-the-
    // Activity-page record beats an unbounded, invisible one.
    try {
      this.sql`ALTER TABLE knowledge_meta ADD COLUMN last_retrieved TEXT`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    // Task 4 of KB §13's memory-write-path directive: "an unattended run may
    // not silently overwrite a human-authored fact on the same subject -
    // raise a conflict on the approvals surface instead." One row per
    // blocked write. `existing_*`/`proposed_*` keep both sides of the
    // disagreement (not just the winner) so a human reviewing it can see
    // what the scheduler wanted to say, not just that it wanted to say
    // something - the same "don't discard evidence" instinct as
    // superseded_value on knowledge_meta below, applied one step earlier
    // (before a write happens at all, not after).
    this.sql`
      CREATE TABLE IF NOT EXISTS memory_conflicts (
        id                   TEXT PRIMARY KEY,
        subject_key          TEXT NOT NULL,
        existing_content     TEXT NOT NULL,
        existing_written_by  TEXT NOT NULL,
        proposed_content     TEXT NOT NULL,
        proposed_written_by  TEXT NOT NULL,
        proposed_agent_name  TEXT NOT NULL,
        proposed_run_id      TEXT NOT NULL,
        status               TEXT NOT NULL DEFAULT 'pending',
        resolved_by          TEXT,
        created_at           TEXT NOT NULL DEFAULT (datetime('now')),
        resolved_at          TEXT
      )
    `;
    // KB §8.8 / §9b.3 rule 1: credentials are per-team, never per-agent.
    // Envelope-encrypted under this team's own DEK (see vault_key below and
    // getDek()) - not the root Worker secret directly.
    this.sql`
      CREATE TABLE IF NOT EXISTS credentials (
        provider TEXT PRIMARY KEY,
        ciphertext TEXT NOT NULL,
        iv TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `;
    // This team's Data Encryption Key (DEK), wrapped (encrypted) under the
    // root Worker secret (KB §8.8). getDek() lazily creates the one row this
    // table ever holds. Per-team DEKs mean a leaked wrapped_dek + credentials
    // row only exposes this one team, not every team - the root key remains
    // a single point of total compromise, which is why open decision #9
    // isn't closed by this, just its "TODO: per-team keys" half.
    this.sql`
      CREATE TABLE IF NOT EXISTS vault_key (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        wrapped_dek TEXT NOT NULL,
        dek_iv TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `;
    // Final verdict on tool connectivity (Aug 2026), Part 2 "Custom
    // servers": the connection *registry* half of a paste-a-URL server -
    // "Team DO - the connection registry: which vendors, which tokens, which
    // state" (§8.7). Deliberately a thin pointer, same shape as
    // team_agents above: the actual token (when auth_type = 'token') lives in
    // the `credentials` table above, keyed by this row's own `id`, reusing
    // the existing per-team encrypted vault rather than a second credential
    // path. `id` is the slugified name (server.ts's slugifyVendorName) - a
    // storage key here and an MCP tool-name prefix on the agent DO.
    this.sql`
      CREATE TABLE IF NOT EXISTS custom_mcp_servers (
        id         TEXT PRIMARY KEY,
        label      TEXT NOT NULL,
        url        TEXT NOT NULL,
        auth_type  TEXT NOT NULL CHECK (auth_type IN ('none', 'token', 'oauth')),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `;
    // Migration (Aug 2026, bucket B for custom servers): CREATE TABLE IF NOT
    // EXISTS is a no-op against a table that already exists in production
    // with the old ('none','token') CHECK constraint - SQLite can't ALTER a
    // CHECK constraint in place, so widening the DDL above does nothing on
    // its own for an already-deployed DO. Detect the stale constraint by
    // reading the table's own compiled SQL back from sqlite_master (every
    // Durable Object SQLite instance exposes it, same as any SQLite
    // database) and rebuild the table if 'oauth' isn't in it yet - a
    // one-time, self-healing migration rather than a deploy-ordered script.
    const currentDdl = this.sql<{ sql: string }>`
      SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'custom_mcp_servers'
    `[0];
    if (currentDdl && !currentDdl.sql.includes("'oauth'")) {
      this.sql`ALTER TABLE custom_mcp_servers RENAME TO custom_mcp_servers_pre_oauth`;
      this.sql`
        CREATE TABLE custom_mcp_servers (
          id         TEXT PRIMARY KEY,
          label      TEXT NOT NULL,
          url        TEXT NOT NULL,
          auth_type  TEXT NOT NULL CHECK (auth_type IN ('none', 'token', 'oauth')),
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
      `;
      this.sql`
        INSERT INTO custom_mcp_servers (id, label, url, auth_type, created_at)
        SELECT id, label, url, auth_type, created_at FROM custom_mcp_servers_pre_oauth
      `;
      this.sql`DROP TABLE custom_mcp_servers_pre_oauth`;
    }
    // Migration (Aug 2026, live-caught against mcp.sentry.dev): a plain
    // nullable column, so a simple idempotent ADD COLUMN is enough - no
    // rebuild needed like the CHECK-constraint widening above. Guarded the
    // same way (read the compiled DDL back) so this only ever runs once per
    // DO instance.
    if (currentDdl && !currentDdl.sql.includes("auth_header_prefix")) {
      this.sql`ALTER TABLE custom_mcp_servers ADD COLUMN auth_header_prefix TEXT`;
    }
    // Block 8 (KB §9d.1): the customer-facing activity log Cloudflare's own
    // traces don't give us - that's our internal debugging surface, not
    // this. `kind` distinguishes a real chat turn from a scheduled-task
    // firing (StrandedAgent sets `currentRunKind` itself before submitting
    // a scheduled turn, read back in onChatResponse - no inference needed).
    // Lives on TeamDO rather than per-agent (KB §9b.2's documented spot) so
    // a team-wide feed doesn't have to fan out across every agent DO to
    // render one page - a deliberate deviation, logged in the KB, not a bug.
    this.sql`
      CREATE TABLE IF NOT EXISTS activity_log (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        task_name TEXT,
        agent_name TEXT NOT NULL,
        run_id TEXT NOT NULL,
        triggered_by TEXT NOT NULL,
        user_text TEXT NOT NULL,
        assistant_text TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `;
    // Backs both the default feed ordering and the Activity page's keyset
    // pagination cursor (activity-log.ts's listActivity), which filters and
    // sorts on this exact (created_at, id) pair every time.
    this.sql`
      CREATE INDEX IF NOT EXISTS idx_activity_log_created_at
      ON activity_log (created_at DESC, id DESC)
    `;
    // The table stays because dropping it needs a migration and it costs
    // nothing, but `retention_days` is no longer read: activity retention is
    // ACTIVITY_RETENTION_DAYS for every team (9 Sep 2026). §11a.9 had named
    // audit/activity retention as the Scale-tier ($99) lever, which is why
    // this was ever per-team - but nothing has ever written a value other
    // than the default, there is no billing to sell a longer window with,
    // and a column read by one query and written by none is just a place for
    // the real policy to disagree with itself. If retention becomes a tier
    // lever later, this row is still here to hold it.
    this.sql`
      CREATE TABLE IF NOT EXISTS team_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        retention_days INTEGER NOT NULL DEFAULT 7
      )
    `;
    // THE SANDBOX ADD-ON (18 Sep 2026). Off for every team until an
    // operator turns it on, and it is an operator switch rather than a
    // builder one on purpose.
    //
    // Code execution is the first capability whose cost is ours AND whose
    // cost is open-ended: a browser hour is bounded by how long a page
    // takes, but a container bills for every second it is awake regardless
    // of whether it is doing anything. There is no builder billing to sell
    // it through (free-pro.ts: there is no checkout, no processor, and
    // DEFAULT_PLAN is "pro" for everyone), so "gated to paid tiers" can
    // only honestly mean "granted deliberately, one team at a time", not
    // "unlocked by a tier that nobody is charged for".
    //
    // Written through the platform-admin surface on this Worker, the same
    // way the kill switch is, and never from a team route - a builder
    // granting themselves an add-on is not a gate.
    try {
      this.sql`ALTER TABLE team_settings ADD COLUMN sandbox_addon INTEGER NOT NULL DEFAULT 0`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    // THE SPEND GATE'S SIDE OF THE WALLET (21 Sep 2026). What `web` last told
    // us this builder has left to spend, in cents.
    //
    // A MIRROR, NEVER THE RECORD. The wallet is a sum over `wallet_entry` in
    // D1 and this Worker cannot read D1 (CLAUDE.md), so the balance travels
    // the same one-way road a customer's grant does: pushed by `web` after it
    // changes, never read back. Consumption is not pushed the other way - the
    // accrual is recomputed here from `billable_run`, which this DO already
    // holds, so the two halves agree without a round trip per turn.
    //
    // The column was added with DEFAULT 500 for a welcome credit the owner
    // never agreed to (removed 23 Sep 2026: Stranded gives no free credit).
    // SQLite cannot change a column default, so `credit_known` says whether
    // `web` has ever actually pushed a balance; until it has, the balance is
    // zero whatever the column says.
    try {
      this.sql`ALTER TABLE team_settings ADD COLUMN credit_cents INTEGER NOT NULL DEFAULT 0`;
    } catch {
      // Column already exists.
    }
    try {
      this.sql`ALTER TABLE team_settings ADD COLUMN credit_known INTEGER NOT NULL DEFAULT 0`;
    } catch {
      // Column already exists.
    }
    // Task 2 of the onboarding redesign: the registry of which agents exist
    // for this team - a pointer/index only (name, display name, status, two
    // display-hint columns), never the agent's actual config, which stays on
    // that agent's own Durable Object per Task 1's agent_profile/agent_tasks
    // tables. Query logic against this table lives in team-agents.ts, not
    // inline here, so it's unit-testable without a real Durable Object
    // SQLite instance (see that file's header comment) - this DDL is the one
    // piece that has to stay in this exact ensure-ready path, matching
    // team_soul/activity_log's idiom above.
    this.sql`
      CREATE TABLE IF NOT EXISTS team_agents (
        name             TEXT PRIMARY KEY,
        display_name     TEXT NOT NULL,
        is_primary       INTEGER NOT NULL DEFAULT 0,
        status           TEXT NOT NULL DEFAULT 'active',
        task_count       INTEGER NOT NULL DEFAULT 0,
        schedule_summary TEXT,
        current_stage    TEXT,
        purpose          TEXT,
        created_by       TEXT NOT NULL,
        created_at       TEXT NOT NULL,
        updated_at       TEXT NOT NULL,
        end_user_mcp     INTEGER NOT NULL DEFAULT 0
      )
    `;
    // The builder's grant: may this agent's CUSTOMERS reach it over inbound
    // MCP (16 Sep 2026)? Same idempotent-ALTER idiom as every column below.
    //
    // ON THE REGISTRY, NOT IN `agent_profile` WITH ITS SIBLING GRANT, and the
    // reader is why: the customer's MCP server has to answer "which of this
    // team's agents may I reach" on every `initialize` and `tools/list`, for
    // every agent at once. In `agent_profile` that is a fan-out across every
    // agent Durable Object on each of those calls - the exact per-request cost
    // `purpose` was denormalized here to avoid. It is also the only grant
    // whose subject is the TEAM's endpoint rather than one instance's
    // behaviour, so the team's own table is where it belongs.
    //
    // Default 0: a capability a customer can spend the builder's model key
    // through is off until a human turns it on (CLAUDE.md).
    try {
      this.sql`ALTER TABLE team_agents ADD COLUMN end_user_mcp INTEGER NOT NULL DEFAULT 0`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    // Stage visibility feature, added after team_agents already shipped -
    // same idempotent-ALTER idiom as knowledge_meta.last_retrieved above, for
    // a DO that created this table before the column existed.
    try {
      this.sql`ALTER TABLE team_agents ADD COLUMN current_stage TEXT`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    // Same idiom again, for the roster the inbound MCP server reads out to a
    // model choosing which agent to message.
    try {
      this.sql`ALTER TABLE team_agents ADD COLUMN purpose TEXT`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    // The paired INSTANCE registry to team_agents' DEFINITION registry
    // above - definition/instance split, pivot doc §8 (14 Sep 2026). See
    // agent-instance.ts's header for the full reasoning and agent-
    // instances.ts for the CRUD this table backs. `end_user_id` is NULL for
    // the builder's own "owner instance" - the only kind that exists today.
    this.sql`
      CREATE TABLE IF NOT EXISTS agent_instances (
        instance_key    TEXT PRIMARY KEY,
        definition_name TEXT NOT NULL,
        end_user_id     TEXT,
        created_at      TEXT NOT NULL
      )
    `;
    // Build order item 4 (14 Sep 2026): the durable, append-only run record
    // marketplace ranking needs and cannot be backfilled - see
    // run-outcomes.ts's header for why this is a separate table from
    // activity_log (and never pruned) rather than a repurposing of it.
    this.sql`
      CREATE TABLE IF NOT EXISTS run_outcomes (
        id            TEXT PRIMARY KEY,
        agent_name    TEXT NOT NULL,
        end_user_id   TEXT,
        kind          TEXT NOT NULL,
        status        TEXT NOT NULL,
        run_id        TEXT NOT NULL,
        duration_ms   INTEGER,
        input_tokens  INTEGER,
        output_tokens INTEGER,
        total_tokens  INTEGER,
        -- WAS THIS RUN ANY GOOD (18 Sep 2026)? 1 for yes, -1 for no, NULL
        -- for unrated, which is and will remain the overwhelming majority.
        --
        -- The column this table was missing. Everything else here says what
        -- HAPPENED - it finished, it took 4 seconds, it cost 900 tokens -
        -- and none of that says whether the answer was any use. A run can
        -- complete perfectly and be worthless, and pivot doc §13's asset is
        -- "which agents succeed, for which requests", not which agents
        -- avoid throwing. Only the person who asked knows.
        --
        -- An INTEGER rather than a 5-star scale on purpose: a crude signal
        -- people actually give beats a precise one they skip, and §13 asks
        -- for exactly this ("even crudely").
        rating        INTEGER,
        rated_at      TEXT,
        created_at    TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `;
    try {
      this.sql`ALTER TABLE run_outcomes ADD COLUMN rating INTEGER`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    try {
      this.sql`ALTER TABLE run_outcomes ADD COLUMN rated_at TEXT`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    // Backs getUsageSummary's agent_name + created_at-range filter - same
    // shape as activity_log's own index, same reason.
    this.sql`
      CREATE INDEX IF NOT EXISTS idx_run_outcomes_agent_created
      ON run_outcomes (agent_name, created_at DESC)
    `;
    // THE METER (17 Sep 2026). What each customer has left on each agent -
    // one row per grant, never one row per customer. allowance.ts's header
    // has the full reasoning, including why the counter lives here while the
    // money record stays in D1, and why storing the grants rather than a
    // running total is what makes a monthly allowance expire correctly.
    //
    // `grant_key` is the PRIMARY KEY and it is the same key D1's entitlement
    // ledger used, which is what makes pushing the same payment twice a
    // no-op. Stripe retries a delivery for three days; the idempotency has to
    // be structural, not a check somebody remembers to write.
    this.sql`
      CREATE TABLE IF NOT EXISTS end_user_allowance (
        grant_key   TEXT PRIMARY KEY,
        end_user_id TEXT NOT NULL,
        agent_name  TEXT NOT NULL,
        plan_name   TEXT,
        runs        INTEGER NOT NULL,
        used        INTEGER NOT NULL DEFAULT 0,
        expires_at  INTEGER,
        created_at  INTEGER NOT NULL
      )
    `;
    // Every read in allowance.ts filters on exactly this pair, and one of
    // them runs before every metered turn.
    this.sql`
      CREATE INDEX IF NOT EXISTS idx_end_user_allowance_lookup
      ON end_user_allowance (end_user_id, agent_name)
    `;
    // LAYER 1's METER (21 Sep 2026): what STRANDED bills this builder for, as
    // opposed to `end_user_allowance` directly above, which is what the
    // builder's own customers bought from them. billable-runs.ts's header has
    // the full reasoning, including why the D1 entitlement ledger cannot be
    // this number - short version: the builder writes it.
    //
    // The composite PRIMARY KEY is what makes the counter idempotent-shaped
    // (one row per person per month, upserted) and what makes the read one
    // indexed scan of a single month. `end_user_id` is '' for the builder's
    // own instances and never NULL - see BUILDER_SENTINEL for why that
    // distinction is load-bearing in SQLite.
    // WHAT AN AGENT DID TO ONE CUSTOMER'S ACCOUNTS (21 Sep 2026). See
    // end-user-tool-log.ts for why this exists next to `run_outcomes` rather
    // than as a column on it, and why it carries no arguments and no results.
    this.sql`
      CREATE TABLE IF NOT EXISTS end_user_tool_call (
        id          TEXT PRIMARY KEY,
        end_user_id TEXT NOT NULL,
        agent_name  TEXT NOT NULL,
        tool_name   TEXT NOT NULL,
        ok          INTEGER NOT NULL,
        at          INTEGER NOT NULL
      )
    `;
    // The only two queries there are: one customer's own history, newest
    // first, and the retention delete. Both are served by this index.
    this.sql`
      CREATE INDEX IF NOT EXISTS end_user_tool_call_person_idx
        ON end_user_tool_call (end_user_id, at DESC)
    `;
    this.sql`
      CREATE TABLE IF NOT EXISTS billable_run (
        month       TEXT NOT NULL,
        end_user_id TEXT NOT NULL,
        runs        INTEGER NOT NULL,
        first_at    INTEGER NOT NULL,
        last_at     INTEGER NOT NULL,
        PRIMARY KEY (month, end_user_id)
      )
    `;
    // Is this agent metered at all? Off for every agent that exists today,
    // and it has to be: the check in beforeTurn refuses a customer with no
    // grant, so flipping this on for an agent whose builder never declared a
    // price would silently close every public agent in the product.
    //
    // ON THE REGISTRY rather than derived from the allowance rows, because a
    // customer who has never paid has no rows at all - and "no rows" has to
    // mean "free, unmetered" for an agent with no plans and "refuse" for an
    // agent with plans. Nothing in this Durable Object can tell those apart
    // without being told, and it cannot read D1 to find out (CLAUDE.md). So
    // `web` sets it when a builder saves or clears their pricing tiers, the
    // same way every other capability grant on this table arrives.
    try {
      this.sql`ALTER TABLE team_agents ADD COLUMN metered INTEGER NOT NULL DEFAULT 0`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    // May this agent's customers arm their own schedules (17 Sep 2026)? A
    // MIRROR of `agent_profile.end_user_schedules`, which stays the one thing
    // the write path and the fire path re-read - see the column's own comment
    // in team-agents.ts. It is here for the same reason `purpose` and
    // `end_user_mcp` are: a customer's dashboard asks the question for every
    // agent of an operator at once, and answering it from the profile is a
    // fan-out across every agent Durable Object per page load.
    //
    // Defaults to 0, including for every agent that already granted it. The
    // builder's own Schedule tab reconciles the two on read (see
    // `getAgentConfig`), so an existing grant repairs itself the first time
    // anybody opens the tab rather than needing a migration that walks every
    // agent DO in the product.
    try {
      this.sql`ALTER TABLE team_agents ADD COLUMN end_user_schedules INTEGER NOT NULL DEFAULT 0`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    // May this agent's customers attach an image (18 Sep 2026)? The same
    // mirror, of `agent_profile.end_user_uploads`, for the same reason and
    // with the same self-healing read in `getAgentConfig` instead of a
    // migration that would have to wake every agent Durable Object in the
    // product to set a column nothing is permitted on the strength of.
    try {
      this.sql`ALTER TABLE team_agents ADD COLUMN end_user_uploads INTEGER NOT NULL DEFAULT 0`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    // Does this agent offer its CUSTOMERS a Slack install (22 Sep 2026)? Not
    // a mirror of one profile flag but of two facts at once - an app is
    // registered and `end_user_install` is on - because the customer-visible
    // question only has a yes when both hold. See
    // `TeamAgentRow.end_user_install`.
    //
    // Defaults to 0 and self-heals the same way its siblings do: the
    // builder's own Triggers tab reconciles it whenever they save their Slack
    // settings, rather than a migration that would have to wake every agent
    // Durable Object in the product.
    try {
      this.sql`ALTER TABLE team_agents ADD COLUMN end_user_install INTEGER NOT NULL DEFAULT 0`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    // May this agent's CUSTOMERS arm their own inbound webhook (22 Sep
    // 2026)? A mirror of `agent_profile.end_user_webhooks`, drawn on rather
    // than obeyed - see `TeamAgentRow.end_user_webhooks`. Same idempotent
    // ALTER as its siblings, and reconciled on the builder's own config save
    // rather than by a migration that would wake every agent DO.
    try {
      this.sql`ALTER TABLE team_agents ADD COLUMN end_user_webhooks INTEGER NOT NULL DEFAULT 0`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    // Build order item 4's other half: agent metadata (category,
    // description, pricing note) for the eventual listing page (stage 2).
    // Same idempotent-ALTER idiom as current_stage/purpose above, for a DO
    // that created team_agents before these columns existed. Free text, not
    // an enum - same call as `purpose`: a fixed taxonomy is a product
    // decision for when there's more than a handful of listed agents to
    // sort, not something to invent now. `pricing_note` is descriptive only
    // (mirrors user.plan_note's free-text precedent) - Stranded is not in
    // the money flow (BYOP, closed decision), so nothing here is enforced.
    try {
      this.sql`ALTER TABLE team_agents ADD COLUMN category TEXT`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    try {
      this.sql`ALTER TABLE team_agents ADD COLUMN description TEXT`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    try {
      this.sql`ALTER TABLE team_agents ADD COLUMN pricing_note TEXT`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    // The platform kill switch (pivot doc §10) - same idempotent-ALTER idiom
    // again. Two columns rather than a `status` value, and team-agents.ts's
    // TeamAgentRow.suspended_at carries the reasoning for that.
    try {
      this.sql`ALTER TABLE team_agents ADD COLUMN suspended_at TEXT`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    try {
      this.sql`ALTER TABLE team_agents ADD COLUMN suspended_reason TEXT`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
    // Tier 1 of the pivot doc's roadmap (§9): a builder's ingested knowledge
    // base, per agent DEFINITION - which is why it lives here and not on the
    // agent DO, so the builder's own instance and every end user's instance
    // read the same documents. knowledge-store.ts holds the CRUD and the full
    // reasoning, including why the source text is stored rather than only its
    // embeddings.
    //
    // NOT `team_knowledge`, and never to be merged with it. That table is
    // team memory - the four-rule curated write path with a standing "no
    // vector/semantic memory" decision on it. This is unrelated reference
    // material belonging to one agent, and the separation is a closed
    // decision in CLAUDE.md.
    this.sql`
      CREATE TABLE IF NOT EXISTS agent_knowledge_docs (
        id           TEXT PRIMARY KEY,
        agent_name   TEXT NOT NULL,
        title        TEXT NOT NULL,
        source_kind  TEXT NOT NULL,
        source_ref   TEXT,
        body         TEXT NOT NULL,
        char_count   INTEGER NOT NULL,
        chunk_count  INTEGER NOT NULL,
        created_by   TEXT NOT NULL,
        created_at   TEXT NOT NULL
      )
    `;
    this.sql`
      CREATE INDEX IF NOT EXISTS idx_agent_knowledge_docs_agent
      ON agent_knowledge_docs (agent_name, created_at DESC)
    `;
    // The ingestion rate window (see recordKnowledgeIngest). Its own table
    // rather than a row in trigger_fires, because it is counting a different
    // kind of thing - see that method for why.
    this.sql`
      CREATE TABLE IF NOT EXISTS knowledge_ingest_rate (
        id                INTEGER PRIMARY KEY CHECK (id = 1),
        window_started_at INTEGER NOT NULL,
        count             INTEGER NOT NULL
      )
    `;
    // The export window (see recordExport). A third rate table rather than a
    // kind inside trigger_fires, for the same reason the one above is separate:
    // it meters our cost, not the customer's.
    this.sql`
      CREATE TABLE IF NOT EXISTS export_rate (
        id                INTEGER PRIMARY KEY CHECK (id = 1),
        window_started_at INTEGER NOT NULL,
        count             INTEGER NOT NULL
      )
    `;
    this.ready = true;
  }

  // Agent lifecycle hook (fires once per DO wake, before requests are
  // handled) - the right place for one-time setup like a recurring
  // schedule, unlike ensureReady() above which stays deliberately
  // synchronous since it's called defensively from every method.
  //
  // KB §9c.5: "schedule a daily prune... with a 1 GB ceiling this is a
  // requirement." Cron schedules passed to this.schedule() reschedule
  // themselves automatically (confirmed against Cloudflare's docs) - this
  // sets it up once, not a hand-rolled sweep loop. Guarded by checking for an
  // existing schedule first so a DO that wakes many times a day doesn't queue
  // up duplicate cron entries.
  async onStart(): Promise<void> {
    // listSchedules(), not the deprecated getSchedules() - same non-deprecated
    // preference applied elsewhere in this file.
    const existing = await this.listSchedules({ type: "cron" });
    if (existing.some((s) => s.callback === "pruneActivityLog")) return;
    await this.schedule("0 3 * * *", "pruneActivityLog", {});
  }

  // Kept as an async method rather than inlining the constant at the two
  // call sites: /activity reads it over RPC to caption its own date filter,
  // and the caption and the DELETE below have to be the same number or the
  // page offers a range it has already deleted out of.
  async getRetentionDays(): Promise<number> {
    return ACTIVITY_RETENTION_DAYS;
  }

  // Scoped to activity_log only, not knowledge_meta: activity is high-volume
  // and low-value-over-time (§9b.5's 1 GB ceiling concern), whereas knowledge
  // is durable team memory governed by §9a.6's "supersede, don't delete" rule
  // and must never be swept by a generic prune.
  async pruneActivityLog(): Promise<void> {
    this.ensureReady();
    const retentionDays = await this.getRetentionDays();
    this.sql`
      DELETE FROM activity_log
      WHERE created_at < datetime('now', ${"-" + retentionDays + " days"})
    `;
    // Rides along with the daily prune rather than getting its own cron
    // (17 Sep 2026). A second scheduled callback would be a second thing to
    // keep alive across DO wakes for a table that grows by one row per
    // customer per month.
    //
    // ONLY LONG-EXPIRED ROWS, and never one that has not expired. Unlike
    // `activity_log`, this table is a live counter - deleting a row a
    // customer still holds runs against would hand them the runs back. See
    // allowance.ts for why ninety days, and for why the durable record of
    // what was paid is D1's and not this.
    pruneAllowanceRows(this.sql.bind(this));
  }

  // KB §9c.5: "this.destroy() is permanent. Archive to R2 first." Excludes
  // credentials/vault_key on purpose - an offboarding team's stored API keys
  // should not survive as a permanent R2 object, encrypted or not.
  //
  // THE AGENT REGISTRY AND THE KNOWLEDGE BASE WERE BOTH MISSING until 15 Sep
  // 2026. This is the snapshot taken immediately before `destroy()`, and it
  // held the team's memory and activity but not the list of what agents even
  // existed, nor a single document a builder had loaded - the two things pivot
  // doc §10 names as the things that survive offboarding. Found while building
  // the export (agent-export.ts), which is the non-destructive counterpart.
  //
  // DOCUMENT BODIES GO TO THEIR OWN OBJECTS, one per document, referenced by
  // key from the manifest. A maxed-out team is ~50 MB of body text, and
  // building that as one JSON string inside a Durable Object is the failure
  // mode that would hit exactly when a team is largest - i.e. when losing the
  // archive matters most. One object per document keeps every write bounded by
  // MAX_DOC_CHARS and needs no size reasoning at all.
  async archiveToR2(reason: string): Promise<string> {
    this.ensureReady();
    const teamId = this.name;
    const takenAt = new Date().toISOString();
    const soul = await this.getSoul();
    const knowledge = this.sql`SELECT * FROM knowledge_meta`;
    const activity = this.sql`SELECT * FROM activity_log`;
    // The agent definitions: the registry row, plus the documents' metadata.
    // Instructions and tasks live on each agent's own DO and are archived by
    // its own archiveToR2 - reaching across to fetch them from here would wake
    // every agent DO a second time, during teardown, for no gain.
    const agents = teamAgents.listAgents(this.sql.bind(this));
    const prefix = `team-archives/${teamId}/${takenAt}`;
    const documents: Array<Record<string, unknown>> = [];
    for (const agent of agents) {
      let offset = 0;
      for (;;) {
        const page = exportKnowledgeDocs(this.sql.bind(this), agent.name, 5, offset);
        for (const row of page) {
          const bodyKey = `${prefix}/knowledge/${agent.name}/${row.id}.txt`;
          await this.env.ARCHIVE.put(bodyKey, row.body);
          const { body: _body, ...meta } = row;
          documents.push({ ...meta, bodyKey });
        }
        if (page.length < 5) break;
        offset += page.length;
      }
    }
    const key = `${prefix}.json`;
    await this.env.ARCHIVE.put(
      key,
      JSON.stringify({ reason, teamId, takenAt, soul, knowledge, activity, agents, documents }),
    );
    return key;
  }

  async getSoul(): Promise<string> {
    this.ensureReady();
    const rows = this.sql<{ content: string }>`SELECT content FROM team_soul WHERE id = 1`;
    return rows[0]?.content ?? DEFAULT_SOUL;
  }

  async setSoul(content: string): Promise<void> {
    this.ensureReady();
    this.sql`
      INSERT INTO team_soul (id, content) VALUES (1, ${content})
      ON CONFLICT(id) DO UPDATE SET content = excluded.content
    `;
  }

  async getKnowledgeSummary(): Promise<string | null> {
    this.ensureReady();
    return this.knowledge.get();
  }

  // Rule 4's prerequisite (KB §9a.6): no longer a passthrough to
  // AgentSearchProvider.search() - that method returns one formatted
  // string, not per-row keys, so there's no hook to stamp last_retrieved on
  // only the rows a query actually matched. knowledge-decay.ts's
  // searchKnowledgeRows runs the identical MATCH/rank/LIMIT query directly
  // against the same tables (confirmed against
  // node_modules/agents/dist/experimental/memory/session/index.js) so it
  // gets structured rows back, formatted into the exact same
  // "[key]\ncontent" string the old passthrough returned. Shared by both
  // searchKnowledge and searchKnowledgeSilently below - retrieval is
  // identical either way, only whether it stamps differs.
  private async runKnowledgeSearch(query: string): Promise<{ key: string; content: string }[]> {
    this.ensureReady();
    // this.knowledge.get() ensures cf_agents_search_entries/_fts exist (they're
    // created lazily on first get/search/set) - same guard purgeKnowledgeEntry
    // uses before querying those tables directly.
    await this.knowledge.get();
    const sanitized = sanitizeFtsQuery(query);
    if (!sanitized) return [];
    return searchKnowledgeRows(this.sql.bind(this), sanitized);
  }

  // Used by the search_context tool (TeamSearchProvider.search, server.ts)
  // and /debug/team - a model or a human deliberately choosing to look
  // something up is the actual "use" rule 4 cares about, so this stamps.
  // Narrowly: only the top STAMP_LIMIT rows, not every row returned. Live
  // finding (§9a.6): before this split, a fact duplicated across N keys got
  // N timestamp refreshes from one real read, making the exact rows most in
  // need of rule 2's dedupe fix the *most* immortal under decay - narrowing
  // what counts as "used" fixes that without narrowing what gets retrieved
  // (SEARCH_RESULT_LIMIT, knowledge-decay.ts, is unchanged).
  async searchKnowledge(query: string): Promise<string | null> {
    const rows = await this.runKnowledgeSearch(query);
    if (rows.length === 0) return null;
    stampRetrieved(this.sql.bind(this), rows.slice(0, STAMP_LIMIT).map((r) => r.key));
    return rows.map((r) => `[${r.key}]\n${r.content}`).join("\n\n");
  }

  // Used by the deterministic pre-search block
  // (fetchDeterministicKnowledgeContext, server.ts) - code-driven,
  // keyword-extracted from the task's own prompt, and runs unattended on
  // every scheduled run, on facts the model never chose to look up. Reads
  // without stamping: if this counted as "use", the scheduler would quietly
  // keep facts alive that no human, and no model by its own choice, ever
  // actually looked at - defeating rule 4's whole point of evicting what
  // nobody has needed.
  async searchKnowledgeSilently(query: string): Promise<string | null> {
    const rows = await this.runKnowledgeSearch(query);
    if (rows.length === 0) return null;
    return rows.map((r) => `[${r.key}]\n${r.content}`).join("\n\n");
  }

  // KB §13's memory-write-path directive, tasks 1/4 and the entry cap. Task
  // 1 (UNIQUE(team_id, subject)) is already true structurally: `key` is this
  // table's PRIMARY KEY, and one TeamDO instance is already scoped to
  // exactly one team, so an upsert-by-key here already makes two writes to
  // the same subject collapse to one row - it always has. What was actually
  // missing (measured live, §13: 10 contradictory NODE-1/NODE-2 rows) was
  // never a missing constraint, it was the caller choosing a different `key`
  // string for the same real-world subject every time - that's tasks 2/3,
  // upstream of this method, in memory.ts. This method adds the two checks
  // that *do* belong here, at the single write chokepoint: task 4's
  // human-beats-scheduler precedence, and the entry cap.
  async setKnowledgeEntry(
    key: string,
    content: string,
    meta: KnowledgeMeta,
  ): Promise<SetKnowledgeOutcome> {
    this.ensureReady();
    const existing = this.sql<{ content: string; written_by: string }>`
      SELECT content, written_by FROM knowledge_meta WHERE key = ${key}
    `[0];

    // Task 4: human-authored facts supersede anything. An unattended
    // (scheduler) write may not silently overwrite a subject a human wrote -
    // raise a conflict instead. A no-op restatement (identical content)
    // isn't a real disagreement, so it's let through rather than raising
    // noise on the approvals surface for nothing.
    if (
      isUnattributedWrite(meta.writtenBy) &&
      existing &&
      !isUnattributedWrite(existing.written_by) &&
      existing.content !== content
    ) {
      const conflictId = crypto.randomUUID();
      this.sql`
        INSERT INTO memory_conflicts
          (id, subject_key, existing_content, existing_written_by,
           proposed_content, proposed_written_by, proposed_agent_name, proposed_run_id)
        VALUES
          (${conflictId}, ${key}, ${existing.content}, ${existing.written_by},
           ${content}, ${meta.writtenBy}, ${meta.agentName}, ${meta.runId})
      `;
      return { outcome: "conflict", conflictId };
    }

    // A restatement that changes nothing is not a write - see
    // classifyRestatement's own comment for what the unconditional upsert
    // below used to do to a re-extracted fact, and why resetting its decay
    // clock was the damaging part rather than the doubled row on /memory.
    const restatement = classifyRestatement(
      existing && {
        content: existing.content,
        machineWritten: isUnattributedWrite(existing.written_by),
      },
      { content, machineWritten: isUnattributedWrite(meta.writtenBy) },
    );
    if (restatement === "skip") return { outcome: "written" };
    if (restatement === "reattribute") {
      // Authorship only. Not the upsert below, which would put an identical
      // copy of the content into superseded_value - the same doubled row this
      // whole branch exists to stop - and would restart a decay clock for a
      // fact that did not change. The search index needs nothing either: the
      // content it holds is already this content.
      this.sql`
        UPDATE knowledge_meta
        SET written_by = ${meta.writtenBy}, agent_name = ${meta.agentName}, run_id = ${meta.runId}
        WHERE key = ${key}
      `;
      await this.logActivity({
        kind: "system",
        taskName: `memory_write:${key}`,
        agentName: meta.agentName,
        runId: meta.runId,
        triggeredBy: meta.writtenBy,
        userText: "",
        assistantText: `Confirmed "${key}" as team-authored: ${content}`,
        status: "completed",
      });
      return { outcome: "written" };
    }

    // The cap only blocks a genuinely new subject - superseding an existing
    // one never grows the table, so it's always allowed even at the cap.
    let evicted: string | undefined;
    if (!existing) {
      const { count } = this.sql<{ count: number }>`
        SELECT COUNT(*) as count FROM knowledge_meta
      `[0];
      if (count >= MAX_KNOWLEDGE_ENTRIES) {
        // Rule 4: evict the coldest eligible entry to make room rather than
        // rejecting the write outright - see knowledge-decay.ts's own
        // comments for the eligibility rules (scheduler-authored, past its
        // grace period) and ordering (coldest last_retrieved, falling back
        // to created_at). Only "capped" when nothing qualifies. A real
        // delete, not a soft archive (see ensureReady's ALTER comment) -
        // read the content first so the activity_log record below still has
        // something to show, since deleteKnowledgeEntry removes the row.
        const coldestKey = findColdestEligibleEntry(this.sql.bind(this), [
          SCHEDULER_ATTRIBUTION,
          EXTRACTOR_ATTRIBUTION,
        ]);
        if (!coldestKey) return { outcome: "capped" };
        const coldest = this.sql<{ content: string }>`
          SELECT content FROM knowledge_meta WHERE key = ${coldestKey}
        `[0];
        deleteKnowledgeEntry(this.sql.bind(this), coldestKey);
        await this.logActivity({
          kind: "system",
          taskName: `decay:${coldestKey}`,
          agentName: "TeamDO",
          runId: crypto.randomUUID(),
          triggeredBy: SCHEDULER_ATTRIBUTION,
          userText: "",
          assistantText:
            `Rule 4 decay: evicted "${coldestKey}" (unused past its ` +
            `${DECAY_GRACE_PERIOD_DAYS}-day grace period) to make room for "${key}". ` +
            `Last content: ${coldest?.content ?? "(unavailable)"}`,
          status: "completed",
        });
        evicted = coldestKey;
      }
    }

    await this.knowledge.set(key, content);
    // Unqualified columns in the SET clause read the pre-update row;
    // `excluded.*` reads the incoming row - so the old content moves to
    // superseded_value in the same statement, no extra read needed.
    // `last_retrieved` resets to NULL on every write (new or superseding): a
    // superseded fact's decay clock starts fresh with its new content.
    this.sql`
      INSERT INTO knowledge_meta (key, content, written_by, agent_name, run_id)
      VALUES (${key}, ${content}, ${meta.writtenBy}, ${meta.agentName}, ${meta.runId})
      ON CONFLICT(key) DO UPDATE SET
        superseded_value = knowledge_meta.content,
        content = excluded.content,
        written_by = excluded.written_by,
        agent_name = excluded.agent_name,
        run_id = excluded.run_id,
        created_at = datetime('now'),
        last_retrieved = NULL
    `;
    // Distinct from the eviction log above (that one only fires when this
    // write forced a decay eviction to make room) - this fires on every
    // successful write/supersede, the case that previously had no
    // activity_log row of its own at all.
    await this.logActivity({
      kind: "system",
      taskName: `memory_write:${key}`,
      agentName: meta.agentName,
      runId: meta.runId,
      triggeredBy: meta.writtenBy,
      userText: "",
      assistantText: existing ? `Updated "${key}": ${content}` : `Wrote "${key}": ${content}`,
      status: "completed",
    });
    return evicted ? { outcome: "written", evicted } : { outcome: "written" };
  }

  // Task 3 of KB §13's memory-write-path directive, upgraded 2026-08-26 (KB
  // §9a.6, "pre-write contradiction context"): "show existing subjects at
  // write time... the model wrote `ignore_node` because it never saw
  // `ignored_node` existed" was fixed by a keys-only list, but that never let
  // the model see whether a candidate fact actually contradicted what's
  // already stored - it could only recognize a subject by guessing from the
  // key name. Now returns content too. Ordered by created_at DESC - which
  // setKnowledgeEntry resets on every write, insert or supersede, so this is
  // effectively "most recently touched," not "first created." No relevance
  // ranking against the new turn's text: there is no query available this
  // early (extraction hasn't run yet), and ranking raw turn text against
  // stored keys would be worse than not ranking at all. Bounded by
  // MAX_PREWRITE_SUBJECTS, not MAX_KNOWLEDGE_ENTRIES - see that constant's
  // own comment for why they're no longer the same number. Further
  // token-budget shaping (per-entry truncation, the hard token ceiling,
  // dropping from the tail if still over budget) lives in
  // existingSubjectsPromptBlock (memory.ts), not here.
  async listRecentKnowledgeEntries(): Promise<{ key: string; content: string }[]> {
    this.ensureReady();
    return this.sql<{ key: string; content: string }>`
      SELECT key, content FROM knowledge_meta
      ORDER BY created_at DESC
      LIMIT ${MAX_PREWRITE_SUBJECTS}
    `;
  }

  // "the approvals surface" (KB §13 task 4) - read side. Deliberately not
  // the same table/mechanism as run_agent_approvals (server.ts): that one
  // exists to park a Workflow mid-execution waiting on a human decision:
  // a memory conflict has no execution to park - the scheduled run that
  // produced it has already finished by the time this row exists, so there
  // is nothing to block on, only a decision to make later, async, whenever
  // a human next looks at the approvals page.
  async listMemoryConflicts() {
    this.ensureReady();
    return this.sql`
      SELECT * FROM memory_conflicts WHERE status = 'pending' ORDER BY created_at DESC
    `;
  }

  // Idempotent against a double-click/race the same way
  // decideRunAgentApproval (server.ts) is: a conflict no longer 'pending' is
  // a no-op, not an error. 'overwrite' writes directly rather than
  // re-entering setKnowledgeEntry's precedence check above - a human just
  // made this decision on purpose, so re-running the same gate that
  // produced the conflict in the first place would be nonsensical, not
  // extra-safe.
  async resolveMemoryConflict(
    id: string,
    decision: "keep" | "overwrite",
    decidedBy: string,
  ): Promise<{ status: "ok" | "error" }> {
    this.ensureReady();
    const row = this.sql<{
      status: string;
      subject_key: string;
      proposed_content: string;
      proposed_agent_name: string;
      proposed_run_id: string;
    }>`SELECT * FROM memory_conflicts WHERE id = ${id}`[0];
    if (!row || row.status !== "pending") return { status: "error" };

    if (decision === "overwrite") {
      await this.knowledge.set(row.subject_key, row.proposed_content);
      this.sql`
        INSERT INTO knowledge_meta (key, content, written_by, agent_name, run_id)
        VALUES (${row.subject_key}, ${row.proposed_content}, ${decidedBy}, ${row.proposed_agent_name}, ${row.proposed_run_id})
        ON CONFLICT(key) DO UPDATE SET
          superseded_value = knowledge_meta.content,
          content = excluded.content,
          written_by = excluded.written_by,
          agent_name = excluded.agent_name,
          run_id = excluded.run_id,
          created_at = datetime('now'),
          last_retrieved = NULL
      `;
    }
    this.sql`
      UPDATE memory_conflicts
      SET status = ${decision === "overwrite" ? "resolved_overwrite" : "resolved_keep"},
          resolved_by = ${decidedBy}, resolved_at = datetime('now')
      WHERE id = ${id}
    `;
    return { status: "ok" };
  }

  // Row 14 of the memory build-out: a genuine delete, distinct from rule 3's
  // supersede-not-delete (§9a.6) - supersede is for a fact that changed;
  // this is for a fact that should never have been written at all. Needed
  // to actually clean up cases like §13's "NODE-1 is noise" ending up
  // stored under 7 different keys before row 12's write gate existed -
  // superseding doesn't help there, since each duplicate has its own key
  // and none of them "replace" another; they need to be individually
  // removed.
  //
  // `this.knowledge` (AgentSearchProvider) has no public delete - only
  // get/search/set (confirmed by reading node_modules/agents/dist/
  // experimental/memory/session/index.js's AgentSearchProvider class).
  // knowledge-decay.ts's deleteKnowledgeEntry goes straight at its own
  // tables instead, since they live in this same DO's SQLite -
  // cf_agents_search_entries and cf_agents_search_fts, both label-scoped to
  // "knowledge" - the exact schema/scoping the provider's own
  // set()/deleteFTS() already use, just without a public entry point for a
  // caller-driven delete. Shared with rule 4's eviction (setKnowledgeEntry,
  // above) rather than duplicated here - a purge and a decay eviction are
  // different *reasons* to delete a row, not different deletes.
  // `this.knowledge.get()` first guarantees those tables exist (they're
  // created lazily on first get/search/set), so a purge attempted before any
  // real knowledge write doesn't throw on a missing table.
  async purgeKnowledgeEntry(key: string): Promise<{ purged: boolean }> {
    this.ensureReady();
    await this.knowledge.get();
    const existing = this.sql`
      SELECT 1 FROM cf_agents_search_entries WHERE label = 'knowledge' AND key = ${key}
    `;
    if (existing.length === 0) return { purged: false };
    deleteKnowledgeEntry(this.sql.bind(this), key);
    return { purged: true };
  }

  // The admin dashboard's "delete all" action (memory build-out, delete UI
  // task) - same per-key delete as purgeKnowledgeEntry above, just looped
  // over every current key, so it goes through the identical two-table
  // search-index cleanup rather than a bulk DELETE that would leave
  // cf_agents_search_fts/cf_agents_search_entries out of sync with
  // knowledge_meta.
  async purgeAllKnowledgeEntries(): Promise<{ purged: number }> {
    this.ensureReady();
    await this.knowledge.get();
    const keys = this.sql<{ key: string }>`SELECT key FROM knowledge_meta`;
    for (const { key } of keys) {
      deleteKnowledgeEntry(this.sql.bind(this), key);
    }
    return { purged: keys.length };
  }

  /**
   * The team-wide cap on unattended trigger fires, counted here because this
   * is the only place that sees every agent at once - five agents each sitting
   * just under their own per-agent cap would otherwise add up to five times
   * the intended team ceiling.
   *
   * ONE COUNTER FOR EVERY TRIGGER, not one per kind. The thing being bounded
   * is a team's monthly spend against a flat price, and spend does not care
   * whether the turn was started by a webhook, an inbound email or a Slack
   * mention. Separate counters would let a team run its ceiling three times
   * over by using three channels, which is the exact arithmetic this cap
   * exists to prevent.
   *
   * `"mcp"` joined the list on 9 Sep 2026 and it should have been there from
   * the start. `run_agent` from a coding agent runs a full turn immediately
   * for an owner or admin, and it was the one spending trigger with no
   * ceiling of any kind - no edge limiter, no per-agent window, nothing. It
   * is also the likeliest of all of them to loop by accident, because the
   * caller is a machine holding a long-lived OAuth token, retrying. Adding it
   * here rather than giving it its own counter is the whole point of the
   * paragraph above.
   *
   * `kind` is recorded rather than keyed on, so the delivery log and any later
   * question ("what is actually using the budget") has an answer without
   * splitting the ceiling.
   *
   * `"chat"` joined the list on 14 Sep 2026 (end-user auth, build-order item
   * 2), for exactly the reason the paragraph above the "mcp" one gives:
   * a new trigger kind gets a share of this one shared ceiling, never its
   * own counter. Called ONLY for end-user turns, deliberately never for a
   * signed-in builder's own /chat - that risk shape is different (a trusted,
   * plan-gated team member typing to themselves) from an arbitrary Google
   * account reaching a public agent page for the first time, which is
   * structurally closer to an unauthenticated webhook than to a teammate.
   * See server.ts's end-user WS-fallback branch for the one call site.
   *
   * Returns whether this fire is allowed, and counts it either way: the point
   * is to bound spend across the team, and a refused fire still proves the
   * team is over.
   *
   * `"schedule"` joined on 21 Sep 2026, and its absence was the oldest hole
   * in this counter rather than a deliberate exemption. Every other trigger
   * was added here on the argument two paragraphs up - spend does not care
   * what started the turn - while the one trigger that fires unattended,
   * forever, without anybody present was bounded only by the per-INSTANCE
   * ceiling. Five agents each sitting under their own 200/hour is 1,000/hour
   * for the team, which is exactly the five-times-over arithmetic this
   * counter exists to prevent, and `INSTANCE_RUNS_PER_HOUR`'s own comment
   * says a single instance "has no business out-running what the whole team
   * is allowed". It was out-running it by construction.
   *
   * Counted for a BUILDER's schedules too, unlike `"chat"` just above, which
   * is end-user only. The asymmetry is not an inconsistency: a builder typing
   * into their own agent is present, bounded by their own patience, and stops
   * when they close the tab. A schedule they armed in March is none of those
   * things.
   *
   * Against the 10-minute floor this is 6 fires/hour/task, so the shared 200
   * absorbs 33 saturated schedules before it bites - which is what
   * `MAX_AGENT_TASKS` is derived from, and why raising one means revisiting
   * the other.
   */
  async recordTriggerFire(
    kind: "webhook" | "email" | "slack" | "mcp" | "schedule",
  ): Promise<boolean> {
    this.ensureReady();
    this.ensureTriggerRateTable();
    const row = this.sql<{ window_started_at: number; count: number }>`
      SELECT window_started_at, count FROM team_webhook_rate WHERE id = 1
    `[0];
    const { next, allowed } = evaluateRateWindow(
      row ? { windowStartedAt: row.window_started_at, count: row.count } : null,
      Date.now(),
      TEAM_WEBHOOK_FIRES_PER_HOUR,
    );
    this.sql`
      INSERT INTO team_webhook_rate (id, window_started_at, count, last_kind)
      VALUES (1, ${next.windowStartedAt}, ${next.count}, ${kind})
      ON CONFLICT(id) DO UPDATE SET
        window_started_at = ${next.windowStartedAt}, count = ${next.count}, last_kind = ${kind}
    `;
    return allowed;
  }

  // Once per object lifetime rather than on every fire: the ALTER threw on
  // every call after the first, on the hot path of every trigger.
  private triggerRateReady = false;
  private ensureTriggerRateTable(): void {
    if (this.triggerRateReady) return;
    this.sql`
      CREATE TABLE IF NOT EXISTS team_webhook_rate (
        id                INTEGER PRIMARY KEY CHECK (id = 1),
        window_started_at INTEGER NOT NULL,
        count             INTEGER NOT NULL
      )
    `;
    // Added after the table shipped (preview already had rows). The column is
    // only for reading back what last consumed the budget.
    try {
      this.sql`ALTER TABLE team_webhook_rate ADD COLUMN last_kind TEXT`;
    } catch {
      // Column already exists.
    }
    this.triggerRateReady = true;
  }

  /**
   * EVERY GATE A TURN PASSES, IN ONE RPC (23 Sep 2026).
   *
   * `beforeTurn` used to make four or five separate calls into this object on
   * every customer message - suspension, spend gate, team trigger budget,
   * metered?, consumeRun. Every customer of every agent on a team funnels
   * through this one Durable Object, so that was the team's ceiling. Now it is
   * one call, all local SQLite.
   *
   * WHAT CHANGED IN THE BILLING, and why:
   *
   *   - A refused turn is no longer billed. It used to be recorded first and
   *     gated second, so every new Google account that sent one message was a
   *     $2 active end user even when it was refused - three throwaway accounts
   *     were enough to use up a builder's balance and switch their agent off
   *     for every real customer. A run is recorded only once it is admitted.
   *   - Customer chat no longer draws on `recordTriggerFire`'s team budget.
   *     One customer could otherwise use the whole team's hour. What bounds a
   *     customer now is their own instance breaker
   *     (`END_USER_INSTANCE_RUNS_PER_HOUR`) and, on a metered agent, their runs.
   *
   * The spend gate is read-only here and checks the month SO FAR, so the turn
   * that takes a team over its balance is admitted and the next one is not -
   * stale in the builder's favour, the same stance the mirrored credit takes.
   */
  async admitTurn(input: {
    definitionName: string;
    endUserId: string | null;
  }): Promise<TurnAdmission> {
    this.ensureReady();
    const sql = this.sql.bind(this);
    if (teamAgents.getAgentSuspension(sql, input.definitionName)) {
      return { ok: false, reason: "suspended" };
    }
    const usage = getBillableUsage(sql, billingMonth(Date.now()));
    if (!withinCredit(usage, this.readBillingCredit())) {
      return { ok: false, reason: "out_of_credit" };
    }
    let consumed: ConsumeResult | null = null;
    if (input.endUserId !== null && teamAgents.isAgentMetered(sql, input.definitionName)) {
      consumed = consumeRunRow(sql, { endUserId: input.endUserId, agentName: input.definitionName });
      if (!consumed.allowed) return { ok: false, reason: "out_of_runs", consumed };
    }
    recordBillableRun(sql, input.endUserId);
    return { ok: true, consumed };
  }

  /** The original name, kept so the webhook path reads the way it always did. */
  async recordWebhookFire(): Promise<boolean> {
    return this.recordTriggerFire("webhook");
  }


  /**
   * Write one tool call against the customer it ran for.
   *
   * SWALLOWS ITS OWN FAILURE, because the caller is inside a turn. A logging
   * write that threw would turn a customer's reply into an error, which is a
   * far worse bug than the silence this replaces.
   */
  async recordEndUserToolCall(params: {
    endUserId: string;
    agentName: string;
    toolName: string;
    ok: boolean;
  }): Promise<void> {
    try {
      this.ensureReady();
      recordEndUserToolCall(this.sql.bind(this), params);
    } catch {
      // Deliberately silent - see above.
    }
  }

  /** One customer's own history. Scoped by the id the caller's own token
   *  carries, never by anything in a query string. */
  async listEndUserToolCalls(params: {
    endUserId: string;
    agentName?: string;
    limit?: number;
  }): Promise<ToolCallEntry[]> {
    this.ensureReady();
    return listEndUserToolCalls(this.sql.bind(this), params);
  }

  /** The mirrored balance, or the column's default for a team `web` has never
   *  pushed to. See the column's comment. */
  private readBillingCredit(): number {
    const row = this.sql<{ credit_cents: number; credit_known: number }>`
      SELECT credit_cents, credit_known FROM team_settings WHERE id = 1
    `[0];
    if (!row?.credit_known) return 0;
    // No balance pushed yet means no balance. Stranded gives no free credit
    // (owner, 23 Sep 2026).
    return row.credit_cents;
  }

  /**
   * `web` telling us what this builder has left. Owner/admin route, and in
   * practice the caller is the billing page or the top-up webhook acting as
   * `system:billing`.
   *
   * Clamped at zero on the way in rather than trusted: a negative balance is
   * a real state in D1 (a charge is never refused at the ledger), and letting
   * it through here would say "you may run until you owe LESS", which is the
   * gate inverted.
   */
  async setBillingCredit(cents: number): Promise<void> {
    this.ensureReady();
    const value = Number.isFinite(cents) ? Math.max(0, Math.floor(cents)) : 0;
    this.sql`
      INSERT INTO team_settings (id, credit_cents, credit_known) VALUES (1, ${value}, 1)
      ON CONFLICT(id) DO UPDATE SET credit_cents = ${value}, credit_known = 1
    `;
  }

  /**
   * One month's usage, for `web` to price and settle. `month` is 'YYYY-MM'
   * UTC; omitting it means the month in progress, which is what a builder
   * looking at their own billing page is asking about.
   */
  async getBillableUsage(month?: string): Promise<BillableUsage> {
    this.ensureReady();
    return getBillableUsage(this.sql.bind(this), month ?? billingMonth(Date.now()));
  }

  /**
   * A crude, per-team daily ceiling on brand-new end-user Durable Object
   * creation (end-user auth, 14 Sep 2026) - a different problem from
   * recordTriggerFire's per-message budget above. Any signed-in Google
   * account can otherwise spawn an unbounded number of Durable Objects
   * against any public agent the moment its URL exists, at zero cost to the
   * caller and real cost to the team's LLM budget the moment each one starts
   * chatting - the same abuse surface an unclaimed reserved word would be.
   *
   * Called ONLY when a (definitionName, endUserId) pair has no existing
   * `agent_instances` row - see server.ts's end-user WS-fallback branch. An
   * existing visitor reconnecting must never count against this cap, only a
   * genuinely new instance does; that check happens at the call site, not
   * here, since it needs `agent_instances`, a different table.
   *
   * `INSTANCE_CREATIONS_PER_DAY`'s value is a placeholder, not a measured
   * number - there is no production traffic yet to size it against, same
   * honest gap TEAM_WEBHOOK_FIRES_PER_HOUR's own history carries.
   */
  async recordInstanceCreation(): Promise<boolean> {
    this.ensureReady();
    // 5,000 since 23 Sep 2026 (was a placeholder 100, which would have turned
    // away the 101st new customer on a good launch day). Every new customer
    // now costs the builder money and is stopped by the spend gate, so this is
    // only an abuse ceiling on Durable Object creation.
    const INSTANCE_CREATIONS_PER_DAY = 5000;
    const DAY_MS = 24 * 60 * 60 * 1000;
    this.sql`
      CREATE TABLE IF NOT EXISTS instance_creation_rate (
        id                INTEGER PRIMARY KEY CHECK (id = 1),
        window_started_at INTEGER NOT NULL,
        count             INTEGER NOT NULL
      )
    `;
    const row = this.sql<{ window_started_at: number; count: number }>`
      SELECT window_started_at, count FROM instance_creation_rate WHERE id = 1
    `[0];
    const { next, allowed } = evaluateRateWindow(
      row ? { windowStartedAt: row.window_started_at, count: row.count } : null,
      Date.now(),
      INSTANCE_CREATIONS_PER_DAY,
      DAY_MS,
    );
    this.sql`
      INSERT INTO instance_creation_rate (id, window_started_at, count)
      VALUES (1, ${next.windowStartedAt}, ${next.count})
      ON CONFLICT(id) DO UPDATE SET
        window_started_at = ${next.windowStartedAt}, count = ${next.count}
    `;
    return allowed;
  }

  /**
   * MAY THE BUILDER CHANGE THIS AGENT'S INSTRUCTIONS OR VENDOR GRANT RIGHT
   * NOW (22 Sep 2026)? True consumes one of the window's allowance.
   *
   * WHY A LIMIT ON A BUILDER EDITING THEIR OWN AGENT AT ALL. Every one of
   * those edits lands on somebody else's running instance, against accounts
   * that somebody else connected - and each one produces a notice on their
   * dashboard (definition-changes.ts). Unbounded, that is two bad shapes at
   * once: a customer trained to ignore a security notice because it fires
   * twenty times an hour, and an operator able to flip a grant on and off
   * faster than anybody watching could read it.
   *
   * ONLY ONCE THE AGENT HAS CUSTOMERS, and that is the whole reason this is
   * not simply a counter. A builder iterating on their own prompt is the
   * normal way this product is used - the setup chat rewrites instructions
   * several times in a minute - and throttling that would be throttling the
   * thing we sell. An agent with no end-user instance has nobody to surprise,
   * so it is not limited at all.
   *
   * A SEPARATE COUNTER FROM `recordTriggerFire`, for the reason the
   * neighbouring ones give: that budget meters SPEND, and an edit costs no
   * tokens. Sharing it would mean a builder's twentieth prompt tweak ate a
   * customer's message.
   *
   * PER AGENT, not per team: a team running five agents has five independent
   * sets of customers, and one busy agent must not freeze the others.
   */
  async recordConfigChange(agentName: string): Promise<boolean> {
    this.ensureReady();
    const CONFIG_CHANGES_PER_HOUR = 10;
    const HOUR_MS = 60 * 60 * 1000;
    const customers = this.sql<{ n: number }>`
      SELECT COUNT(*) AS n FROM agent_instances
      WHERE definition_name = ${agentName} AND end_user_id IS NOT NULL
    `[0];
    if (!customers || customers.n === 0) return true;
    this.sql`
      CREATE TABLE IF NOT EXISTS config_change_rate (
        definition_name   TEXT PRIMARY KEY,
        window_started_at INTEGER NOT NULL,
        count             INTEGER NOT NULL
      )
    `;
    const row = this.sql<{ window_started_at: number; count: number }>`
      SELECT window_started_at, count FROM config_change_rate WHERE definition_name = ${agentName}
    `[0];
    const { next, allowed } = evaluateRateWindow(
      row ? { windowStartedAt: row.window_started_at, count: row.count } : null,
      Date.now(),
      CONFIG_CHANGES_PER_HOUR,
      HOUR_MS,
    );
    this.sql`
      INSERT INTO config_change_rate (definition_name, window_started_at, count)
      VALUES (${agentName}, ${next.windowStartedAt}, ${next.count})
      ON CONFLICT(definition_name) DO UPDATE SET
        window_started_at = ${next.windowStartedAt}, count = ${next.count}
    `;
    return allowed;
  }

  /**
   * Does this team hold the sandbox add-on? Read on every turn that might
   * offer code execution, so it is a single indexed row read on a Durable
   * Object the turn has already woken.
   *
   * Defaults CLOSED for a team whose row predates the column, which is the
   * same answer the column's own DEFAULT gives.
   */
  async hasSandboxAddon(): Promise<boolean> {
    this.ensureReady();
    const row = this.sql<{ sandbox_addon: number }>`
      SELECT sandbox_addon FROM team_settings WHERE id = 1
    `[0];
    return row?.sandbox_addon === 1;
  }

  /** Operator-only. See the column's comment for why this is not a builder
   *  switch. Called from the platform-admin surface on this Worker. */
  async setSandboxAddon(enabled: boolean): Promise<void> {
    this.ensureReady();
    this.sql`
      INSERT INTO team_settings (id, sandbox_addon) VALUES (1, ${enabled ? 1 : 0})
      ON CONFLICT(id) DO UPDATE SET sandbox_addon = ${enabled ? 1 : 0}
    `;
  }

  /**
   * The per-team, per-day code-execution window (18 Sep 2026).
   *
   * A THIRD counter rather than a kind inside `recordBrowserUse`, for the
   * reason that one gives for not being part of `recordTriggerFire`: these
   * bound different resources with different prices. A browser call spends
   * browser-hours; a sandbox run spends container memory-seconds and,
   * crucially, keeps spending them for a minute after the program ends.
   */
  async recordSandboxRun(): Promise<boolean> {
    this.ensureReady();
    const DAY_MS = 24 * 60 * 60 * 1000;
    this.sql`
      CREATE TABLE IF NOT EXISTS sandbox_run_rate (
        id                INTEGER PRIMARY KEY CHECK (id = 1),
        window_started_at INTEGER NOT NULL,
        count             INTEGER NOT NULL
      )
    `;
    const row = this.sql<{ window_started_at: number; count: number }>`
      SELECT window_started_at, count FROM sandbox_run_rate WHERE id = 1
    `[0];
    const { next, allowed } = evaluateRateWindow(
      row ? { windowStartedAt: row.window_started_at, count: row.count } : null,
      Date.now(),
      SANDBOX_RUNS_PER_DAY,
      DAY_MS,
    );
    this.sql`
      INSERT INTO sandbox_run_rate (id, window_started_at, count)
      VALUES (1, ${next.windowStartedAt}, ${next.count})
      ON CONFLICT(id) DO UPDATE SET
        window_started_at = ${next.windowStartedAt}, count = ${next.count}
    `;
    return allowed;
  }

  /**
   * The per-team, per-day browsing window (18 Sep 2026).
   *
   * A SEPARATE COUNTER FROM `recordTriggerFire`, and the same reason
   * `recordKnowledgeIngest` gives just below applies here twice over: that
   * one bounds the CUSTOMER's model spend, this one bounds OURS. A browser
   * hour is billed to Stranded's Cloudflare account, not to the builder's
   * model key - so a runaway browsing loop is not a support conversation
   * with a builder, it is a line on our own invoice.
   *
   * TWO WINDOWS, NOT ONE, because the two rungs are scarce in different
   * ways (see browser-access.ts). A page read spends browser-hours, which
   * are cheap and plentiful. A driven session holds one of the ten
   * concurrent browsers the whole ACCOUNT gets, which is the resource that
   * runs out first and is charged per extra browser per month.
   *
   * Counts a refused attempt too, the same as every other window here: the
   * ceiling is on attempts, so hammering it cannot reset it.
   */
  async recordBrowserUse(kind: "read" | "drive"): Promise<boolean> {
    this.ensureReady();
    const DAY_MS = 24 * 60 * 60 * 1000;
    this.sql`
      CREATE TABLE IF NOT EXISTS browser_use_rate (
        kind              TEXT PRIMARY KEY,
        window_started_at INTEGER NOT NULL,
        count             INTEGER NOT NULL
      )
    `;
    const row = this.sql<{ window_started_at: number; count: number }>`
      SELECT window_started_at, count FROM browser_use_rate WHERE kind = ${kind}
    `[0];
    const { next, allowed } = evaluateRateWindow(
      row ? { windowStartedAt: row.window_started_at, count: row.count } : null,
      Date.now(),
      browserDailyCeiling(kind),
      DAY_MS,
    );
    this.sql`
      INSERT INTO browser_use_rate (kind, window_started_at, count)
      VALUES (${kind}, ${next.windowStartedAt}, ${next.count})
      ON CONFLICT(kind) DO UPDATE SET
        window_started_at = ${next.windowStartedAt}, count = ${next.count}
    `;
    return allowed;
  }

  /**
   * The per-team ingestion window. See `KNOWLEDGE_INGESTS_PER_HOUR` for why
   * this is a separate counter from `recordTriggerFire` rather than another
   * kind inside it - short version: that one bounds the customer's model
   * spend, this one bounds ours.
   *
   * Counts a refused attempt too, same as every other window here.
   */
  async recordKnowledgeIngest(): Promise<boolean> {
    this.ensureReady();
    const row = this.sql<{ window_started_at: number; count: number }>`
      SELECT window_started_at, count FROM knowledge_ingest_rate WHERE id = 1
    `[0];
    const { next, allowed } = evaluateRateWindow(
      row ? { windowStartedAt: row.window_started_at, count: row.count } : null,
      Date.now(),
      KNOWLEDGE_INGESTS_PER_HOUR,
    );
    this.sql`
      INSERT INTO knowledge_ingest_rate (id, window_started_at, count)
      VALUES (1, ${next.windowStartedAt}, ${next.count})
      ON CONFLICT(id) DO UPDATE SET
        window_started_at = ${next.windowStartedAt}, count = ${next.count}
    `;
    return allowed;
  }

  /**
   * The per-team export window. See `EXPORTS_PER_HOUR`.
   *
   * Counts a refused attempt too, same as every other window here.
   */
  async recordExport(): Promise<boolean> {
    this.ensureReady();
    const row = this.sql<{ window_started_at: number; count: number }>`
      SELECT window_started_at, count FROM export_rate WHERE id = 1
    `[0];
    const { next, allowed } = evaluateRateWindow(
      row ? { windowStartedAt: row.window_started_at, count: row.count } : null,
      Date.now(),
      EXPORTS_PER_HOUR,
    );
    this.sql`
      INSERT INTO export_rate (id, window_started_at, count)
      VALUES (1, ${next.windowStartedAt}, ${next.count})
      ON CONFLICT(id) DO UPDATE SET
        window_started_at = ${next.windowStartedAt}, count = ${next.count}
    `;
    return allowed;
  }

  /**
   * One page of an agent's knowledge, bodies included - the export's only
   * reader of the document text (agent-export.ts explains the paging).
   *
   * Shaped into the export's own camelCase type here rather than in the route,
   * so the wire format a builder ends up holding is defined in one place and
   * cannot drift with the column names.
   */
  async exportKnowledgePage(
    agentName: string,
    limit: number,
    offset: number,
  ): Promise<ExportKnowledgeDoc[]> {
    this.ensureReady();
    return exportKnowledgeDocs(this.sql.bind(this), agentName, limit, offset).map((row) => ({
      id: row.id,
      title: row.title,
      sourceKind: row.source_kind,
      sourceRef: row.source_ref,
      charCount: row.char_count,
      chunkCount: row.chunk_count,
      createdAt: row.created_at,
      text: row.body,
    }));
  }

  // ------------------------------------------------- knowledge (Tier 1, §9)
  //
  // The RPC surface over `agent_knowledge_docs`. Vectorize and Workers AI are
  // both touched from HERE rather than from the caller, for one reason: the
  // SQLite row and the vectors must not be able to disagree about what exists.
  // Splitting them across a DO boundary would make "row written, vectors not"
  // a routine outcome of a retry.

  async listKnowledgeDocuments(agentName: string): Promise<KnowledgeDocSummary[]> {
    this.ensureReady();
    return listKnowledgeDocs(this.sql.bind(this), agentName);
  }

  async countKnowledgeDocuments(agentName: string): Promise<number> {
    this.ensureReady();
    return countKnowledgeDocs(this.sql.bind(this), agentName);
  }

  /**
   * Chunks, embeds, indexes and records one document.
   *
   * ORDER MATTERS AND IS DELIBERATE: vectors first, row second. The two ways
   * this can fail leave two different messes, and only one of them is
   * recoverable by the builder.
   *
   *   - Vectors written, row not: orphaned vectors nobody can find or delete,
   *     because deletion rebuilds ids from the row's chunk count. Invisible
   *     and permanent.
   *   - Row written, vectors not: a document listed in the UI that never
   *     matches a search. Visible, and one click to delete and retry.
   *
   * Writing the row last means a failed embed leaves nothing at all, and the
   * only orphan window is a crash in between - narrow, and the row is written
   * synchronously right after.
   */
  async addKnowledgeDocument(input: {
    agentName: string;
    title?: string;
    sourceKind: string;
    sourceRef: string | null;
    text: string;
    createdBy: string;
  }): Promise<{ ok: true; doc: KnowledgeDocSummary } | { ok: false; error: string }> {
    this.ensureReady();
    const sql = this.sql.bind(this);
    const existing = countKnowledgeDocs(sql, input.agentName);
    const validated = validateDocumentText(input.text, existing);
    if (!validated.ok) return validated;

    if (!(await this.recordKnowledgeIngest())) {
      return {
        ok: false,
        error: "This team has hit its hourly limit on knowledge uploads. It resets within the hour.",
      };
    }

    const chunks = chunkText(validated.text);
    if (chunks.length === 0) {
      return { ok: false, error: "There was no readable text in that." };
    }
    const title = (input.title?.trim() || deriveTitle(validated.text, input.sourceRef ?? "Untitled")).slice(0, 200);
    const docId = newDocumentId();
    const scope = await scopeKey(this.name, input.agentName);

    try {
      await indexDocument(this.env.AI, this.env.KNOWLEDGE, { scope, docId, title, chunks });
    } catch (error) {
      return {
        ok: false,
        error: `Indexing failed: ${error instanceof Error ? error.message : "unknown error"}`,
      };
    }

    const now = new Date().toISOString();
    insertKnowledgeDoc(sql, {
      id: docId,
      agent_name: input.agentName,
      title,
      source_kind: input.sourceKind,
      source_ref: input.sourceRef,
      body: validated.text,
      char_count: validated.text.length,
      chunk_count: chunks.length,
      created_by: input.createdBy,
      created_at: now,
    });
    return {
      ok: true,
      doc: {
        id: docId,
        agent_name: input.agentName,
        title,
        source_kind: input.sourceKind,
        source_ref: input.sourceRef,
        char_count: validated.text.length,
        chunk_count: chunks.length,
        created_by: input.createdBy,
        created_at: now,
        preview: validated.text.slice(0, PREVIEW_CHARS),
      },
    };
  }

  /**
   * Deletes a document and its vectors.
   *
   * Vectors first again, and for the mirror-image reason: dropping the row
   * first would lose the chunk count that is the only way to name the vectors,
   * leaving them in the index answering searches forever with no way to reach
   * them.
   */
  async deleteKnowledgeDocument(agentName: string, id: string): Promise<boolean> {
    this.ensureReady();
    const sql = this.sql.bind(this);
    const row = getKnowledgeDoc(sql, agentName, id);
    if (!row) return false;
    const scope = await scopeKey(this.name, agentName);
    await deleteDocumentVectors(this.env.KNOWLEDGE, scope, id, row.chunk_count);
    deleteKnowledgeDoc(sql, agentName, id);
    return true;
  }

  /**
   * Every document for one agent, gone - called when an agent is destroyed and
   * when a team offboards, so Vectorize does not accumulate the only surviving
   * copy of a deleted team's documents.
   */
  async purgeAgentKnowledge(agentName: string): Promise<{ purged: number }> {
    this.ensureReady();
    const sql = this.sql.bind(this);
    const refs = knowledgeDocRefs(sql, agentName);
    if (refs.length === 0) return { purged: 0 };
    const scope = await scopeKey(this.name, agentName);
    for (const ref of refs) {
      // Best effort per document: one Vectorize failure must not stop the
      // rest of a teardown, which is the caller's last chance to clean up.
      try {
        await deleteDocumentVectors(this.env.KNOWLEDGE, scope, ref.id, ref.chunk_count);
      } catch {
        // Swallowed deliberately - see above.
      }
      deleteKnowledgeDoc(sql, agentName, ref.id);
    }
    return { purged: refs.length };
  }

  /**
   * The read path behind the `search_knowledge` tool.
   *
   * Returns hits, not rendered text: the framing that marks this as untrusted
   * reference data belongs at the one place that hands it to a model
   * (`renderKnowledgeHits`), not smeared across every caller.
   */
  async searchAgentKnowledge(agentName: string, query: string): Promise<KnowledgeHit[]> {
    this.ensureReady();
    if (!query.trim()) return [];
    // Cheap guard against an embedding call for an agent that has never had a
    // document: this is the common case for most agents on the platform, and
    // the tool is registered unconditionally.
    if (countKnowledgeDocs(this.sql.bind(this), agentName) === 0) return [];
    const scope = await scopeKey(this.name, agentName);
    return searchKnowledge(this.env.AI, this.env.KNOWLEDGE, scope, query);
  }

  async logActivity(entry: ActivityEntry): Promise<void> {
    this.ensureReady();
    this.sql`
      INSERT INTO activity_log
        (id, kind, task_name, agent_name, run_id, triggered_by, user_text, assistant_text, status)
      VALUES
        (${crypto.randomUUID()}, ${entry.kind}, ${entry.taskName ?? null}, ${entry.agentName},
         ${entry.runId}, ${entry.triggeredBy},
         ${entry.userText.slice(0, MAX_ACTIVITY_TEXT_CHARS)},
         ${entry.assistantText.slice(0, MAX_ACTIVITY_TEXT_CHARS)}, ${entry.status})
    `;
  }

  // Filtering/pagination logic lives in activity-log.ts (unit-tested there
  // against real SQLite - see that file's header comment); this just binds
  // it to the DO's own `this.sql`. Keyset-paginated (a `cursor` continues
  // from the previous page's `nextCursor`), not OFFSET - the Activity page
  // loads more on scroll, and OFFSET pagination would double-count or skip
  // rows as new activity is inserted between page fetches.
  async listActivity(input: ActivityQueryInput = {}): Promise<ActivityPage> {
    this.ensureReady();
    return listActivityRows(this.sql.bind(this), input);
  }

  // Unfiltered distinct agent/actor values for the Activity page's filter
  // dropdowns, plus the team's current retention window so the UI can
  // explain why a date filter past that window comes back empty instead of
  // looking broken.
  async getActivityFacets(): Promise<ActivityFacets & { retentionDays: number }> {
    this.ensureReady();
    const facets = getActivityFacetsRows(this.sql.bind(this));
    const retentionDays = await this.getRetentionDays();
    return { ...facets, retentionDays };
  }

  // No LIMIT here would mean this grows without bound (§9b.5) - 500 is a
  // generous ceiling for what a single Memory page needs to show. Rule 4's
  // evictions are real deletes (setKnowledgeEntry, above), not a soft
  // archive, so there's no separate "excluded but present" state to filter
  // here - an evicted row is simply gone, same as a purged one; its record
  // lives in activity_log instead (bounded by the team's retention prune,
  // visible on the Activity page), not as a permanent knowledge_meta row.
  async listKnowledgeEntries() {
    this.ensureReady();
    return this.sql`
      SELECT key, content, superseded_value, written_by, agent_name, run_id, created_at
      FROM knowledge_meta ORDER BY created_at DESC LIMIT 500
    `;
  }

  // Task 2 of the onboarding redesign: the team-wide agent registry. Task 3
  // is expected to call getCredential-style, i.e. via a
  // `DurableObjectStub<TeamDO>` the same way server.ts already calls
  // `team.getCredential(...)`. `destroyAgent` (archive -> destroy -> remove)
  // is explicitly out of scope here (Task 4); markAgentDestroying/
  // removeAgent below are two of that sequence's five steps, not the whole
  // thing.
  async listAgents(): Promise<TeamAgentRow[]> {
    this.ensureReady();
    const rows = teamAgents.listAgents(this.sql.bind(this));
    // Lazy backfill for every definition registered before agent_instances
    // existed (every agent created before 14 Sep 2026) - see
    // backfillOwnerInstance's own comment for why this is safe to run on
    // every call rather than once. Cheap: an INSERT OR IGNORE per row
    // against a small per-team table.
    for (const row of rows) {
      agentInstances.backfillOwnerInstance(
        this.sql.bind(this),
        instanceKeyFor(ownerInstance(this.name, row.name)),
        row.name,
      );
    }
    return rows;
  }

  async registerAgent(
    name: string,
    displayName: string,
    isPrimary: boolean,
    createdBy: string,
  ): Promise<void> {
    this.ensureReady();
    teamAgents.registerAgent(this.sql.bind(this), name, displayName, isPrimary, createdBy);
    // Every definition starts with exactly one instance: the builder's own.
    // See agent-instance.ts - this is the only kind of instance anything in
    // this product creates today. Safe to run unconditionally right after
    // the insert above: if that insert didn't throw, `name` was just proven
    // fresh, so this key is guaranteed fresh too (registerInstance would
    // throw on a collision, same as team_agents' own PRIMARY KEY).
    agentInstances.registerInstance(
      this.sql.bind(this),
      instanceKeyFor(ownerInstance(this.name, name)),
      name,
      null,
    );
  }

  // End-user auth (14 Sep 2026): the read agent-profile.ts's resync fan-out
  // (server.ts's applyConfigPatch/setVendorEnabled/setLlmCredentialId/
  // setVendorToolDenylist) and agent-destroy.ts's teardown both need - "which
  // instances exist for this definition, and who owns each" is exactly what
  // agent_instances was built to answer (see agent-instances.ts's own header
  // - "stage 2/3 ... have real data to read instead of nothing"), so this is
  // that read, not a new index.
  async listInstancesForDefinition(definitionName: string): Promise<agentInstances.AgentInstanceRow[]> {
    this.ensureReady();
    return agentInstances.listInstances(this.sql.bind(this), definitionName);
  }

  // The targeted single-row check the WS-fallback's instance-creation-cap
  // decision needs, once per end-user connection - see agent-instances.ts's
  // hasInstance for why this stays separate from listInstancesForDefinition.
  async hasInstance(instanceKey: string): Promise<boolean> {
    this.ensureReady();
    return agentInstances.hasInstance(this.sql.bind(this), instanceKey);
  }

  // Registers a brand-new end-user instance row - the counterpart to
  // registerAgent's owner-instance registration above, but standalone since
  // an end-user instance is minted on a completely different call path (the
  // WS-fallback branch, on a genuinely new visitor) with no `team_agents`
  // write alongside it. Without this, agent_instances would never learn a
  // real end-user instance exists at all - Phase 4's resync fan-out and
  // Phase 5's teardown both enumerate this table to find instances to act
  // on, so a definition with an unregistered instance would silently never
  // resync or destroy it.
  async registerEndUserInstance(
    instanceKey: string,
    definitionName: string,
    endUserId: string,
  ): Promise<void> {
    this.ensureReady();
    agentInstances.registerInstance(this.sql.bind(this), instanceKey, definitionName, endUserId);
  }

  // Written once per turn from the agent DO's own onChatResponse, right
  // alongside logActivity - see run-outcomes.ts's header for why this is a
  // separate, unpruned table rather than another activity_log column.
  async recordRunOutcome(entry: RunOutcomeEntry): Promise<void> {
    this.ensureReady();
    recordRunOutcomeRow(this.sql.bind(this), entry);
  }

  // The usage read endpoint's + analytics panel's shared query. `endUserId`
  // narrows to one end user's own usage (the pivot doc's BYOP obligation);
  // omitted, it's the whole agent's last-N-days summary the panel shows.
  async getAgentUsage(
    agentName: string,
    input: { sinceDays?: number | null; endUserId?: string | null } = {},
  ): Promise<UsageSummary> {
    this.ensureReady();
    return getUsageSummaryRow(this.sql.bind(this), { ...input, agentName });
  }

  /**
   * Runs and distinct end users for every agent, one read.
   *
   * What the agents list puts under each agent so the page can answer "is
   * anyone actually using this" - the question the old fleet-shaped list had
   * no room for, because it only ever described what the team had built.
   */
  async getUsageByAgent(sinceDays?: number): Promise<Record<string, AgentUsageBrief>> {
    this.ensureReady();
    return getUsageByAgentRows(this.sql.bind(this), { sinceDays });
  }

  /**
   * The same shape from the other side of the marketplace: what ONE customer
   * has run, per agent, across this whole team (end-user dashboard,
   * 15 Sep 2026).
   *
   * `endUserId` is mandatory and is the tenant boundary - see
   * run-outcomes.ts's `getEndUserAgentBriefs` for why there is deliberately
   * no unscoped variant of this call.
   */
  async getEndUserAgentBriefs(endUserId: string): Promise<EndUserAgentBrief[]> {
    this.ensureReady();
    return getEndUserAgentBriefRows(this.sql.bind(this), { endUserId });
  }

  /**
   * One customer rating one of their OWN runs (18 Sep 2026).
   *
   * `endUserId` is not a filter for tidiness, it is the tenant boundary -
   * see run-outcomes.ts's `rateRun` for why the update is scoped by it in
   * the WHERE clause rather than checked before the write.
   */
  async rateRun(endUserId: string, runId: string, rating: 1 | -1 | null): Promise<boolean> {
    this.ensureReady();
    return rateRunRow(this.sql.bind(this), { endUserId, runId, rating });
  }

  /** One customer's own recent runs, newest first. Content-free by
   *  construction - `run_outcomes` holds no turn text at all. */
  async listEndUserRuns(
    endUserId: string,
    input: { agentName?: string | null; limit?: number | null } = {},
  ): Promise<RunOutcomeRow[]> {
    this.ensureReady();
    return listEndUserRunRows(this.sql.bind(this), { ...input, endUserId });
  }

  async updateAgentSummary(
    name: string,
    summary: { taskCount: number; scheduleSummary: string | null; purpose?: string | null },
  ): Promise<void> {
    this.ensureReady();
    teamAgents.updateAgentSummary(this.sql.bind(this), name, summary);
  }

  async updateAgentStage(name: string, stage: string | null): Promise<void> {
    this.ensureReady();
    teamAgents.updateAgentStage(this.sql.bind(this), name, stage);
  }

  async markAgentDestroying(name: string): Promise<void> {
    this.ensureReady();
    teamAgents.markAgentDestroying(this.sql.bind(this), name);
    // Instance rows are NOT marked destroying here - they're removed
    // outright in removeAgent below, once the DO is actually confirmed
    // gone. Same "row disappears only after destroy() is confirmed" contract
    // team_agents itself holds (agent-destroy.ts's module comment).
  }

  async removeAgent(name: string): Promise<void> {
    this.ensureReady();
    // KNOWN GAP: today this always removes exactly one row (the owner
    // instance), since nothing mints a second instance yet. Once end-user
    // instances exist, this only cleans the registry - it does not destroy
    // the Durable Objects behind them. agent-destroy.ts's teardown will need
    // to enumerate agent_instances and destroy each one first, the same way
    // it already enumerates team_agents (destroyAllTeamAgents) instead of a
    // fixed name list.
    agentInstances.removeInstancesForDefinition(this.sql.bind(this), name);
    // Knowledge ingestion (Tier 1, pivot doc §9): the vectors go with the
    // agent. Vectorize is the one store in this product that a DO teardown
    // does NOT clean up on its own - deleting a Durable Object takes its
    // SQLite with it, but the index is account-level, so a deleted agent
    // whose vectors survive is both a leak and a store nothing can ever
    // reach again (the ids are rebuilt from a row that no longer exists).
    //
    // Deliberately before the registry row is removed. purgeAgentKnowledge
    // reads `agent_knowledge_docs`, which is keyed by agent_name and not by
    // anything removeAgent touches - but doing the destructive read first
    // means a failure here leaves the agent visible rather than half-gone.
    await this.purgeAgentKnowledge(name);
    await this.purgeAgentOAuthGrants(name);
    // THE METER (17 Sep 2026): a deleted agent's allowance rows go with it.
    //
    // Not because they leak - they are a handful of small rows in this team's
    // own SQLite - but because they are the only thing left that could
    // silently apply if a builder later recreated an agent under the same
    // name. That new agent is a different product; somebody's leftover runs
    // from the old one are not runs they bought for it.
    //
    // The RECORD survives, in D1's entitlement ledger, which is where a
    // refund conversation is held and which this deliberately does not
    // touch.
    dropAllowancesForAgent(this.sql.bind(this), name);
    teamAgents.removeAgent(this.sql.bind(this), name);
  }

  /**
   * Every OAuth grant shelved under this agent - the builder's own and each
   * end user's - deleted when the definition goes.
   *
   * THIS WAS A LEAK BEFORE END USERS EXISTED and is simply a bigger one now.
   * Destroying an agent's Durable Object takes its SQLite with it, but a
   * vendor grant has never lived there: it lives in THIS DO's KV namespace,
   * under `/a/<scopeName>/...` (mcp-oauth-provider.ts), precisely so it
   * survives the agent hibernating. Nothing removed it, so deleting an agent
   * left this team's vault holding live refresh tokens for an agent that no
   * longer exists, with no UI anywhere that could ever show or revoke them.
   * The same reasoning `purgeAgentKnowledge` already applies to Vectorize:
   * the stores a DO teardown does not reach have to be swept by hand.
   *
   * One prefixed delete covers both shelves because the end-user scope is a
   * SUFFIX of the builder's (`<name>` vs `<name>/u/<endUserId>`) - which is
   * the second reason instanceScopeName nests rather than using a separate
   * key space. Deliberately before the registry row is removed, same as
   * purgeAgentKnowledge: a failure here leaves the agent visible rather than
   * half-gone.
   *
   * This deletes the stored TOKEN, not the grant at the vendor. A customer
   * revoking Stranded's access in their own Google account is a thing only
   * they can do, and the Privacy page says so rather than this pretending
   * otherwise.
   */
  async purgeAgentOAuthGrants(name: string): Promise<{ purged: number }> {
    this.ensureReady();
    const prefix = `${agentOAuthScope(name)}/`;
    const keys = [...(await this.ctx.storage.list({ prefix })).keys()];
    if (keys.length === 0) return { purged: 0 };
    // Chunked: storage.delete takes an array, but a team with many end users
    // on one agent could otherwise hand it thousands of keys in one call.
    for (let i = 0; i < keys.length; i += 128) {
      await this.ctx.storage.delete(keys.slice(i, i + 128));
    }
    return { purged: keys.length };
  }

  async setAgentDisplayName(name: string, displayName: string): Promise<void> {
    this.ensureReady();
    teamAgents.setAgentDisplayName(this.sql.bind(this), name, displayName);
  }

  // Build order item 4's listing metadata (category, description, pricing
  // note) - a whole-object write like the config PATCH's `profile`, not a
  // per-field setter: the edit form shows all three together and saves them
  // together, so there's no partial-update case to support.
  async setAgentMetadata(
    name: string,
    metadata: { category: string | null; description: string | null; pricingNote: string | null },
  ): Promise<void> {
    this.ensureReady();
    teamAgents.setAgentMetadata(this.sql.bind(this), name, metadata);
  }

  /**
   * The inbound-MCP grant (16 Sep 2026): may this agent's CUSTOMERS reach it
   * from their editor? Written only from the builder's own config PATCH, and
   * deliberately its own RPC rather than a field on `setAgentMetadata` - that
   * one is a whole-object write of three free-text fields the edit form shows
   * together, and a permission does not belong in a write that replays a
   * form's whole state.
   */
  async setAgentEndUserMcp(name: string, enabled: boolean): Promise<void> {
    this.ensureReady();
    teamAgents.setAgentEndUserMcp(this.sql.bind(this), name, enabled);
  }

  /**
   * THE METER's write side (17 Sep 2026): a payment landed, so these runs are
   * now available to this customer on this agent.
   *
   * Pushed from `web`'s webhook handler over the service binding, because
   * that is the only side that can verify a processor signature and the only
   * side that holds the money record. Idempotent on `grantKey` - the same key
   * D1's entitlement ledger used - so a redelivered webhook grants nothing
   * twice. Returns whether this was new, which is what the caller logs.
   */
  async grantAllowance(grant: AllowanceGrant): Promise<{ granted: boolean }> {
    this.ensureReady();
    return { granted: recordGrantRow(this.sql.bind(this), grant) };
  }

  /**
   * Take one run, atomically, and say whether there was one to take.
   *
   * Called once per turn from the agent DO's `beforeTurn`, and ONLY for a
   * metered agent's end-user instance - the builder's own chat with their own
   * agent is not a sale and is never counted. A single call rather than a
   * read followed by a write, for the reason `consumeRun` itself documents:
   * the gap between them is worth one free run per browser tab.
   */
  async consumeRun(input: {
    endUserId: string;
    agentName: string;
  }): Promise<ConsumeResult> {
    this.ensureReady();
    return consumeRunRow(this.sql.bind(this), input);
  }

   /**
   * Put a run back after a turn that was not billable - it errored, or the
   * agent only talked (`runWasBillable`). Scoped to the grant it came from,
   * so this can never invent runs against a grant that was not spent.
   *
   * RETURNS WHAT IS LEFT AFTERWARDS when told who to read it for, because the
   * customer has already been shown the decremented number: `beforeTurn`
   * broadcasts the balance on the way in, which is the only moment it is
   * useful. Without this the screen says one fewer run than the customer
   * actually holds until they send another message - and on the last run of a
   * plan it says nothing is left when something is.
   */
  async refundRun(
    grantKey: string,
    who?: { endUserId: string; agentName: string },
  ): Promise<AllowanceSummary | null> {
    this.ensureReady();
    refundRunRow(this.sql.bind(this), grantKey);
    return who ? summariseAllowanceRows(this.sql.bind(this), who) : null;
  }

  /**
   * What one customer has left on one agent, for their own dashboard. Also
   * the read behind the "you are out of runs" refusal's wording, which needs
   * `everGranted` to tell "your month ran out" from "you have not started".
   */
  async readAllowance(input: {
    endUserId: string;
    agentName: string;
  }): Promise<AllowanceSummary> {
    this.ensureReady();
    return summariseAllowanceRows(this.sql.bind(this), input);
  }

  /**
   * Everyone holding runs on one agent, for the BUILDER's customer list
   * (17 Sep 2026). Owner/admin only on the way in - see the route in
   * server.ts - and opaque on the way out: ids and counts, never a name and
   * never anything about what a customer did with the runs.
   */
  async listAgentAllowances(agentName: string): Promise<AllowanceHolder[]> {
    this.ensureReady();
    return listAllowanceHolderRows(this.sql.bind(this), agentName);
  }

  /**
   * Is this agent metered? Its own RPC rather than a field on an existing
   * read, for the same reason `setAgentEndUserMcp` is: `beforeTurn` asks this
   * on every end-user turn and wants one boolean, not an agent's whole
   * registry row.
   */
  async isAgentMetered(name: string): Promise<boolean> {
    this.ensureReady();
    return teamAgents.isAgentMetered(this.sql.bind(this), name);
  }

  /**
   * The builder declared a price, or removed the last tier. Written only from
   * their own Pricing tab in `web` - a capability grant like `end_user_mcp`
   * and `end_user_schedules`, so no agent-authored config patch can reach it
   * (CLAUDE.md: an agent must never edit the terms its own runs are paid
   * for).
   */
  async setAgentMetered(name: string, metered: boolean): Promise<void> {
    this.ensureReady();
    teamAgents.setAgentMetered(this.sql.bind(this), name, metered);
  }

  /**
   * Mirror the builder's customer-schedules grant onto the registry.
   *
   * NOT A SECOND SOURCE OF TRUTH. `agent_profile.end_user_schedules` on the
   * agent's own DO remains the only thing any write or any firing schedule is
   * checked against; this copy exists so a customer's dashboard can ask
   * "which of this operator's agents offer schedules" in one read instead of
   * one per agent. See TeamAgentRow.end_user_schedules.
   */
  async setAgentEndUserSchedules(name: string, enabled: boolean): Promise<void> {
    this.ensureReady();
    teamAgents.setAgentEndUserSchedules(this.sql.bind(this), name, enabled);
  }

  /**
   * Mirror "this agent offers its customers a Slack install" onto the
   * registry. Written when the builder saves their Slack app settings, which
   * is the one place both halves of the answer are known at once.
   *
   * Never read as a permission - see `TeamAgentRow.end_user_install`.
   */
  async setAgentEndUserInstall(name: string, enabled: boolean): Promise<void> {
    this.ensureReady();
    teamAgents.setAgentEndUserInstall(this.sql.bind(this), name, enabled);
  }

  /**
   * Mirror the builder's customer-webhook grant onto the registry. Written in
   * the same request that writes the profile, so the two can only disagree if
   * half that request failed.
   *
   * Never read as a permission - see `TeamAgentRow.end_user_webhooks`.
   */
  async setAgentEndUserWebhooks(name: string, enabled: boolean): Promise<void> {
    this.ensureReady();
    teamAgents.setAgentEndUserWebhooks(this.sql.bind(this), name, enabled);
  }

  /**
   * Mirror the builder's customer-uploads grant onto the registry.
   *
   * NOT A SECOND SOURCE OF TRUTH, exactly as above:
   * `agent_profile.end_user_uploads` is what `beforeTurn` re-reads on every
   * turn to decide whether an attached image reaches the model. This copy
   * exists so a customer's chat can decide whether to draw a paperclip
   * without waking the agent's Durable Object to ask.
   */
  async setAgentEndUserUploads(name: string, enabled: boolean): Promise<void> {
    this.ensureReady();
    teamAgents.setAgentEndUserUploads(this.sql.bind(this), name, enabled);
  }

  /**
   * The platform kill switch's write side (pivot doc §10) - operator-only,
   * reached from the agent Worker's /admin/agents routes behind
   * PLATFORM_ADMIN_SECRET, never from any team-authenticated path. Passing
   * null lifts the suspension.
   *
   * Nothing here checks that the agent exists: an operator suspending a name
   * that was just deleted has already got what they wanted, and refusing
   * would be a worse answer during the one situation this exists for.
   */
  async setAgentSuspension(
    name: string,
    suspension: { at: string; reason: string } | null,
  ): Promise<void> {
    this.ensureReady();
    teamAgents.setAgentSuspension(this.sql.bind(this), name, suspension);
  }

  /**
   * The read side, called once per turn from the agent DO's beforeTurn and
   * once per connection from the public availability probe. Kept as its own
   * narrow RPC rather than having callers filter listAgents(): this is on the
   * per-turn path, and listAgents() runs an instance-registry backfill loop
   * over every row as a side effect.
   */
  async getAgentSuspension(name: string): Promise<{ at: string; reason: string } | null> {
    this.ensureReady();
    return teamAgents.getAgentSuspension(this.sql.bind(this), name);
  }

  /**
   * Whether this definition is the team's primary agent.
   *
   * Exists because a builder now names their primary agent themselves (15 Sep
   * 2026), so the analytics property that answers "is this team using more
   * than the one agent onboarding gave them" can no longer be
   * `name === "agent_default"` - on every team created after that change, that
   * comparison is false for the primary agent too, which would report the
   * whole cohort as multi-agent from their first turn.
   *
   * Its own narrow RPC for the same reason `getAgentSuspension` is: the caller
   * is on the turn path, and `listAgents()` runs an instance-registry backfill
   * over every row as a side effect. The agent DO memoises the answer for the
   * life of a wake, so this is one read per wake, not one per turn.
   */
  async isPrimaryAgent(name: string): Promise<boolean> {
    this.ensureReady();
    const rows = this.sql<{ is_primary: number }>`
      SELECT is_primary FROM team_agents WHERE name = ${name}
    `;
    return rows[0]?.is_primary === 1;
  }

  // Lazily creates and returns this team's DEK. DOs are single-threaded only
  // *between* awaits, and this function awaits (the crypto calls) - so two
  // credential writes landing close together can both see no row and both
  // generate a DEK. INSERT ... ON CONFLICT DO NOTHING plus reading the row
  // back means whichever write actually landed is the one everyone uses,
  // instead of one silently orphaning a DEK nothing points to any more.
  private async getDek(): Promise<CryptoKey> {
    this.ensureReady();
    // Open decision #9 (KB §8.8): the root key now lives in Cloudflare
    // Secrets Store, not a plain Worker secret. The binding isn't a string -
    // reading it is an async call (confirmed against Cloudflare's docs, not
    // guessed).
    const rootKey = await importVaultKey(await this.env.CREDENTIAL_KEY.get());
    const existing = this.sql<{ wrapped_dek: string; dek_iv: string }>`
      SELECT wrapped_dek, dek_iv FROM vault_key WHERE id = 1
    `;
    if (!existing[0]) {
      const dek = await generateDek();
      const { wrapped, iv } = await wrapDek(rootKey, dek);
      this.sql`
        INSERT INTO vault_key (id, wrapped_dek, dek_iv) VALUES (1, ${wrapped}, ${iv})
        ON CONFLICT(id) DO NOTHING
      `;
    }
    const row = this.sql<{ wrapped_dek: string; dek_iv: string }>`
      SELECT wrapped_dek, dek_iv FROM vault_key WHERE id = 1
    `[0];
    return unwrapDek(rootKey, row.wrapped_dek, row.dek_iv);
  }

  // Server-side only - called from a tool's `execute`, never surfaced to the
  // model (KB §8.8: "the agent never sees the credential").
  async setCredential(provider: string, plaintext: string): Promise<void> {
    this.ensureReady();
    const key = await this.getDek();
    const { ciphertext, iv } = await encryptSecret(key, plaintext);
    this.sql`
      INSERT INTO credentials (provider, ciphertext, iv) VALUES (${provider}, ${ciphertext}, ${iv})
      ON CONFLICT(provider) DO UPDATE SET
        ciphertext = excluded.ciphertext,
        iv = excluded.iv,
        created_at = datetime('now')
    `;
  }

  // Task 9 of the onboarding redesign: the Connections screen's disconnect
  // action for a bucket-A credential (server.ts's DELETE
  // /api/team/credential/:provider). Deliberately just the row delete, not a
  // "revoke at the vendor" call - we only ever hold what the user pasted,
  // there is no token to revoke on our side the way an OAuth grant would
  // have.
  async deleteCredential(provider: string): Promise<void> {
    this.ensureReady();
    this.sql`DELETE FROM credentials WHERE provider = ${provider}`;
  }

  // Bucket B (KB §8.2, mcp-servers.ts's `secretSource: "team"`): a customer's
  // own OAuth App client id + secret, for a vendor we haven't registered our
  // own app for. Reuses the existing `credentials` table/vault - same
  // envelope encryption, same getDek() - just a JSON-encoded pair under a
  // `oauth-app:` prefixed key so it can't collide with a bucket-A/token
  // credential stored under the bare vendor id.
  async setOAuthAppCredential(
    vendorId: string,
    clientId: string,
    clientSecret: string,
    scopes?: string[],
  ): Promise<void> {
    await this.setCredential(
      `oauth-app:${vendorId}`,
      JSON.stringify({ clientId, clientSecret, ...(scopes?.length ? { scopes } : {}) }),
    );
  }

  async getOAuthAppCredential(
    vendorId: string,
  ): Promise<{ clientId: string; clientSecret: string; scopes?: string[] } | null> {
    const raw = await this.getCredential(`oauth-app:${vendorId}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as { clientId: string; clientSecret: string; scopes?: string[] };
    } catch {
      return null;
    }
  }

  async deleteOAuthAppCredential(vendorId: string): Promise<void> {
    await this.deleteCredential(`oauth-app:${vendorId}`);
  }

  // Final verdict on tool connectivity (Aug 2026), Part 2 "Custom servers":
  // CRUD for the paste-a-URL connection registry (custom_mcp_servers,
  // above). The actual token, when this server's auth_type is 'token', lives
  // in `credentials` (setCredential/getCredential above), keyed by the same
  // `id` - deliberately two separate calls at the write site (server.ts's
  // /api/team/mcp/custom route), not folded into one method here, so the
  // token path stays exactly the existing vault with no special case.
  async addCustomMcpServer(
    id: string,
    label: string,
    url: string,
    authType: "none" | "token" | "oauth",
    authHeaderPrefix?: string | null,
  ): Promise<void> {
    this.ensureReady();
    this.sql`
      INSERT INTO custom_mcp_servers (id, label, url, auth_type, auth_header_prefix)
      VALUES (${id}, ${label}, ${url}, ${authType}, ${authHeaderPrefix ?? null})
    `;
  }

  async removeCustomMcpServer(id: string): Promise<void> {
    this.ensureReady();
    this.sql`DELETE FROM custom_mcp_servers WHERE id = ${id}`;
  }

  async getCustomMcpServer(id: string): Promise<CustomMcpServerRow | null> {
    this.ensureReady();
    const rows = this.sql<CustomMcpServerRow>`
      SELECT * FROM custom_mcp_servers WHERE id = ${id}
    `;
    return rows[0] ?? null;
  }

  async listCustomMcpServers(): Promise<CustomMcpServerRow[]> {
    this.ensureReady();
    return this.sql<CustomMcpServerRow>`SELECT * FROM custom_mcp_servers ORDER BY created_at ASC`;
  }

  async getCredential(provider: string): Promise<string | null> {
    this.ensureReady();
    const rows = this.sql<{ ciphertext: string; iv: string }>`
      SELECT ciphertext, iv FROM credentials WHERE provider = ${provider}
    `;
    const row = rows[0];
    if (!row) return null;
    try {
      const key = await this.getDek();
      return await decryptSecret(key, row.ciphertext, row.iv);
    } catch {
      // A row encrypted under a since-replaced key (e.g. the pre-envelope
      // global secret) fails to decrypt. getCredential runs on every chat
      // turn (beforeTurn) - treat that the same as "no credential set" so a
      // stale row degrades into the existing "add a key" prompt instead of
      // crashing every turn for the team.
      return null;
    }
  }

  // Per-agent model selection: lists every stored LLM credential (the
  // always-present default "llm" slot plus any named "llm:<slug>" ones a
  // team added from the Connections page), decrypted only far enough to
  // read back non-secret metadata - never the apiKey, same
  // decrypt-then-pick-safe-fields idiom GET /api/team/connections already
  // uses for bucket-A credentials' `nonSecretFields`. Feeds both the
  // Connections page's config list and every agent-edit page's model
  // picker. A row that fails to decrypt or parse is skipped, same
  // "degrade, don't crash the caller" reasoning as getCredential's own
  // catch above - a listing endpoint has even less business surfacing a
  // decrypt failure than a chat turn does.
  async listLlmCredentials(): Promise<
    Array<{
      id: string;
      name: string;
      provider: string;
      model: string;
      baseURL?: string;
      effort?: string;
    }>
  > {
    this.ensureReady();
    const rows = this.sql<{ provider: string }>`
      SELECT provider FROM credentials WHERE provider = 'llm' OR provider LIKE 'llm:%'
      ORDER BY created_at ASC
    `;
    const out: Array<{
      id: string;
      name: string;
      provider: string;
      model: string;
      baseURL?: string;
      effort?: string;
    }> = [];
    for (const row of rows) {
      const raw = await this.getCredential(row.provider);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as {
          name?: string;
          provider: string;
          model: string;
          baseURL?: string;
          effort?: string;
        };
        out.push({
          id: row.provider,
          // Pre-this-feature rows (every team's original single "llm" key)
          // never had a `name` field - label it "Default" rather than
          // leaving it blank.
          name: parsed.name || (row.provider === "llm" ? "Default" : row.provider),
          provider: parsed.provider,
          model: parsed.model,
          baseURL: parsed.baseURL,
          // Absent on every row written before reasoning effort shipped, and
          // absent is the same as "provider default" - see llm-effort.ts.
          effort: parsed.effort,
        });
      } catch {
        continue;
      }
    }
    return out;
  }

  // KB §14 item 7(b): vendor MCP OAuth tokens (mcp-oauth-provider.ts) live in
  // *this* DO, not an agent's own `ctx.storage` - TeamMcpOAuthStorage proxies
  // DurableObjectOAuthClientProvider's storage calls here (§9b.3 rule 1:
  // credentials are per-team, never copied into an agent).
  //
  // They are keyed per agent as of Sep 2026 and it used to say otherwise here:
  // "every agent on a team shares one OAuth grant per vendor". That was true,
  // deliberate, and wrong for the product - one person connecting GitHub
  // connected it for every agent on the team, and a second agent could not use
  // a second GitHub account at all. TeamMcpOAuthStorage now prefixes every key
  // with `/a/<agentName>`, so the vault has a shelf per agent. §9b.3 is intact:
  // the bytes never leave this DO.
  //
  // These four stay unscoped on purpose. They are the raw storage surface the
  // proxy sits on top of, and the proxy is what applies the prefix - scoping
  // here as well would apply it twice. Plain pass-throughs to this DO's own KV
  // storage: separate namespace from the `this.sql` tables above, and the key
  // structure below the prefix is owned entirely by
  // DurableObjectOAuthClientProvider, not by us.
  async mcpOAuthGet(key: string): Promise<unknown> {
    return this.ctx.storage.get(key);
  }

  async mcpOAuthPut(key: string, value: unknown): Promise<void> {
    await this.ctx.storage.put(key, value);
  }

  async mcpOAuthDelete(keys: string | string[]): Promise<void> {
    if (Array.isArray(keys)) await this.ctx.storage.delete(keys);
    else await this.ctx.storage.delete(keys);
  }

  async mcpOAuthList(prefix: string): Promise<Map<string, unknown>> {
    return this.ctx.storage.list({ prefix });
  }

  // KB §9 ("the 3am problem") / build-order item 9. Called from every
  // agent's configureSession() on wake (KB §9 rule 1: "on wake", not mid-
  // turn), but the actual refresh work happens here, once, team-wide - see
  // inFlightOAuthRefresh's comment above for why. Iterates the shared
  // vendor catalog directly rather than trusting the calling agent's own
  // view of which servers are "connected": a token this DO already holds
  // is authoritative regardless of whether any agent's in-memory MCP
  // connection object currently reflects it (e.g. right after a
  // hibernation wake, before that agent's own self-heal has run).
  async refreshVendorOAuthConnections(scopeName?: string): Promise<void> {
    this.ensureReady();
    // This runs off a TeamDO alarm, a separate DO invocation from the main
    // Worker's fetch handler that normally keeps dynamicVendors warm - so
    // it can't assume that cache is populated in this isolate.
    await ensureDynamicVendorsLoaded(this.env);
    // Bucket B for custom servers (Aug 2026): a custom row with
    // auth_type = 'oauth' needs the same proactive refresh as a catalog
    // oauth-registered vendor - it's the same underlying OAuth grant, just
    // reached from a paste-a-URL row instead of tools/mcp-servers.ts.
    const customOAuthRows = this.sql<CustomMcpServerRow>`
      SELECT * FROM custom_mcp_servers WHERE auth_type = 'oauth'
    `;
    // Called from an INSTANCE's configureSession on wake, so it refreshes that
    // instance's own grants (Sep 2026; per-end-user since 15 Sep 2026). A
    // builder scope's provider falls back to the legacy team-wide token when
    // the agent has none of its own, so a team that has not re-connected
    // anything still gets exactly the refresh it always got - it is just
    // attributed to whichever agent woke first. An end-user scope has no such
    // fallback, so a visitor who has connected nothing refreshes nothing,
    // which is the correct amount of work to do on their behalf.
    await Promise.all([
      ...[...vendorMcpServers, ...dynamicVendors]
        .filter((server) => server.auth.type === "oauth-registered")
        .map((server) => this.refreshVendorOAuthConnectionOnce(server.id, server.url, scopeName)),
      ...customOAuthRows.map((row) =>
        this.refreshVendorOAuthConnectionOnce(row.id, row.url, scopeName),
      ),
    ]);
  }

  // TEMPORARY — debugging aid only, same spirit as /debug/mcp/connect.
  // Forces doRefreshVendorOAuthConnection's real refresh_token exchange to
  // run by passing elapsedFraction: 0 (needsProactiveRefresh's own gate,
  // unchanged), rather than fabricating a stored token's obtained_at to
  // fake near-expiry - proves the refresh mechanics work against a real
  // vendor connection without touching the token's stored bytes directly.
  async debugForceRefreshVendorOAuthConnection(
    serverId: string,
    scopeName?: string,
  ): Promise<void> {
    await ensureDynamicVendorsLoaded(this.env);
    const server = findVendorMcpServer(serverId);
    if (!server || server.auth.type !== "oauth-registered") return;
    await this.doRefreshVendorOAuthConnection(server.id, server.url, scopeName, 0);
  }

  // Keyed by agent *and* vendor now: two agents refreshing their own GitHub
  // grants are two different token exchanges, and collapsing them onto one
  // in-flight entry would have the second silently skip its own refresh.
  private refreshVendorOAuthConnectionOnce(
    serverId: string,
    serverUrl: string,
    scopeName?: string,
  ): Promise<void> {
    const key = `${scopeName ?? "-"}::${serverId}`;
    const inFlight = this.inFlightOAuthRefresh.get(key);
    if (inFlight) return inFlight;
    const promise = this.doRefreshVendorOAuthConnection(serverId, serverUrl, scopeName).finally(
      () => {
        this.inFlightOAuthRefresh.delete(key);
      },
    );
    this.inFlightOAuthRefresh.set(key, promise);
    return promise;
  }

  // The provider for a vendor's stored OAuth grant, or null when this team
  // has no client credentials for it. Extracted from
  // doRefreshVendorOAuthConnection (its comment above still explains the
  // secretSource branch) so markVendorConnectionBroken can build the *same*
  // provider: the broken mark is keyed by clientId, because it deliberately
  // lives beside the token it describes (see markBroken()), so knowing which
  // client the grant belongs to is not optional.
  private async vendorOAuthProvider(
    serverId: string,
    scopeName?: string,
  ): Promise<VendorMcpOAuthProvider | null> {
    const server = findVendorMcpServer(serverId);
    let clientId: string | undefined;
    let clientSecret: string | null | undefined;
    let scopes: string[] | undefined;
    if (server && server.auth.type === "oauth-registered" && server.auth.secretSource === "platform") {
      // Same clientIdEnvVar/clientId fallback as connectVendor in server.ts -
      // see mcp-servers.ts's VendorAuth comment.
      clientId = server.auth.clientId
        ?? (server.auth.clientIdEnvVar
          ? (this.env as unknown as Record<string, string | undefined>)[server.auth.clientIdEnvVar]
          : undefined);
      clientSecret = await getPlatformSecret(this.env, serverId);
    } else {
      const app = await this.getOAuthAppCredential(serverId);
      clientId = app?.clientId;
      clientSecret = app?.clientSecret;
      scopes = app?.scopes;
    }
    if (!clientId || !clientSecret) return null;
    // Scoped to one agent when the caller named one (Sep 2026), or to one end
    // user's instance of it (15 Sep 2026 - agent-instance.ts's
    // `instanceScopeName` is what produces the longer name). Unscoped is still
    // meaningful and still used: it is the legacy team-wide grant, which an
    // agent with none of its own falls back to - and which an END-USER scope
    // deliberately never does (mcp-oauth-provider.ts decides that from the
    // name, so no caller here has to remember it).
    const provider = new VendorMcpOAuthProvider(
      createLocalMcpOAuthStorage(this.ctx.storage, scopeName),
      this.name,
      UNUSED_CALLBACK_URL,
      { [serverId]: { clientId, clientSecret, scopes } },
    );
    provider.serverId = serverId;
    return provider;
  }

  // The reactive half of KB §9 rule 4, and the half that was missing: until
  // now markBroken() had exactly one caller, the catch inside
  // doRefreshVendorOAuthConnection, so only a *proactive* refresh failure was
  // ever recorded. A grant that died between two wakes is discovered the
  // other way round - the MCP SDK's transport hits a 401 mid-turn, re-auths,
  // fails, and throws - and nothing wrote that down, so every later wake
  // re-attempted the identical dead token and the Connections page stayed
  // green. Called from the agent DO's afterToolCall (server.ts).
  //
  // Idempotent, and safe to call for a vendor whose credentials this team no
  // longer has: no provider means nothing to mark.
  async markVendorConnectionBroken(serverId: string, scopeName?: string): Promise<void> {
    this.ensureReady();
    await ensureDynamicVendorsLoaded(this.env);
    // Marked against the agent whose tool call actually 401'd. One agent's
    // dead grant must not put another agent's working connection into
    // "needs reconnecting" - which is exactly what an unscoped mark would do
    // now that two agents can hold two different accounts for one vendor.
    const provider = await this.vendorOAuthProvider(serverId, scopeName);
    if (!provider) return;
    if (await provider.isBroken()) return;
    await provider.markBroken();
  }

  // Throw the stored grant away so the next connect starts a fresh consent
  // flow instead of a doomed refresh.
  //
  // The counterpart to markVendorConnectionBroken: that one records that a
  // grant died, this one is how a human gets out of it. Called from
  // connectVendor (server.ts) and only when a connect attempt has just failed
  // with isDeadGrantError - never speculatively, and never from anything the
  // model can reach. Deleting a working grant would cost someone a consent
  // round trip; leaving a dead one in place cost them the connection entirely.
  //
  // Clears the client info, discovery state and pending code verifiers too
  // ("all"), not just the token: after a grant this dead, every one of them is
  // either stale or about to be rewritten by the flow that follows, and a
  // leftover code verifier is its own way to make the retry fail.
  async clearVendorOAuthGrant(serverId: string, scopeName?: string): Promise<void> {
    this.ensureReady();
    await ensureDynamicVendorsLoaded(this.env);
    const provider = await this.vendorOAuthProvider(serverId, scopeName);
    if (!provider) return;
    // Did this agent hold a grant of its own, or was it reading the team-wide
    // legacy one through TeamMcpOAuthStorage's read-only fallback? Asked of
    // the raw storage, because the scoped provider is built precisely so it
    // cannot tell the two apart - and asked before anything is deleted.
    const tokenKey = await provider.tokenStorageKey();
    const ownGrant =
      !scopeName || !tokenKey
        ? true
        : (await this.ctx.storage.get(`${agentOAuthScope(scopeName)}${tokenKey}`)) !== undefined;
    await provider.invalidateCredentials("all");
    if (!ownGrant) {
      // The dead grant *is* the legacy team-wide one, so scoped deletes above
      // removed nothing and the retry would read the same dead token straight
      // back. This is the one place a write touches the unscoped key, and the
      // usual objection does not apply: agents still falling back to it share
      // the single grant that just proved dead, so they lose a connection that
      // had already stopped working and gain the ability to redo it. An agent
      // holding its own scoped grant is untouched either way.
      const legacy = await this.vendorOAuthProvider(serverId);
      await legacy?.invalidateCredentials("all");
    }
  }

  // Which vendors are currently marked broken, for the Connections screen.
  //
  // Read by listing rather than by asking each vendor in turn: answering per
  // vendor would mean resolving every vendor's client credentials first (a
  // PlatformDO round trip each) just to compute a storage key. The keys are
  // `/${clientName}/${serverId}/${clientId}/broken` (the base provider's
  // keyPrefix, verified in node_modules/agents/dist/mcp/do-oauth-client-provider.js),
  // and this DO's own name is the clientName every one of them was written
  // under, so one prefixed list answers it for every vendor at once.
  async listBrokenVendorConnections(scopeName?: string): Promise<string[]> {
    this.ensureReady();
    const storage = createLocalMcpOAuthStorage(this.ctx.storage, scopeName);
    const entries = await storage.list({ prefix: `/${this.name}/` });
    const marked: string[] = [];
    for (const [key, value] of entries) if (value) marked.push(key);
    return brokenVendorIdsFromKeys(marked);
  }

  private async doRefreshVendorOAuthConnection(
    serverId: string,
    serverUrl: string,
    scopeName?: string,
    elapsedFraction = 0.75,
  ) {
    // Generalized past the old hardcoded `if (serverId !== "github") return`
    // (Aug 2026) now that the catalog carries `clientIdEnvVar` per vendor and
    // the secret comes from PlatformDO (platform.ts) instead of a second
    // hardcoded env-var pair - any future oauth-registered vendor works here
    // for free, no new branch needed. Unlike server.ts's connect path, there
    // is no synchronous-callback constraint here (this calls the provider's
    // methods directly, never through the SDK's addMcpServer), so both reads
    // can simply be awaited in place.
    //
    // `secretSource` branch (Aug 2026, bucket B): "platform" reads the same
    // env var + PlatformDO pair as before; "team" reads this team's own
    // pasted app credential straight off `this`, no RPC needed since this
    // method already runs on the TeamDO instance that owns it. A serverId
    // with no catalog match (a custom server) is always "team" - there's no
    // other place a custom server's client id/secret could come from.
    const provider = await this.vendorOAuthProvider(serverId, scopeName);
    if (!provider) return;
    if (!(await provider.needsProactiveRefresh(elapsedFraction))) return;
    const tokens = await provider.tokens();
    const clientInformation = await provider.clientInformation();
    if (!tokens?.refresh_token || !clientInformation) return;
    try {
      const { authorizationServerUrl, authorizationServerMetadata, resourceMetadata } =
        await discoverOAuthServerInfo(serverUrl);
      const resource = await selectResourceURL(serverUrl, provider, resourceMetadata);
      const refreshed = await refreshAuthorization(authorizationServerUrl, {
        metadata: authorizationServerMetadata,
        clientInformation,
        refreshToken: tokens.refresh_token,
        resource,
      });
      await provider.saveTokens(refreshed);
    } catch {
      // KB §9 rule 4: on genuine failure, stop cleanly - never retry in a
      // loop. markBroken() is what actually stops the loop: without it,
      // every future wake would rediscover and re-attempt the same dead
      // refresh_token forever. The model can still try the tool this turn
      // and hit the SDK's existing reactive-401 error; this just also
      // makes the break visible on /activity instead of silent.
      await provider.markBroken();
      await this.logActivity({
        kind: "system",
        taskName: `mcp:${serverId}`,
        agentName: "TeamDO",
        runId: crypto.randomUUID(),
        triggeredBy: "scheduler",
        userText: "",
        assistantText: `${serverId} needs to be reconnected - its stored refresh token no longer works.`,
        status: "error",
      });
    }
  }
}
