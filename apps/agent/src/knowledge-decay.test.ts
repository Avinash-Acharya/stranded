import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  DECAY_GRACE_PERIOD_DAYS,
  deleteKnowledgeEntry,
  classifyRestatement,
  findColdestEligibleEntry,
  sanitizeFtsQuery,
  searchKnowledgeRows,
  STAMP_LIMIT,
  stampRetrieved,
} from "./knowledge-decay";
import type { SqlTaggedTemplate } from "./team-agents";

// Same stand-in as team-agents.test.ts's fakeSql - a real embedded SQLite
// (node:sqlite), not a hand-rolled Map, since this module's actual behavior
// (ORDER BY, COALESCE, datetime() arithmetic, FTS5 MATCH) is SQL logic that a
// JS-level fake wouldn't faithfully exercise.
function fakeSql(db: DatabaseSync): SqlTaggedTemplate {
  return <T = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: (string | number | boolean | null)[]
  ): T[] => {
    let text = strings[0];
    for (let i = 0; i < values.length; i++) {
      text += "?" + strings[i + 1];
    }
    const bound = values.map((v) => (typeof v === "boolean" ? (v ? 1 : 0) : v));
    const stmt = db.prepare(text);
    if (/^\s*(select|with)/i.test(text)) {
      return stmt.all(...bound) as T[];
    }
    stmt.run(...bound);
    return [] as T[];
  };
}

