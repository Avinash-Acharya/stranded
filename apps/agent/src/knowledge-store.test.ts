import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import {
  agentsWithKnowledge,
  countKnowledgeDocs,
  deleteKnowledgeDoc,
  exportKnowledgeDocs,
  getKnowledgeDoc,
  insertKnowledgeDoc,
  knowledgeDocRefs,
  listKnowledgeDocs,
  PREVIEW_CHARS,
  type KnowledgeDocRow,
} from "./knowledge-store";
import type { SqlTaggedTemplate } from "./team-agents";

// Same real-SQLite stand-in as team-agents.test.ts, for the same reason: the
// behaviour worth testing here (the preview substr, the agent-name scoping on
// reads) is SQL, and a Map-backed fake would only test the fake.
function fakeSql(db: DatabaseSync): SqlTaggedTemplate {
  return <T = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: (string | number | boolean | null)[]
  ): T[] => {
    let text = strings[0];
    for (let i = 0; i < values.length; i++) text += "?" + strings[i + 1];
    const bound = values.map((v) => (typeof v === "boolean" ? (v ? 1 : 0) : v));
    const stmt = db.prepare(text);
    if (/^\s*select/i.test(text)) return stmt.all(...bound) as T[];
    stmt.run(...bound);
    return [] as T[];
  };
}

// Kept in step with TeamDO.ensureReady's own DDL by hand, the same way
// team-agents.test.ts / agent-naming.test.ts already do.
const DDL = `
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
  )`;

let db: DatabaseSync;
let sql: SqlTaggedTemplate;

function doc(overrides: Partial<KnowledgeDocRow> = {}): KnowledgeDocRow {
  return {
    id: "doc1",
    agent_name: "support",
    title: "Refund policy",
    source_kind: "text",
    source_ref: null,
    body: "We refund within 30 days of purchase.",
    char_count: 37,
    chunk_count: 1,
    created_by: "user_1",
    created_at: "2026-09-15T10:00:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  db.exec(DDL);
  sql = fakeSql(db);
});

describe("insert and read", () => {
  it("round-trips a document", () => {
    insertKnowledgeDoc(sql, doc());
    const row = getKnowledgeDoc(sql, "support", "doc1");
    expect(row?.title).toBe("Refund policy");
    expect(row?.body).toContain("30 days");
  });

  it("counts per agent, not per team", () => {
    insertKnowledgeDoc(sql, doc({ id: "a" }));
    insertKnowledgeDoc(sql, doc({ id: "b" }));
    insertKnowledgeDoc(sql, doc({ id: "c", agent_name: "sales" }));
    expect(countKnowledgeDocs(sql, "support")).toBe(2);
    expect(countKnowledgeDocs(sql, "sales")).toBe(1);
    expect(countKnowledgeDocs(sql, "nobody")).toBe(0);
  });

  it("lists newest first", () => {
    insertKnowledgeDoc(sql, doc({ id: "old", created_at: "2026-09-01T00:00:00.000Z" }));
    insertKnowledgeDoc(sql, doc({ id: "new", created_at: "2026-09-14T00:00:00.000Z" }));
    expect(listKnowledgeDocs(sql, "support").map((d) => d.id)).toEqual(["new", "old"]);
  });

  // A list of fifty 200 KB documents is 10 MB across the RPC boundary if the
  // body comes back; the preview is cut in SQL for that reason.
  it("returns a bounded preview and never the whole body", () => {
    insertKnowledgeDoc(sql, doc({ body: "z".repeat(50_000) }));
    const [row] = listKnowledgeDocs(sql, "support");
    expect(row.preview).toHaveLength(PREVIEW_CHARS);
    expect(row).not.toHaveProperty("body");
  });
});

describe("agent scoping", () => {
  // The id alone is unique, so scoping reads by agent name looks redundant.
  // It is not: it is what stops a route that resolved one agent reaching a
  // document belonging to another agent on the same team via a pasted id.
  it("will not read another agent's document by id", () => {
    insertKnowledgeDoc(sql, doc({ id: "secret", agent_name: "sales" }));
    expect(getKnowledgeDoc(sql, "support", "secret")).toBeNull();
  });

  it("will not delete another agent's document by id", () => {
    insertKnowledgeDoc(sql, doc({ id: "secret", agent_name: "sales" }));
    deleteKnowledgeDoc(sql, "support", "secret");
    expect(getKnowledgeDoc(sql, "sales", "secret")).not.toBeNull();
  });
});

describe("teardown helpers", () => {
  // The chunk count is the only way to rebuild a document's vector ids -
  // Vectorize has no delete-by-filter - so the teardown path has to read it
  // before the rows go.
  it("hands back every document's id and chunk count", () => {
    insertKnowledgeDoc(sql, doc({ id: "a", chunk_count: 3 }));
    insertKnowledgeDoc(sql, doc({ id: "b", chunk_count: 7 }));
    insertKnowledgeDoc(sql, doc({ id: "c", agent_name: "sales", chunk_count: 1 }));
    const refs = knowledgeDocRefs(sql, "support");
    expect(refs).toEqual([
      { id: "a", chunk_count: 3 },
      { id: "b", chunk_count: 7 },
    ]);
  });

  it("names every agent on the team that has any knowledge", () => {
    insertKnowledgeDoc(sql, doc({ id: "a" }));
    insertKnowledgeDoc(sql, doc({ id: "b" }));
    insertKnowledgeDoc(sql, doc({ id: "c", agent_name: "sales" }));
    expect(agentsWithKnowledge(sql).sort()).toEqual(["sales", "support"]);
  });

  it("reports nothing for a team that has ingested nothing", () => {
    expect(agentsWithKnowledge(sql)).toEqual([]);
    expect(knowledgeDocRefs(sql, "support")).toEqual([]);
  });
});

describe("export paging", () => {
  // The one query that returns bodies. Paged because an unpaged version is
  // 10 MB in a single RPC payload for one maxed-out agent.
  it("returns the body, unlike every other read here", () => {
    insertKnowledgeDoc(sql, doc({ body: "the whole thing" }));
    const [row] = exportKnowledgeDocs(sql, "support", 10, 0);
    expect(row.body).toBe("the whole thing");
  });

  it("walks the table in oldest-first order without repeating or skipping", () => {
    for (let i = 0; i < 7; i++) {
      insertKnowledgeDoc(
        sql,
        doc({ id: `d${i}`, created_at: `2026-09-1${i}T00:00:00.000Z` }),
      );
    }
    const seen: string[] = [];
    for (let offset = 0; ; offset += 3) {
      const page = exportKnowledgeDocs(sql, "support", 3, offset);
      seen.push(...page.map((r) => r.id));
      if (page.length < 3) break;
    }
    expect(seen).toEqual(["d0", "d1", "d2", "d3", "d4", "d5", "d6"]);
  });

  it("never pages into another agent's documents", () => {
    insertKnowledgeDoc(sql, doc({ id: "mine" }));
    insertKnowledgeDoc(sql, doc({ id: "theirs", agent_name: "sales" }));
    const page = exportKnowledgeDocs(sql, "support", 50, 0);
    expect(page.map((r) => r.id)).toEqual(["mine"]);
  });
});
