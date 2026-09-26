import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { SqlTaggedTemplate } from "./team-agents";
import {
  consumeRun,
  dropAgentAllowances,
  isLowBalance,
  listAllowanceHolders,
  lowBalanceThreshold,
  pruneAllowances,
  readBalance,
  recordGrant,
  refundRun,
  revokeAllowances,
  runWasBillable,
  summariseAllowance,
  type AllowanceGrant,
} from "./allowance";

// The arithmetic that decides whether a paying customer may speak to an
// agent, run against real embedded SQLite rather than a mocked Durable
// Object - same fake-`this.sql` idiom as run-outcomes.test.ts.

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
    if (/^\s*select/i.test(text)) {
      return stmt.all(...bound) as T[];
    }
    stmt.run(...bound);
    return [] as T[];
  };
}

// Same DDL as team.ts's ensureReady(), kept literally in sync there rather
// than shared as a string constant - tagged templates bind values, they do
// not splice SQL.
function makeSql(): SqlTaggedTemplate {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE end_user_allowance (
      grant_key   TEXT PRIMARY KEY,
      end_user_id TEXT NOT NULL,
      agent_name  TEXT NOT NULL,
      plan_name   TEXT,
      runs        INTEGER NOT NULL,
      used        INTEGER NOT NULL DEFAULT 0,
      expires_at  INTEGER,
      created_at  INTEGER NOT NULL
    )
  `);
  return fakeSql(db);
}

const NOW = Date.parse("2026-09-17T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const WHO = { endUserId: "u1", agentName: "triage" };

function grant(overrides: Partial<AllowanceGrant> = {}): AllowanceGrant {
  return {
    grantKey: "stripe:sub:sub_1:1756000000000",
    endUserId: "u1",
    agentName: "triage",
    planName: "Starter",
    runs: 100,
    expiresAt: NOW + 14 * DAY,
    ...overrides,
  };
}

describe("recording a grant", () => {
  it("makes runs available", () => {
    const sql = makeSql();
    expect(recordGrant(sql, grant(), NOW)).toBe(true);
    expect(readBalance(sql, WHO, NOW).remaining).toBe(100);
  });

  // Stripe retries a delivery for three days. The same payment arriving twice
  // must not be two months, and the primary key rather than a remembered
  // check is what guarantees it.
  it("is a no-op the second time the same grant arrives", () => {
    const sql = makeSql();
    recordGrant(sql, grant(), NOW);
    expect(recordGrant(sql, grant(), NOW)).toBe(false);
    expect(readBalance(sql, WHO, NOW).granted).toBe(100);
  });

  it("stacks two different grants", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "a" }), NOW);
    recordGrant(sql, grant({ grantKey: "b", runs: 50 }), NOW);
    expect(readBalance(sql, WHO, NOW).remaining).toBe(150);
  });

  it("refuses a grant of nothing rather than storing an unspendable row", () => {
    const sql = makeSql();
    expect(recordGrant(sql, grant({ runs: 0 }), NOW)).toBe(false);
    expect(recordGrant(sql, grant({ runs: -5 }), NOW)).toBe(false);
    expect(readBalance(sql, WHO, NOW).granted).toBe(0);
  });

  it("keeps one customer's runs away from another's", () => {
    const sql = makeSql();
    recordGrant(sql, grant(), NOW);
    expect(readBalance(sql, { endUserId: "u2", agentName: "triage" }, NOW).remaining).toBe(0);
    expect(readBalance(sql, { endUserId: "u1", agentName: "billing" }, NOW).remaining).toBe(0);
  });
});

describe("the balance", () => {
  // This is how a monthly plan "resets" with no cron and nothing resetting
  // it: last month's grant stops counting, and its spent runs leave the sum
  // along with it.
  it("stops counting an expired grant, used runs and all", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "last-month", expiresAt: NOW - DAY }), NOW - 30 * DAY);
    consumeRun(sql, WHO, NOW - 20 * DAY);
    const balance = readBalance(sql, WHO, NOW);
    expect(balance.granted).toBe(0);
    expect(balance.used).toBe(0);
    expect(balance.remaining).toBe(0);
  });

  it("counts a grant that never expires", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ expiresAt: null }), NOW);
    expect(readBalance(sql, WHO, NOW + 365 * DAY).remaining).toBe(100);
  });

  it("reports the soonest expiry as the reset date", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "a", expiresAt: NOW + 30 * DAY }), NOW);
    recordGrant(sql, grant({ grantKey: "b", expiresAt: NOW + 5 * DAY }), NOW);
    expect(readBalance(sql, WHO, NOW).resetsAt).toBe(NOW + 5 * DAY);
  });

  // A month already spent to zero expiring tonight is not a refill anybody is
  // waiting for, and showing it as one promises something no payment will
  // cause.
  it("ignores a spent grant when picking the reset date", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "spent", runs: 1, expiresAt: NOW + DAY }), NOW);
    recordGrant(sql, grant({ grantKey: "live", runs: 5, expiresAt: NOW + 20 * DAY }), NOW);
    consumeRun(sql, WHO, NOW); // drains "spent" - it expires soonest
    expect(readBalance(sql, WHO, NOW).resetsAt).toBe(NOW + 20 * DAY);
  });

  // "Your month ran out" and "you have not started" are a renewal prompt and
  // a pricing page. A zero balance alone cannot tell them apart.
  it("remembers that an expired customer once had something", () => {
    const sql = makeSql();
    expect(readBalance(sql, WHO, NOW).everGranted).toBe(false);
    recordGrant(sql, grant({ expiresAt: NOW - DAY }), NOW - 30 * DAY);
    const balance = readBalance(sql, WHO, NOW);
    expect(balance.remaining).toBe(0);
    expect(balance.everGranted).toBe(true);
  });
});

describe("taking a run", () => {
  it("subtracts one and says which grant it came from", () => {
    const sql = makeSql();
    recordGrant(sql, grant(), NOW);
    const taken = consumeRun(sql, WHO, NOW);
    expect(taken.allowed).toBe(true);
    expect(taken.grantKey).toBe("stripe:sub:sub_1:1756000000000");
    expect(taken.remaining).toBe(99);
    expect(readBalance(sql, WHO, NOW).used).toBe(1);
  });

  it("refuses once the allowance is gone, and keeps refusing", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ runs: 2 }), NOW);
    expect(consumeRun(sql, WHO, NOW).allowed).toBe(true);
    expect(consumeRun(sql, WHO, NOW).allowed).toBe(true);
    const third = consumeRun(sql, WHO, NOW);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
    expect(readBalance(sql, WHO, NOW).used).toBe(2);
  });

  it("refuses somebody who has never paid, and says so", () => {
    const sql = makeSql();
    const taken = consumeRun(sql, WHO, NOW);
    expect(taken.allowed).toBe(false);
    expect(taken.everGranted).toBe(false);
  });

  it("will not spend an expired grant", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ expiresAt: NOW - 1 }), NOW - DAY);
    expect(consumeRun(sql, WHO, NOW).allowed).toBe(false);
  });

  // The perishable one first. Spending the prepaid pack while a paid month
  // ticks away unused is the wrong way round for the customer every time.
  it("drains the soonest-expiring grant before one that never expires", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "pack", runs: 10, expiresAt: null }), NOW);
    recordGrant(sql, grant({ grantKey: "month", runs: 2, expiresAt: NOW + 5 * DAY }), NOW);
    expect(consumeRun(sql, WHO, NOW).grantKey).toBe("month");
    expect(consumeRun(sql, WHO, NOW).grantKey).toBe("month");
    expect(consumeRun(sql, WHO, NOW).grantKey).toBe("pack");
  });

  it("moves on to the next grant when the soonest one is drained", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "soon", runs: 1, expiresAt: NOW + DAY }), NOW);
    recordGrant(sql, grant({ grantKey: "later", runs: 1, expiresAt: NOW + 10 * DAY }), NOW);
    expect(consumeRun(sql, WHO, NOW).grantKey).toBe("soon");
    expect(consumeRun(sql, WHO, NOW).grantKey).toBe("later");
    expect(consumeRun(sql, WHO, NOW).allowed).toBe(false);
  });
});

describe("refunding a failed turn", () => {
  it("puts the run back into the grant it came from", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ runs: 3 }), NOW);
    const taken = consumeRun(sql, WHO, NOW);
    refundRun(sql, taken.grantKey!);
    expect(readBalance(sql, WHO, NOW).remaining).toBe(3);
  });

  // A duplicated refund must not manufacture runs out of a grant that was
  // never spent.
  it("cannot push a grant below zero used", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ runs: 3 }), NOW);
    const taken = consumeRun(sql, WHO, NOW);
    refundRun(sql, taken.grantKey!);
    refundRun(sql, taken.grantKey!);
    refundRun(sql, taken.grantKey!);
    expect(readBalance(sql, WHO, NOW).used).toBe(0);
    expect(readBalance(sql, WHO, NOW).remaining).toBe(3);
  });

  it("does nothing for a grant key that does not exist", () => {
    const sql = makeSql();
    recordGrant(sql, grant(), NOW);
    refundRun(sql, "not-a-grant");
    expect(readBalance(sql, WHO, NOW).remaining).toBe(100);
  });
});

describe("pruning", () => {
  it("drops long-expired grants and keeps live ones", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "ancient", expiresAt: NOW - 200 * DAY }), NOW - 230 * DAY);
    recordGrant(sql, grant({ grantKey: "recent", expiresAt: NOW - 10 * DAY }), NOW - 40 * DAY);
    recordGrant(sql, grant({ grantKey: "live", expiresAt: NOW + 10 * DAY }), NOW);
    recordGrant(sql, grant({ grantKey: "forever", expiresAt: null }), NOW);
    expect(pruneAllowances(sql, NOW)).toBe(1);
    expect(readBalance(sql, WHO, NOW).remaining).toBe(200);
    // The recently-expired one is still there to answer "where did my runs
    // go", and the never-expiring pack is never a candidate at all.
    expect(readBalance(sql, WHO, NOW).everGranted).toBe(true);
  });
});

describe("the dashboard summary", () => {
  it("names the tiers behind a stacked balance, soonest first", () => {
    const sql = makeSql();
    recordGrant(
      sql,
      grant({ grantKey: "pack", planName: "Top-up 500", runs: 500, expiresAt: null }),
      NOW,
    );
    recordGrant(
      sql,
      grant({ grantKey: "month", planName: "Starter", runs: 100, expiresAt: NOW + 5 * DAY }),
      NOW,
    );
    const summary = summariseAllowance(sql, WHO, NOW);
    expect(summary.remaining).toBe(600);
    expect(summary.planNames).toEqual(["Starter", "Top-up 500"]);
  });

  it("does not repeat a tier name across two months of it", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "m1", planName: "Starter", expiresAt: NOW + 2 * DAY }), NOW);
    recordGrant(sql, grant({ grantKey: "m2", planName: "Starter", expiresAt: NOW + 32 * DAY }), NOW);
    expect(summariseAllowance(sql, WHO, NOW).planNames).toEqual(["Starter"]);
  });
});

describe("deleting an agent", () => {
  // A builder recreating an agent under a deleted one's name is shipping a
  // different product. Somebody's leftover runs are not runs they bought for
  // it.
  it("takes that agent's balances with it and leaves the others alone", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "a", agentName: "triage" }), NOW);
    recordGrant(sql, grant({ grantKey: "b", agentName: "billing" }), NOW);
    dropAgentAllowances(sql, "triage");
    expect(readBalance(sql, WHO, NOW).everGranted).toBe(false);
    expect(readBalance(sql, { endUserId: "u1", agentName: "billing" }, NOW).remaining).toBe(100);
  });
});

describe("when a balance counts as low", () => {
  it("warns at a fifth of a large allowance", () => {
    expect(lowBalanceThreshold(100)).toBe(20);
    expect(isLowBalance(21, 100)).toBe(false);
    expect(isLowBalance(20, 100)).toBe(true);
  });

  // A fifth of twenty is four, and four runs is not enough notice to do
  // anything about it. The floor is the part of this rule that earns its keep.
  it("floors the warning at five runs on a small allowance", () => {
    expect(lowBalanceThreshold(20)).toBe(5);
    expect(lowBalanceThreshold(10)).toBe(5);
    expect(isLowBalance(5, 10)).toBe(true);
    expect(isLowBalance(6, 10)).toBe(false);
  });

  // A three-run plan cannot warn at five, or it is "low" from the moment it
  // is bought and the warning means nothing.
  it("never warns above what was granted", () => {
    expect(lowBalanceThreshold(3)).toBe(3);
    expect(isLowBalance(3, 3)).toBe(true);
  });

  // Zero is not a warning, it is the refusal, and it has its own words in the
  // conversation. A banner repeating them would be the same sentence twice.
  it("is false at zero", () => {
    expect(isLowBalance(0, 100)).toBe(false);
    expect(isLowBalance(0, 0)).toBe(false);
  });

  it("is false for somebody who was granted nothing", () => {
    expect(lowBalanceThreshold(0)).toBe(0);
    expect(isLowBalance(5, 0)).toBe(false);
  });
});

describe("what a consumed run reports back", () => {
  // The frame that drives the top-up banner carries both numbers, because
  // "five left" is most of a ten-run plan and almost none of a thousand-run
  // one.
  it("carries the granted total alongside what is left", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ runs: 10 }), NOW);
    const taken = consumeRun(sql, WHO, NOW);
    expect(taken.granted).toBe(10);
    expect(taken.remaining).toBe(9);
    expect(isLowBalance(taken.remaining, taken.granted)).toBe(false);
  });

  it("reports the granted total even on a refusal", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ runs: 1 }), NOW);
    consumeRun(sql, WHO, NOW);
    const refused = consumeRun(sql, WHO, NOW);
    expect(refused.allowed).toBe(false);
    expect(refused.granted).toBe(1);
    expect(refused.remaining).toBe(0);
  });

  // The whole point of the warning: it has to fire while there is still time
  // to act on it, not on the turn that runs out.
  it("crosses into low before it hits zero", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ runs: 8 }), NOW);
    const seen: boolean[] = [];
    for (let i = 0; i < 8; i++) {
      const taken = consumeRun(sql, WHO, NOW);
      seen.push(isLowBalance(taken.remaining, taken.granted));
    }
    // Threshold on 8 runs is 5, so the warning starts once 5 are left (the
    // third turn) and stops at zero (the eighth).
    expect(seen).toEqual([false, false, true, true, true, true, true, false]);
  });
});

// THE BUILDER'S SIDE OF THE METER. One question about every customer at once,
// and the number beside somebody's name has to be the number that person sees
// on their own dashboard - so these assert against `readBalance` wherever the
// two could disagree.
describe("listing who holds runs", () => {
  it("is empty for an agent nobody has bought", () => {
    const sql = makeSql();
    expect(listAllowanceHolders(sql, "triage", NOW)).toEqual([]);
  });

  it("gives one row per customer, not one per grant", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "g1", endUserId: "u1", runs: 100 }), NOW);
    recordGrant(
      sql,
      grant({ grantKey: "g2", endUserId: "u1", runs: 500, planName: "Pack", expiresAt: null }),
      NOW,
    );
    recordGrant(sql, grant({ grantKey: "g3", endUserId: "u2", runs: 50 }), NOW);

    const holders = listAllowanceHolders(sql, "triage", NOW);
    expect(holders).toHaveLength(2);
    const u1 = holders.find((h) => h.endUserId === "u1")!;
    expect(u1.granted).toBe(600);
    expect(u1.planNames).toEqual(["Starter", "Pack"]);
  });

  it("agrees with readBalance for every customer it lists", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "g1", endUserId: "u1", runs: 10 }), NOW);
    recordGrant(sql, grant({ grantKey: "g2", endUserId: "u1", runs: 20, expiresAt: null }), NOW);
    recordGrant(sql, grant({ grantKey: "g3", endUserId: "u2", runs: 7 }), NOW);
    for (let i = 0; i < 12; i++) consumeRun(sql, { endUserId: "u1", agentName: "triage" }, NOW);
    consumeRun(sql, { endUserId: "u2", agentName: "triage" }, NOW);

    for (const holder of listAllowanceHolders(sql, "triage", NOW)) {
      const direct = readBalance(sql, { endUserId: holder.endUserId, agentName: "triage" }, NOW);
      expect(holder.granted).toBe(direct.granted);
      expect(holder.used).toBe(direct.used);
      expect(holder.remaining).toBe(direct.remaining);
      expect(holder.resetsAt).toBe(direct.resetsAt);
    }
  });

  // A lapsed customer is not a customer with runs. They still exist in D1's
  // ledger, which is what puts them on the builder's page as "Lapsed" - see
  // web's customers.ts - but the meter has nothing live to report.
  it("leaves out a customer whose every grant has expired", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "g1", endUserId: "u1", expiresAt: NOW - DAY }), NOW - 2 * DAY);
    recordGrant(sql, grant({ grantKey: "g2", endUserId: "u2" }), NOW);
    expect(listAllowanceHolders(sql, "triage", NOW).map((h) => h.endUserId)).toEqual(["u2"]);
  });

  // The builder's list is per agent, and a team sells more than one.
  it("never leaks another agent's customers", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "g1", endUserId: "u1", agentName: "triage" }), NOW);
    recordGrant(sql, grant({ grantKey: "g2", endUserId: "u2", agentName: "billing" }), NOW);
    expect(listAllowanceHolders(sql, "triage", NOW).map((h) => h.endUserId)).toEqual(["u1"]);
  });

  // Same rule `readBalance` applies: a month already spent to zero expiring
  // tonight is not a renewal anybody is waiting for.
  it("ignores a spent grant when saying when things reset", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "g1", runs: 2, expiresAt: NOW + DAY }), NOW);
    recordGrant(sql, grant({ grantKey: "g2", runs: 5, expiresAt: NOW + 10 * DAY }), NOW);
    for (let i = 0; i < 2; i++) consumeRun(sql, WHO, NOW);
    expect(listAllowanceHolders(sql, "triage", NOW)[0]!.resetsAt).toBe(NOW + 10 * DAY);
  });
});

// WHAT COUNTS AS A RUN (23 Sep 2026: every answered turn). The rule a
// customer is charged under, kept honest here because the turn lifecycle it
// runs inside has no test.
describe("runWasBillable", () => {
  it("charges every completed turn, words or tools", () => {
    expect(runWasBillable("completed")).toBe(true);
  });

  it("never charges for our own failure", () => {
    expect(runWasBillable("error")).toBe(false);
  });

  it("charges an abort, because the model call was already paid for", () => {
    expect(runWasBillable("aborted")).toBe(true);
  });
});

describe("revoking after a refund", () => {
  it("leaves one customer nothing on that agent and touches nobody else", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "a" }), NOW);
    recordGrant(sql, grant({ grantKey: "b", runs: 50, expiresAt: null }), NOW);
    recordGrant(sql, grant({ grantKey: "c", endUserId: "u2" }), NOW);
    recordGrant(sql, grant({ grantKey: "d", agentName: "other" }), NOW);
    revokeAllowances(sql, "u1", "triage");
    expect(readBalance(sql, WHO, NOW)).toMatchObject({ granted: 150, remaining: 0 });
    expect(readBalance(sql, { endUserId: "u2", agentName: "triage" }, NOW).remaining).toBe(100);
    expect(readBalance(sql, { endUserId: "u1", agentName: "other" }, NOW).remaining).toBe(100);
  });

  // A refund's delivery is retried for days; the retry must not take a pack
  // bought after the refund happened.
  it("spares a grant recorded after the refund", () => {
    const sql = makeSql();
    recordGrant(sql, grant({ grantKey: "old" }), NOW);
    recordGrant(sql, grant({ grantKey: "new", runs: 50 }), NOW + DAY);
    revokeAllowances(sql, "u1", "triage", NOW + 1000);
    expect(readBalance(sql, WHO, NOW + DAY).remaining).toBe(50);
  });
});
