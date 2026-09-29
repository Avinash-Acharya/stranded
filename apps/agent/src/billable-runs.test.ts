import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  accruedCents,
  BUILDER_SENTINEL,
  billingMonth,
  getBillableUsage,
  INCLUDED_RUNS_PER_MONTH,
  PRICE_PER_ACTIVE_END_USER_CENTS,
  PRICE_PER_RUN_CENTS,
  recordBillableRun,
  summariseBillableRuns,
  takeOperatorRun,
  withinCredit,
} from "./billable-runs";
import type { SqlTaggedTemplate } from "./team-agents";

// The arithmetic an invoice is computed from, against real embedded SQLite -
// same fake-`this.sql` idiom as allowance.test.ts and run-outcomes.test.ts.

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
    if (/^\s*select/i.test(text)) return stmt.all(...bound) as T[];
    stmt.run(...bound);
    return [] as T[];
  };
}

function freshDb(): { sql: SqlTaggedTemplate } {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE billable_run (
      month       TEXT NOT NULL,
      end_user_id TEXT NOT NULL,
      runs        INTEGER NOT NULL,
      first_at    INTEGER NOT NULL,
      last_at     INTEGER NOT NULL,
      PRIMARY KEY (month, end_user_id)
    );
    CREATE TABLE member_end_user (end_user_id TEXT PRIMARY KEY);
  `);
  return { sql: fakeSql(db) };
}

const JAN = Date.UTC(2026, 0, 15, 12);
const FEB = Date.UTC(2026, 1, 15, 12);

describe("billingMonth", () => {
  it("zero-pads so October and January cannot collide", () => {
    expect(billingMonth(Date.UTC(2026, 9, 1))).toBe("2026-10");
    expect(billingMonth(Date.UTC(2026, 0, 1))).toBe("2026-01");
  });

  it("uses UTC, so a run near midnight lands in one month for everybody", () => {
    // 23:30 on 31 Jan UTC is already February for anyone an hour ahead. The
    // bill must not depend on which edge answered the request.
    expect(billingMonth(Date.UTC(2026, 0, 31, 23, 30))).toBe("2026-01");
  });
});

describe("org members as customers", () => {
  it("bills a member's runs as the builder's own, including runs from before they were marked", () => {
    const { sql } = freshDb();
    recordBillableRun(sql, "eu_owner", JAN);
    recordBillableRun(sql, "eu_owner", JAN);
    recordBillableRun(sql, "eu_stranger", JAN);
    recordBillableRun(sql, null, JAN);
    sql`INSERT INTO member_end_user (end_user_id) VALUES (${"eu_owner"})`;
    const usage = getBillableUsage(sql, "2026-01");
    expect(usage).toEqual({ month: "2026-01", runs: 4, builderRuns: 3, activeEndUsers: 1 });
  });
});

describe("recordBillableRun", () => {
  it("accumulates one row per person per month rather than a row per run", () => {
    const { sql } = freshDb();
    for (let i = 0; i < 5; i++) recordBillableRun(sql, "user_a", JAN);
    const usage = getBillableUsage(sql, "2026-01");
    expect(usage.runs).toBe(5);
    expect(usage.activeEndUsers).toBe(1);
  });

  it("counts distinct customers, which a total alone could never recover", () => {
    const { sql } = freshDb();
    recordBillableRun(sql, "user_a", JAN);
    recordBillableRun(sql, "user_a", JAN);
    recordBillableRun(sql, "user_b", JAN);
    const usage = getBillableUsage(sql, "2026-01");
    expect(usage.runs).toBe(3);
    expect(usage.activeEndUsers).toBe(2);
  });

  it("keeps the builder's own runs out of the active-customer count", () => {
    const { sql } = freshDb();
    recordBillableRun(sql, null, JAN);
    recordBillableRun(sql, null, JAN);
    recordBillableRun(sql, "user_a", JAN);
    const usage = getBillableUsage(sql, "2026-01");
    expect(usage.runs).toBe(3);
    expect(usage.builderRuns).toBe(2);
    // The whole point of the audit that produced this table: a builder using
    // the harness for their own team has zero customers and is still using it.
    expect(usage.activeEndUsers).toBe(1);
  });

  it("gives the builder ONE row, not one per turn", () => {
    // The SQLite NULL-in-a-primary-key trap this file's sentinel exists to
    // dodge. If `null` reached the column, every turn would insert afresh and
    // `builderRuns` would still be right while the row count exploded.
    const { sql } = freshDb();
    for (let i = 0; i < 4; i++) recordBillableRun(sql, null, JAN);
    const rows = sql<{ n: number }>`SELECT COUNT(*) AS n FROM billable_run`;
    expect(rows[0]?.n).toBe(1);
    expect(getBillableUsage(sql, "2026-01").builderRuns).toBe(4);
  });

  it("starts a new month at zero with nothing to reset", () => {
    const { sql } = freshDb();
    recordBillableRun(sql, "user_a", JAN);
    recordBillableRun(sql, "user_b", JAN);
    recordBillableRun(sql, "user_a", FEB);
    expect(getBillableUsage(sql, "2026-01").activeEndUsers).toBe(2);
    expect(getBillableUsage(sql, "2026-02").activeEndUsers).toBe(1);
    // January survives February, because the rows are the evidence behind an
    // invoice that may still be disputed.
    expect(getBillableUsage(sql, "2026-01").runs).toBe(2);
  });

  it("answers zero for a month nobody used, rather than throwing", () => {
    const { sql } = freshDb();
    const usage = getBillableUsage(sql, "2026-07");
    expect(usage).toEqual({ month: "2026-07", runs: 0, builderRuns: 0, activeEndUsers: 0 });
  });
});

describe("summariseBillableRuns", () => {
  it("treats the sentinel as the builder and everything else as a customer", () => {
    const usage = summariseBillableRuns(
      [
        { end_user_id: BUILDER_SENTINEL, runs: 10 },
        { end_user_id: "user_a", runs: 3 },
        { end_user_id: "user_b", runs: 1 },
      ],
      "2026-03",
    );
    expect(usage).toEqual({ month: "2026-03", runs: 14, builderRuns: 10, activeEndUsers: 2 });
  });
});

describe("the spend gate", () => {
  const usage = (runs: number, activeEndUsers: number) => ({
    month: "2026-09",
    runs,
    builderRuns: 0,
    activeEndUsers,
  });

  it("accrues nothing for a team inside the included runs with no customers", () => {
    // The overwhelmingly common team, and the one the gate must never touch:
    // a builder trying the product out. Zero against zero has to pass, which
    // is why `withinCredit` compares with <= rather than <.
    expect(accruedCents(usage(INCLUDED_RUNS_PER_MONTH, 0))).toBe(0);
    expect(withinCredit(usage(INCLUDED_RUNS_PER_MONTH, 0), 0)).toBe(true);
  });

  it("accrues per active customer and per run past the tranche", () => {
    expect(accruedCents(usage(INCLUDED_RUNS_PER_MONTH + 300, 2))).toBe(
      2 * PRICE_PER_ACTIVE_END_USER_CENTS + 300 * PRICE_PER_RUN_CENTS,
    );
  });

  it("gives a team with no balance nothing beyond the free runs", () => {
    // No free credit (23 Sep 2026): with nothing topped up, the included runs
    // are free and the first customer needs a balance.
    expect(withinCredit(usage(INCLUDED_RUNS_PER_MONTH, 0), 0)).toBe(true);
    expect(withinCredit(usage(0, 1), 0)).toBe(false);
    expect(withinCredit(usage(0, 2), 500)).toBe(true);
  });

  it("refuses once the month has cost more than the credit", () => {
    expect(withinCredit(usage(0, 6), 1_000)).toBe(false);
  });

  it("is never fooled by a negative balance pushed as credit", () => {
    // A charge is never refused at the ledger, so a wallet CAN be negative.
    // TeamDO clamps on the way in, but the arithmetic must not depend on that
    // - a negative credit is refused here too.
    expect(withinCredit(usage(0, 1), -5_000)).toBe(false);
  });
});

describe("takeOperatorRun", () => {
  it("allows up to the cap per UTC day, then refuses until the day changes", () => {
    const db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE operator_run (day TEXT PRIMARY KEY, runs INTEGER NOT NULL)");
    const sql = fakeSql(db);
    const day1 = Date.UTC(2026, 8, 29, 10);
    expect(takeOperatorRun(sql, day1, 2)).toBe(true);
    expect(takeOperatorRun(sql, day1, 2)).toBe(true);
    expect(takeOperatorRun(sql, day1, 2)).toBe(false);
    expect(takeOperatorRun(sql, day1 + 24 * 3600_000, 2)).toBe(true);
  });
});
