// Chat history retention: delete the transcript once it is a week old.
//
// Pure and synchronous so it can be unit-tested without a Workers runtime -
// same reasoning agent-stage.ts/agent-profile.ts/knowledge-decay.ts already
// document for why their logic lives outside server.ts (which imports
// `cloudflare:sockets` at the top and so can't be imported by any test file
// here).
//
// WHY A PREFIX, NOT A FILTER. Think stores the transcript as a *tree* in the
// `assistant_messages` table (agents/experimental/memory/session), and
// `getHistory()` reconstructs a conversation by walking `parent_id` upward
// from the newest leaf. Deleting a row in the middle therefore doesn't punch
// a hole - it severs the walk, and everything older than the hole silently
// disappears from history too. So the only deletion shape that means what it
// looks like is a contiguous *oldest prefix*. Everything below computes that
// prefix and nothing else; a stray "delete every row older than X wherever it
// sits" would quietly take the recent messages with it.

/** One `assistant_messages` row, oldest-first along the stored path. */
export type RetentionMessageRow = {
  id: string;
  role: string;
  /** `created_at` as epoch ms. SQLite stores it as a DATETIME string. */
  createdAtMs: number;
};

/**
 * How long a chat message survives. **Fixed at 7 days for every agent on
 * every tier since 9 Sep 2026** - it is not configurable and there is no
 * per-agent column driving it any more.
 *
 * It used to be opt-in per agent, defaulting to 0 ("keep forever"), which
 * meant the default was the unbounded case: an agent's DO SQLite grew
 * towards the 10 GB per-object cap and nothing ever reclaimed it, and the
 * privacy policy had to say "kept indefinitely" because that was true. A
 * product-wide window is a policy, and a policy nobody has to find in a
 * dropdown is the one that actually applies.
 *
 * The knock-on is that **the sweep alarm is now armed on every agent**,
 * where before it was armed only on the few with retention switched on. See
 * RETENTION_SWEEP_INTERVAL_SECONDS below for what one wake costs - daily
 * was already chosen with that in mind, and one wake per agent per day is
 * small beside a 10-minute scheduled task, but it is no longer zero for
 * anyone.
 */
export const CHAT_RETENTION_DAYS = 7;

/**
 * How often the sweep alarm runs.
 *
 * Daily, and now armed on every agent, since retention is no longer
 * optional. Waking an agent's Durable Object is not free the way a bare
 * alarm would be: this codebase's
 * `configureSession` runs on every wake and re-establishes vendor MCP
 * connections and refreshes their OAuth tokens, so a sweep is a real
 * round-trip's worth of work, not a no-op SELECT. Four times a day across
 * every agent would be paying that for nothing; once a day, now that every
 * agent is armed, is the number to revisit if wake cost ever shows up.
 *
 * The cost of daily is precision: the window is a *floor*, so a message can
 * survive up to 8 days. Said plainly in the UI rather than papered over.
 */
export const RETENTION_SWEEP_INTERVAL_SECONDS = 24 * 60 * 60;

/** The `scheduleEvery` callback name, shared by the arm and cancel paths so
 *  the two can't drift apart and leave an un-cancellable alarm behind. */
export const RETENTION_SWEEP_CALLBACK = "pruneChatHistory";

export function retentionCutoffMs(nowMs: number, retentionDays: number): number {
  return nowMs - retentionDays * 24 * 60 * 60 * 1000;
}

/**
 * The ids of the oldest messages that have aged out, in delete order.
 *
 * `rows` must be oldest-first along the single stored path (that is what
 * `ORDER BY created_at ASC` over one session gives). Returns `[]` for an
 * empty transcript, or for one whose oldest message is still inside the
 * window - the overwhelmingly common case, so the sweep is a single cheap
 * SELECT that finds nothing to do.
 *
 * Two rules beyond "older than the cutoff":
 *
 * 1. **Stop at the first surviving message.** See the tree note above.
 * 2. **Cut on a turn boundary.** After the age-based prefix, keep advancing
 *    while the next message isn't a `user` one. An assistant reply whose
 *    prompt has expired is itself expired - leaving it behind would start
 *    the visible transcript with an answer to a question nobody can see, and
 *    would feed the model that same dangling answer as its oldest context.
 */
export function selectExpiredMessageIds(
  rows: readonly RetentionMessageRow[],
  cutoffMs: number,
): string[] {
  let cut = 0;
  while (cut < rows.length && rows[cut].createdAtMs < cutoffMs) cut++;
  if (cut === 0) return [];
  while (cut < rows.length && rows[cut].role !== "user") cut++;
  return rows.slice(0, cut).map((r) => r.id);
}

/**
 * `created_at` is declared `DATETIME DEFAULT CURRENT_TIMESTAMP`, which SQLite
 * writes as the UTC string "YYYY-MM-DD HH:MM:SS" - not an epoch number, and
 * not ISO-8601 (no `T`, no `Z`), so `new Date(raw)` is parsed as *local* time
 * by the runtime and would be hours off. Normalised here rather than at the
 * call site so the one place that knows this quirk is the one place that has
 * to.
 *
 * Returns `null` for anything unparseable; the caller treats an undateable
 * row as "not expired" rather than guessing, since guessing wrong deletes a
 * message that should have survived.
 */
export function parseSqliteTimestampMs(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const normalised = raw.includes("T") ? raw : raw.replace(" ", "T");
  const withZone = /(Z|[+-]\d{2}:?\d{2})$/.test(normalised) ? normalised : `${normalised}Z`;
  const ms = Date.parse(withZone);
  return Number.isNaN(ms) ? null : ms;
}
