// Rule 4 of KB §9a.6's memory write path: "decay by use, not by age." Coming
// off the Agent Memory bench (final verdict, 2026-08-25) alongside rule 2
// (near-match dedupe) because they sit adjacent in the KB, not because
// they're the same kind of problem - rule 2 is storage (semantic similarity,
// still Agent Memory's job), rule 4 is governance: which facts the product
// treats as live, and whether a human's word outranks a scheduler's. That
// survives an Agent Memory migration, so it's built here rather than waiting.
//
// Extracted to its own module (not inlined as TeamDO methods, matching
// team-agents.ts's own precedent) because this repo's vitest setup has no
// @cloudflare/vitest-pool-workers - parameterizing on the same SqlTaggedTemplate
// seam Team DO's `this.sql` already implements lets knowledge-decay.test.ts
// exercise the real ORDER BY/date-arithmetic/COALESCE behavior against a real
// embedded SQLite (node:sqlite), not a hand-rolled fake that could pass while
// the actual query logic is wrong.
import type { SqlTaggedTemplate } from "./team-agents";

// What a write means when the content it carries is the content already
// stored. Pure and parameterized on booleans rather than importing team.ts's
// attribution constants (team.ts imports *this* module - the dependency only
// runs one way), so it is directly unit-testable without a Durable Object,
// the same seam the rest of this file is built on.
//
// 2026-09-09: until this existed, setKnowledgeEntry's upsert ran
// unconditionally and an identical restatement was indistinguishable from a
// real change. It moved the content into superseded_value (a struck-through
// row on /memory whose prior value is a byte-identical copy of its current
// one), reset created_at, logged an activity row for nothing, and reset
// last_retrieved.
//
// That last effect inverts rule 4. Decay measures the grace period from
// created_at, so a fact the model re-derives on every run restarts its own
// clock every run and can never be evicted, while a good fact nobody
// restates ages normally and is what gets dropped at the cap. The facts most
// likely to be junk were the ones made immortal by being junk.
export type RestatementDecision =
  // Nothing stored, or the content genuinely differs: the caller's normal
  // insert/supersede path.
  | "write"
  // Identical content from the same class of author. Not a write at all -
  // no supersede, no clock reset, no activity row.
  | "skip"
  // Identical content, but a human is now asserting what a model wrote. The
  // fact does not change; its standing does - it stops being decay-eligible
  // and starts outranking later unattended writes - so authorship is
  // restamped without disturbing the row's history or its clocks.
  | "reattribute";

export function classifyRestatement(
  existing: { content: string; machineWritten: boolean } | undefined,
  incoming: { content: string; machineWritten: boolean },
): RestatementDecision {
  if (!existing || existing.content !== incoming.content) return "write";
  if (existing.machineWritten && !incoming.machineWritten) return "reattribute";
  return "skip";
}

// Cold-start asymmetry: a fact with no last_retrieved yet (never read) is not
// "least recently used" the way a fact read once, long ago, is - it might
// have been written five minutes ago. Two defenses, not one: (1)
// findColdestEligibleEntry's ORDER BY falls back to created_at via COALESCE,
// so "never read" competes on when it was written, not on an artificial
// floor that would evict every brand-new fact before an old, well-used one;
// (2) this grace period keeps *any* entry - read or not - out of eviction
// until it's had a real chance to be looked up at all.
export const DECAY_GRACE_PERIOD_DAYS = 7;

// Governance principle, the same one task 4's write-precedence check applies
// in team.ts's setKnowledgeEntry (human-authored facts supersede an
// unattended write) - here applied to eviction instead of overwrite. A
// human-authored fact is never a decay candidate, no matter how cold, so
// this can only ever return a scheduler-authored key. "Or none at all" (the
// brief's own phrasing) rather than "a long horizon": a second magic-number
// duration for human facts would need its own permanent babysitting - the
// same reason rule 2 stayed key-based upsert instead of fuzzy/BM25 matching.
// Takes the full set of machine attributions (team.ts's isUnattributedWrite,
// as a list) rather than the single "scheduler" literal it took until
// 2026-09-09. Chat-turn extraction used to be stamped with the typing
// human's userId, which made every fact the model inferred during a
// conversation permanently exempt from decay - the largest source of
// extracted facts was the one source this function could never clean up.
// `scheduler` stays in the set because every row written before that date
// carries it.
export function findColdestEligibleEntry(
  sql: SqlTaggedTemplate,
  machineAttributions: string[],
): string | null {
  if (machineAttributions.length === 0) return null;
  // The attribution filter is applied in JS, not SQL: a tagged template binds
  // one value per interpolation and has no way to spread a variable-length
  // IN-list. Ordering and the grace-period arithmetic stay in SQL, where they
  // belong; the scan they feed is bounded by MAX_KNOWLEDGE_ENTRIES (200), so
  // reading past a few human-authored rows to reach the coldest machine one
  // costs nothing.
  const rows = sql<{ key: string; written_by: string }>`
    SELECT key, written_by FROM knowledge_meta
    WHERE created_at < datetime('now', ${"-" + DECAY_GRACE_PERIOD_DAYS + " days"})
    ORDER BY COALESCE(last_retrieved, created_at) ASC
  `;
  return rows.find((r) => machineAttributions.includes(r.written_by))?.key ?? null;
}