// Same DDL as team.ts's ensureReady() (knowledge_meta) plus the two tables
// AgentSearchProvider itself creates (cf_agents_search_entries/_fts, see
// node_modules/agents/dist/experimental/memory/session/index.js) - kept
// literally in sync there rather than shared, same reasoning team-agents.test.ts
// gives for its own copy of team_agents' DDL.
function makeDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE knowledge_meta (
      key TEXT PRIMARY KEY,
      content TEXT NOT NULL,
      superseded_value TEXT,
      written_by TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      run_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_retrieved TEXT
    );
    CREATE TABLE cf_agents_search_entries (
      label TEXT NOT NULL,
      key TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (label, key)
    );
    CREATE VIRTUAL TABLE cf_agents_search_fts
    USING fts5(
      label UNINDEXED,
      key UNINDEXED,
      content,
      tokenize='porter unicode61'
    );
  `);
  return db;
}

function insertKnowledge(
  db: DatabaseSync,
  row: {
    key: string;
    content?: string;
    writtenBy: string;
    createdAt: string; // SQLite datetime string
    lastRetrieved?: string | null;
  },
): void {
  db.prepare(
    `INSERT INTO knowledge_meta (key, content, written_by, agent_name, run_id, created_at, last_retrieved)
     VALUES (?, ?, ?, 'agent', 'run', ?, ?)`,
  ).run(
    row.key,
    row.content ?? `${row.key} content`,
    row.writtenBy,
    row.createdAt,
    row.lastRetrieved ?? null,
  );
}

function insertSearchEntry(db: DatabaseSync, key: string, content: string): void {
  db.prepare(
    `INSERT INTO cf_agents_search_entries (label, key, content) VALUES ('knowledge', ?, ?)`,
  ).run(key, content);
  db.prepare(
    `INSERT INTO cf_agents_search_fts (label, key, content) VALUES ('knowledge', ?, ?)`,
  ).run(key, content);
}

// SQLite datetime() arithmetic, matching what team.ts/knowledge-decay.ts
// interpolate at runtime (e.g. `datetime('now', '-8 days')`).
function daysAgo(n: number): string {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString().replace("T", " ").slice(0, 19);
}

const SCHEDULER = "scheduler";
const EXTRACTOR = "extractor";
// Both machine attributions, matching team.ts's isUnattributedWrite - what
// setKnowledgeEntry passes at the cap.
const MACHINE = [SCHEDULER, EXTRACTOR];

describe("findColdestEligibleEntry", () => {
  it("picks the scheduler-authored entry with the oldest last_retrieved", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "warm", writtenBy: SCHEDULER, createdAt: daysAgo(30), lastRetrieved: daysAgo(1) });
    insertKnowledge(db, { key: "cold", writtenBy: SCHEDULER, createdAt: daysAgo(30), lastRetrieved: daysAgo(20) });
    insertKnowledge(db, { key: "mid", writtenBy: SCHEDULER, createdAt: daysAgo(30), lastRetrieved: daysAgo(10) });
    expect(findColdestEligibleEntry(fakeSql(db), MACHINE)).toBe("cold");
  });

  it("never selects a human-authored entry, no matter how cold or old", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "human_ancient", writtenBy: "u_dev", createdAt: daysAgo(400), lastRetrieved: daysAgo(400) });
    insertKnowledge(db, { key: "scheduler_recent", writtenBy: SCHEDULER, createdAt: daysAgo(30), lastRetrieved: daysAgo(9) });
    expect(findColdestEligibleEntry(fakeSql(db), MACHINE)).toBe("scheduler_recent");
  });

  it("returns null when every entry is human-authored", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "a", writtenBy: "u_dev", createdAt: daysAgo(400), lastRetrieved: daysAgo(400) });
    insertKnowledge(db, { key: "b", writtenBy: "u_other", createdAt: daysAgo(400) });
    expect(findColdestEligibleEntry(fakeSql(db), MACHINE)).toBeNull();
  });

  // An already-deleted (evicted) entry simply isn't a row any more, so it
  // can never be a candidate - no separate "excluded" state to test, unlike
  // the old archived_at soft-delete this replaced.

  // Cold-start asymmetry, edge case 1: a fact written today and a fact from
  // months ago both have last_retrieved = never. Sorted naively (e.g. NULLs
  // first with no fallback), the brand-new fact evicts first - exactly
  // backwards. COALESCE(last_retrieved, created_at) means "never read"
  // competes on when it was written instead.
  it("falls back to created_at for never-retrieved entries, past the grace period", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "never_read_old", writtenBy: SCHEDULER, createdAt: daysAgo(60) });
    insertKnowledge(db, { key: "never_read_recent_but_past_grace", writtenBy: SCHEDULER, createdAt: daysAgo(DECAY_GRACE_PERIOD_DAYS + 1) });
    expect(findColdestEligibleEntry(fakeSql(db), MACHINE)).toBe("never_read_old");
  });

  // Cold-start asymmetry, edge case 2: the grace period itself. A fact
  // written five minutes ago must never be evicted before anyone's had a
  // chance to even look it up once - regardless of how it would sort.
  it("excludes entries still inside the grace period, even if they'd otherwise sort coldest", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "brand_new", writtenBy: SCHEDULER, createdAt: daysAgo(0) });
    insertKnowledge(db, { key: "eligible", writtenBy: SCHEDULER, createdAt: daysAgo(DECAY_GRACE_PERIOD_DAYS + 1), lastRetrieved: daysAgo(1) });
    expect(findColdestEligibleEntry(fakeSql(db), MACHINE)).toBe("eligible");
  });

  it("returns null when the only eligible-by-attribution entry is still inside the grace period", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "brand_new", writtenBy: SCHEDULER, createdAt: daysAgo(1) });
    expect(findColdestEligibleEntry(fakeSql(db), MACHINE)).toBeNull();
  });
});

describe("deleteKnowledgeEntry", () => {
  it("removes the entry from both search tables and knowledge_meta itself", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "k1", writtenBy: SCHEDULER, createdAt: daysAgo(30) });
    insertSearchEntry(db, "k1", "k1 content");

    deleteKnowledgeEntry(fakeSql(db), "k1");

    expect(db.prepare("SELECT * FROM cf_agents_search_entries WHERE key = 'k1'").all()).toHaveLength(0);
    expect(db.prepare("SELECT * FROM cf_agents_search_fts WHERE key = 'k1'").all()).toHaveLength(0);
    // A real delete, not a soft archive - correction after review: nothing
    // reads a kept-but-flagged row (no UI, listKnowledgeEntries/
    // listKnowledgeSubjects both would have excluded it), so keeping it
    // forever only cost unbounded row growth against §9b.5's 1 GB DO
    // ceiling for no realized benefit. "Not a silently vanishing fact" is
    // handled by the caller logging to activity_log instead (team.ts's
    // setKnowledgeEntry) - bounded and already visible, unlike this row
    // would have been.
    expect(db.prepare("SELECT * FROM knowledge_meta WHERE key = 'k1'").all()).toHaveLength(0);
  });

  it("does not touch other entries in the same search index", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "k1", writtenBy: SCHEDULER, createdAt: daysAgo(30) });
    insertKnowledge(db, { key: "k2", writtenBy: SCHEDULER, createdAt: daysAgo(30) });
    insertSearchEntry(db, "k1", "k1 content");
    insertSearchEntry(db, "k2", "k2 content");

    deleteKnowledgeEntry(fakeSql(db), "k1");

    expect(db.prepare("SELECT * FROM cf_agents_search_entries WHERE key = 'k2'").all()).toHaveLength(1);
    expect(db.prepare("SELECT * FROM cf_agents_search_fts WHERE key = 'k2'").all()).toHaveLength(1);
    expect(db.prepare("SELECT * FROM knowledge_meta WHERE key = 'k2'").all()).toHaveLength(1);
  });
});

describe("sanitizeFtsQuery", () => {
  it("quotes each word so FTS5 treats them as literal terms, ANDed together", () => {
    expect(sanitizeFtsQuery("NODE-1 noise")).toBe('"NODE-1" "noise"');
  });

  it("escapes embedded double quotes", () => {
    expect(sanitizeFtsQuery('say "hi"')).toBe('"say" """hi"""');
  });

  it("returns an empty string for whitespace-only input", () => {
    expect(sanitizeFtsQuery("   ")).toBe("");
  });
});

describe("searchKnowledgeRows", () => {
  it("returns matching rows without stamping anything", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "matched", writtenBy: SCHEDULER, createdAt: daysAgo(30) });
    insertKnowledge(db, { key: "unmatched", writtenBy: SCHEDULER, createdAt: daysAgo(30) });
    insertSearchEntry(db, "matched", "the deploy cadence is weekly");
    insertSearchEntry(db, "unmatched", "the staging region is us-east-1");

    const rows = searchKnowledgeRows(fakeSql(db), sanitizeFtsQuery("cadence"));

    expect(rows.map((r) => r.key)).toEqual(["matched"]);
    // Retrieval and "this counts as use" are two different questions now -
    // this function only answers the first one. A caller that wants the
    // second (team.ts's searchKnowledge) calls stampRetrieved separately;
    // the deterministic pre-search path (searchKnowledgeSilently) never does.
    const matched = db.prepare("SELECT last_retrieved FROM knowledge_meta WHERE key = 'matched'").all() as { last_retrieved: string | null }[];
    expect(matched[0].last_retrieved).toBeNull();
  });

  it("returns an empty array when nothing matches", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "k1", writtenBy: SCHEDULER, createdAt: daysAgo(30) });
    insertSearchEntry(db, "k1", "the deploy cadence is weekly");
    expect(searchKnowledgeRows(fakeSql(db), sanitizeFtsQuery("nonexistentword"))).toEqual([]);
  });
});

describe("stampRetrieved", () => {
  // Live finding this replaces: a fact duplicated across N keys used to get
  // N refreshes from one read (the old searchAndStamp stamped every row a
  // query returned). Callers are now responsible for narrowing to
  // STAMP_LIMIT before calling this - this test proves stampRetrieved itself
  // stamps exactly the keys it's given, nothing more.
  it("stamps only the given keys, leaving others untouched", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "a", writtenBy: SCHEDULER, createdAt: daysAgo(30) });
    insertKnowledge(db, { key: "b", writtenBy: SCHEDULER, createdAt: daysAgo(30) });
    insertKnowledge(db, { key: "c", writtenBy: SCHEDULER, createdAt: daysAgo(30) });

    stampRetrieved(fakeSql(db), ["a", "c"]);

    const rows = db.prepare("SELECT key, last_retrieved FROM knowledge_meta ORDER BY key").all() as { key: string; last_retrieved: string | null }[];
    expect(rows.find((r) => r.key === "a")?.last_retrieved).not.toBeNull();
    expect(rows.find((r) => r.key === "b")?.last_retrieved).toBeNull();
    expect(rows.find((r) => r.key === "c")?.last_retrieved).not.toBeNull();
  });

  it("is a no-op for an empty key list", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "a", writtenBy: SCHEDULER, createdAt: daysAgo(30) });
    expect(() => stampRetrieved(fakeSql(db), [])).not.toThrow();
    const rows = db.prepare("SELECT last_retrieved FROM knowledge_meta WHERE key = 'a'").all() as { last_retrieved: string | null }[];
    expect(rows[0].last_retrieved).toBeNull();
  });
});

// The scenario the split fixes, end to end: the exact real production state
// (KB §13) was one fact ("NODE-1 is noise") stored as 10 keys, all matching
// the same search. Composing the pieces the way team.ts's searchKnowledge
// does (retrieve, then stamp only the top STAMP_LIMIT) proves one real read
// no longer buys every duplicate an equal refresh.
describe("narrowing to STAMP_LIMIT (the duplicate-immortality fix)", () => {
  it("stamps only the top STAMP_LIMIT of many duplicate rows a single query matches", () => {
    const db = makeDb();
    const duplicateKeys = Array.from({ length: 10 }, (_, i) => `sentry_dup_${i}`);
    for (const key of duplicateKeys) {
      insertKnowledge(db, { key, writtenBy: SCHEDULER, createdAt: daysAgo(30) });
      insertSearchEntry(db, key, "NODE-1 is noise, ignore it");
    }

    const rows = searchKnowledgeRows(fakeSql(db), sanitizeFtsQuery("NODE-1 noise"));
    expect(rows.length).toBe(duplicateKeys.length); // retrieval breadth unchanged
    stampRetrieved(fakeSql(db), rows.slice(0, STAMP_LIMIT).map((r) => r.key));

    const stamped = db
      .prepare("SELECT key FROM knowledge_meta WHERE last_retrieved IS NOT NULL")
      .all() as { key: string }[];
    expect(stamped).toHaveLength(STAMP_LIMIT);
  });
});

describe("findColdestEligibleEntry across both machine attributions", () => {
  // Until 2026-09-09 this function took the single "scheduler" literal, and
  // chat-turn extraction stamped facts with the typing human's userId - so
  // the largest producer of model-written facts was the one producer decay
  // could never touch. Legacy rows still say "scheduler"; new ones say
  // "extractor"; both are the model's own words and both must age out.
  it("evicts an extractor-authored entry", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "extracted", writtenBy: EXTRACTOR, createdAt: daysAgo(30), lastRetrieved: daysAgo(20) });
    expect(findColdestEligibleEntry(fakeSql(db), MACHINE)).toBe("extracted");
  });

  it("picks the coldest across the two attributions, not the coldest within one", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "sched_warm", writtenBy: SCHEDULER, createdAt: daysAgo(30), lastRetrieved: daysAgo(2) });
    insertKnowledge(db, { key: "extract_cold", writtenBy: EXTRACTOR, createdAt: daysAgo(30), lastRetrieved: daysAgo(25) });
    expect(findColdestEligibleEntry(fakeSql(db), MACHINE)).toBe("extract_cold");
  });

  // The governance rule this function has always enforced, re-asserted now
  // that the eligible set has two members: a human's word still outranks
  // both, however cold.
  it("still never selects a human-authored entry", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "human", writtenBy: "u_dev", createdAt: daysAgo(400), lastRetrieved: daysAgo(400) });
    insertKnowledge(db, { key: "extracted", writtenBy: EXTRACTOR, createdAt: daysAgo(30), lastRetrieved: daysAgo(9) });
    expect(findColdestEligibleEntry(fakeSql(db), MACHINE)).toBe("extracted");
  });

  it("returns null when the eligible set is empty", () => {
    const db = makeDb();
    insertKnowledge(db, { key: "extracted", writtenBy: EXTRACTOR, createdAt: daysAgo(400) });
    expect(findColdestEligibleEntry(fakeSql(db), [])).toBeNull();
  });
});

describe("classifyRestatement", () => {
  const machine = (content: string) => ({ content, machineWritten: true });
  const human = (content: string) => ({ content, machineWritten: false });

  it("writes when the subject is new", () => {
    expect(classifyRestatement(undefined, machine("Staging DB is in us-east-1."))).toBe("write");
  });

  it("writes when the content actually changed", () => {
    expect(
      classifyRestatement(machine("Staging DB is in us-east-1."), machine("Staging DB is in eu-west-1.")),
    ).toBe("write");
  });

  // The 2026-09-09 bug, as a regression guard: re-extracting the identical
  // sentence must not touch the row. It used to copy the content into
  // superseded_value and reset created_at/last_retrieved, which restarted the
  // decay grace period - so a fact the model re-derived every run could never
  // be evicted, and the junk was immortal precisely because it was junk.
  it("skips an identical restatement by the same class of author", () => {
    expect(classifyRestatement(machine("No webhook is used."), machine("No webhook is used."))).toBe("skip");
    expect(classifyRestatement(human("We deploy on Tuesdays."), human("We deploy on Tuesdays."))).toBe("skip");
  });

  // Content-identical but standing-changing: the fact stops being decay
  // eligible and starts outranking later unattended writes, so it cannot be
  // skipped even though nothing about the sentence moved.
  it("reattributes when a human asserts what a model wrote", () => {
    expect(classifyRestatement(machine("We deploy on Tuesdays."), human("We deploy on Tuesdays."))).toBe(
      "reattribute",
    );
  });

  // The other direction is a plain skip, never a downgrade: a model
  // re-deriving a fact a human already stated must not strip that human's
  // authorship and hand the fact to the decay sweep.
  it("never downgrades a human-authored fact back to machine-authored", () => {
    expect(classifyRestatement(human("We deploy on Tuesdays."), machine("We deploy on Tuesdays."))).toBe("skip");
  });
});
