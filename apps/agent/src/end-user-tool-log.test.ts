import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  listEndUserToolCalls,
  recordEndUserToolCall,
  toToolCallEntries,
  TOOL_LOG_RETENTION_DAYS,
} from "./end-user-tool-log";

// Against real embedded SQLite, the same harness the other TeamDO tables use:
// the retention delete and the per-person scope are both SQL, and a fake that
// answered them in JavaScript would be testing the fake.

function db() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE end_user_tool_call (
      id TEXT PRIMARY KEY, end_user_id TEXT NOT NULL, agent_name TEXT NOT NULL,
      tool_name TEXT NOT NULL, ok INTEGER NOT NULL, at INTEGER NOT NULL
    )
  `);
  const sql = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.raw.join("?");
    const stmt = sqlite.prepare(text);
    const params = values as never[];
    return text.trimStart().toUpperCase().startsWith("SELECT")
      ? (stmt.all(...params) as never[])
      : (stmt.run(...params), [] as never[]);
  };
  return sql as never;
}

const DAY = 24 * 60 * 60 * 1000;

describe("the customer's tool-call log", () => {
  it("shows one person their own calls and nobody else's", () => {
    // The whole tenant boundary of this table. A predicate standing between
    // one customer and another's history is the thing that must not slip.
    const sql = db();
    recordEndUserToolCall(sql, { endUserId: "eu_a", agentName: "mail", toolName: "read", ok: true });
    recordEndUserToolCall(sql, { endUserId: "eu_b", agentName: "mail", toolName: "read", ok: true });
    const mine = listEndUserToolCalls(sql, { endUserId: "eu_a" });
    expect(mine).toHaveLength(1);
    expect(mine[0]?.toolName).toBe("read");
  });

  it("records a refused call as well as a successful one", () => {
    // An agent that tried to reach a mailbox and was turned away is something
    // the owner of that mailbox should see.
    const sql = db();
    recordEndUserToolCall(sql, { endUserId: "eu_a", agentName: "m", toolName: "send", ok: false });
    expect(listEndUserToolCalls(sql, { endUserId: "eu_a" })[0]?.ok).toBe(false);
  });

  it("narrows to one agent when asked", () => {
    const sql = db();
    recordEndUserToolCall(sql, { endUserId: "eu_a", agentName: "mail", toolName: "read", ok: true });
    recordEndUserToolCall(sql, { endUserId: "eu_a", agentName: "docs", toolName: "find", ok: true });
    const only = listEndUserToolCalls(sql, { endUserId: "eu_a", agentName: "docs" });
    expect(only.map((c) => c.toolName)).toEqual(["find"]);
  });

  it("returns newest first", () => {
    const sql = db();
    const now = Date.now();
    recordEndUserToolCall(sql, { endUserId: "eu_a", agentName: "m", toolName: "old", ok: true }, now - 1000);
    recordEndUserToolCall(sql, { endUserId: "eu_a", agentName: "m", toolName: "new", ok: true }, now);
    expect(listEndUserToolCalls(sql, { endUserId: "eu_a" }).map((c) => c.toolName)).toEqual([
      "new",
      "old",
    ]);
  });

  it("prunes past the retention window on read, with no cron anywhere", () => {
    const sql = db();
    const now = Date.now();
    const stale = now - (TOOL_LOG_RETENTION_DAYS + 1) * DAY;
    recordEndUserToolCall(sql, { endUserId: "eu_a", agentName: "m", toolName: "ancient", ok: true }, stale);
    recordEndUserToolCall(sql, { endUserId: "eu_a", agentName: "m", toolName: "recent", ok: true }, now);
    const visible = listEndUserToolCalls(sql, { endUserId: "eu_a" }, now);
    expect(visible.map((c) => c.toolName)).toEqual(["recent"]);
    // And gone, not merely hidden - a second read cannot resurrect it.
    expect(listEndUserToolCalls(sql, { endUserId: "eu_a" }, stale).map((c) => c.toolName)).toEqual([
      "recent",
    ]);
  });

  it("carries no arguments and no results, by shape", () => {
    // The reason `activity_log` had to be emptied of a customer's turn text
    // applies identically here. The name says "it read my mail"; nothing says
    // what the mail was.
    const entries = toToolCallEntries([
      { id: "1", agent_name: "m", tool_name: "read_email", ok: 1, at: 0 },
    ]);
    expect(Object.keys(entries[0] ?? {}).sort()).toEqual([
      "agentName",
      "at",
      "id",
      "ok",
      "toolName",
    ]);
  });
});