// A real delete, not a soft archive - correction, same day, after review.
// The first pass kept the knowledge_meta row forever with an `archived_at`
// flag, reasoning it was "consistent with rule 3's supersede, not delete."
// That doesn't hold up: nothing reads an archived row (listRecentKnowledgeEntries/
// listKnowledgeEntries both exclude them, no UI surfaces them), so the "kept
// for attribution" benefit was never realized, while the row stuck around
// forever regardless - directly undercutting the storage-bounding reason
// MAX_KNOWLEDGE_ENTRIES exists at all (team.ts, §9b.5's 1 GB DO ceiling).
// Shares the same two-table search-index delete team.ts's purgeKnowledgeEntry
// already used for a real delete (cf_agents_search_entries/cf_agents_search_fts,
// both label-scoped to "knowledge") - this is that same delete, plus the
// knowledge_meta row itself. What "not a silently vanishing fact" actually
// needs is handled by the caller instead: setKnowledgeEntry logs an
// activity_log entry for the eviction before calling this - bounded by the
// team's existing retention prune and already visible on the Activity page,
// which an `archived_at` row with no reader never was.
export function deleteKnowledgeEntry(sql: SqlTaggedTemplate, key: string): void {
  const ftsRows = sql<{ rowid: number }>`
    SELECT rowid FROM cf_agents_search_fts WHERE label = 'knowledge' AND key = ${key}
  `;
  for (const row of ftsRows) {
    sql`DELETE FROM cf_agents_search_fts WHERE rowid = ${row.rowid}`;
  }
  sql`DELETE FROM cf_agents_search_entries WHERE label = 'knowledge' AND key = ${key}`;
  sql`DELETE FROM knowledge_meta WHERE key = ${key}`;
}

// Same word-quoting AgentSearchProvider.search() uses (confirmed against
// node_modules/agents/dist/experimental/memory/session/index.js) so
// searchKnowledgeRows' FTS5 MATCH behaves identically to the passthrough it
// replaces - every word double-quoted and ANDed, not a semantic query.
export function sanitizeFtsQuery(query: string): string {
  return query
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => `"${w.replace(/"/g, '""')}"`)
    .join(" ");
}

// AgentSearchProvider's own LIMIT (confirmed against its source) - how many
// rows one FTS query can return. Retrieval breadth, unrelated to how many of
// those rows count as "used" - see STAMP_LIMIT below for why this is now two
// different numbers, not one.
export const SEARCH_RESULT_LIMIT = 10;

// Live finding (KB §13, 2026-08-25, before rule 2's dedup fix): "NODE-1 is
// noise" landed under 10 different keys. A search for it returned all 10 -
// and the original searchAndStamp stamped all 10, once per query. One real
// read of one real fact bought ten timestamp refreshes, which is exactly
// backwards: duplicates should decay *faster* under scrutiny (they're
// crowding out everything else in the top-N, the worse half of the damage -
// they poison retrieval before they ever become a decay problem), not get
// rewarded with ten times the immortality a single well-formed fact would
// earn from the same read. Narrowing what counts as "used" to the top few
// results - not narrowing what gets retrieved - fixes the immortality
// without trading away recall: SEARCH_RESULT_LIMIT above still returns
// enough for a good answer, this just stops treating every duplicate that
// happened to also match as evidence it was individually needed.
export const STAMP_LIMIT = 2;

// The decay directive's named prerequisite: AgentSearchProvider's own
// search() returns one formatted string, not the matched rows, so there is
// no hook to stamp only the rows a query actually hit (see that method's
// source, same file as above) - team.ts's searchKnowledge no longer calls
// it. This runs the identical MATCH/rank/LIMIT query directly against the
// same tables to get structured rows back. Deliberately does not stamp
// anything itself - retrieval and "this counts as use" are two different
// questions now (see stampRetrieved below and team.ts's two callers, one
// human/model-initiated and stamping, one deterministic pre-search and not).
export function searchKnowledgeRows(
  sql: SqlTaggedTemplate,
  sanitizedQuery: string,
): { key: string; content: string }[] {
  try {
    return sql<{ key: string; content: string }>`
      SELECT f.key, f.content
      FROM cf_agents_search_fts f
      WHERE cf_agents_search_fts MATCH ${sanitizedQuery}
        AND f.label = 'knowledge'
      ORDER BY rank
      LIMIT ${SEARCH_RESULT_LIMIT}
    `;
  } catch {
    return [];
  }
}

// A plain synchronous SQLite write, not something that needs fire-and-forget
// batching - happens inline on the same request rather than being deferred
// off the response path. Callers decide which keys count as "used"; this
// just stamps whatever list it's given.
export function stampRetrieved(sql: SqlTaggedTemplate, keys: string[]): void {
  if (keys.length === 0) return;
  const now = new Date().toISOString();
  for (const key of keys) {
    sql`UPDATE knowledge_meta SET last_retrieved = ${now} WHERE key = ${key}`;
  }
}

// Known boundary, documented rather than engineered around (KB §9a.6): a
// genuinely good fact that consistently ranks below STAMP_LIMIT in FTS5's
// own `rank` ordering never gets stamped, so it decays exactly as if it were
// actually unused - narrowing the stamp window to fix duplicate immortality
// makes this specific bias *more* likely to bite than the old
// stamp-everything-returned behavior did, not less. This module has no way
// to distinguish "nobody needs this" from "this always loses on rank".
// Acceptable at current scale (real query result sets are nowhere near
// SEARCH_RESULT_LIMIT often enough for it to matter) but a real limitation
// if that changes - the honest fix is rule 2's semantic dedupe collapsing
// duplicates before they compete for rank at all, not a bigger STAMP_LIMIT.
