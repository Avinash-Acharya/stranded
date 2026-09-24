import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { abandonedOrgsQuery } from "./abandoned-orgs";

// The query is the whole D1 half of the rule, so it runs against real SQLite
// with just the columns it reads.
describe("abandonedOrgsQuery", () => {
  it("picks only old, unpublished orgs whose members have not been back", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE organization (id TEXT, created_at INTEGER);
      CREATE TABLE member (organization_id TEXT, user_id TEXT, role TEXT);
      CREATE TABLE session (user_id TEXT, updated_at INTEGER);
      CREATE TABLE agent_listing (organization_id TEXT);
    `);
    const cutoff = 1_000;
    const org = (id: string, created: number, owner: string) => {
      db.prepare("INSERT INTO organization VALUES (?, ?)").run(id, created);
      db.prepare("INSERT INTO member VALUES (?, ?, 'owner')").run(id, owner);
    };
    org("abandoned", 10, "u1");
    db.prepare("INSERT INTO session VALUES ('u1', 500)").run(); // last seen before cutoff
    org("too-new", 2_000, "u2");
    org("published", 10, "u3");
    db.prepare("INSERT INTO agent_listing VALUES ('published')").run();
    org("active", 10, "u4");
    db.prepare("INSERT INTO session VALUES ('u4', 1_500)").run();
    org("teammate-active", 10, "u5");
    db.prepare("INSERT INTO member VALUES ('teammate-active', 'u6', 'member')").run();
    db.prepare("INSERT INTO session VALUES ('u6', 1_500)").run();

    const { sql, params } = abandonedOrgsQuery(cutoff);
    const rows = db.prepare(sql.replaceAll("?1", "?")).all(...params, ...params) as { id: string; owner: string }[];
    expect(rows).toEqual([{ id: "abandoned", owner: "u1" }]);
  });
});
