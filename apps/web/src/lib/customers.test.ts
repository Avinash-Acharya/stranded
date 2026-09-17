import { describe, expect, it } from "vitest";
import {
  buildCustomerRows,
  summariseCustomers,
  type CustomerLedgerRow,
  type CustomerMeterRow,
} from "./customers";

// The join between what was PAID (D1's ledger) and what is LEFT (the agent
// Worker's meter). Pure, so the arithmetic a builder reads their revenue off
// can be exercised without a database or a running Durable Object.

const NOW = new Date("2026-09-17T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

function event(overrides: Partial<CustomerLedgerRow> = {}): CustomerLedgerRow {
  return {
    endUserId: "u1",
    eventType: "granted",
    grantRuns: 100,
    expiresAt: new Date(NOW.getTime() + 14 * DAY),
    occurredAt: new Date(NOW.getTime() - DAY),
    planId: "plan_starter",
    ...overrides,
  };
}

function meter(overrides: Partial<CustomerMeterRow> = {}): CustomerMeterRow {
  return {
    endUserId: "u1",
    granted: 100,
    used: 10,
    remaining: 90,
    resetsAt: NOW.getTime() + 14 * DAY,
    planNames: ["Starter"],
    ...overrides,
  };
}

const PLANS = new Map([
  ["plan_starter", "Starter"],
  ["plan_gone", "Retired tier"],
]);

function build(ledger: CustomerLedgerRow[], meterRows: CustomerMeterRow[] = []) {
  return buildCustomerRows({ ledger, meter: meterRows, planNames: PLANS, now: NOW });
}

describe("one row per customer", () => {
  it("folds every event for a person into a single row", () => {
    const rows = build(
      [
        event({ occurredAt: new Date(NOW.getTime() - 60 * DAY) }),
        event({ eventType: "renewed", occurredAt: new Date(NOW.getTime() - 30 * DAY) }),
        event({ eventType: "renewed" }),
      ],
      [meter()],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.state).toBe("active");
  });

  it("dates `since` from the first grant, not the latest", () => {
    const first = new Date(NOW.getTime() - 60 * DAY);
    const rows = build([event({ occurredAt: first }), event({ eventType: "renewed" })], [meter()]);
    expect(rows[0]!.since).toBe(first.getTime());
    expect(rows[0]!.lastEventAt).toBe(NOW.getTime() - DAY);
  });
});

describe("what state somebody is in", () => {
  it("is active while a grant is live", () => {
    expect(build([event()], [meter()])[0]!.state).toBe("active");
  });

  // Nothing writes "expired" - a period simply ends, which is the same
  // property that makes a cron impossible on this side.
  it("is lapsed once every grant has expired", () => {
    const rows = build([event({ expiresAt: new Date(NOW.getTime() - DAY) })]);
    expect(rows[0]!.state).toBe("expired");
  });

  it("is cancelled when a revocation is the most recent thing", () => {
    const rows = build(
      [event(), event({ eventType: "revoked", occurredAt: NOW, grantRuns: null })],
      [meter()],
    );
    expect(rows[0]!.state).toBe("cancelled");
  });

  // A failed charge is a warning, never a cut-off: Stripe retries for days,
  // and the runs already paid for are still paid for.
  it("flags a failed payment without taking the runs away", () => {
    const rows = build(
      [event(), event({ eventType: "payment_failed", occurredAt: NOW, grantRuns: null })],
      [meter()],
    );
    expect(rows[0]!.state).toBe("payment_failed");
    expect(rows[0]!.remaining).toBe(90);
  });
});

describe("where the numbers come from", () => {
  // The meter is the store runs are actually subtracted from. If the two
  // disagree, the meter is right - and the builder must see what the customer
  // sees.
  it("prefers the meter over the ledger for what is left", () => {
    const rows = build([event({ grantRuns: 100 })], [meter({ granted: 600, used: 240, remaining: 360 })]);
    expect(rows[0]!.granted).toBe(600);
    expect(rows[0]!.used).toBe(240);
    expect(rows[0]!.remaining).toBe(360);
  });

  // The narrow real failure: the ledger committed and the push did not. The
  // page should say what was bought rather than nothing at all.
  it("falls back to the ledger when the meter has no row", () => {
    const rows = build([event({ grantRuns: 100 })]);
    expect(rows[0]!.granted).toBe(100);
    expect(rows[0]!.used).toBe(0);
    expect(rows[0]!.remaining).toBe(100);
  });

  it("counts only unexpired grants in that fallback", () => {
    const rows = build([
      event({ grantRuns: 100, expiresAt: new Date(NOW.getTime() - DAY) }),
      event({ grantRuns: 40, occurredAt: NOW }),
    ]);
    expect(rows[0]!.granted).toBe(40);
  });

  it("names the tier from the ledger when nothing is live", () => {
    const rows = build([event({ planId: "plan_gone", expiresAt: new Date(NOW.getTime() - DAY) })]);
    expect(rows[0]!.planNames).toEqual(["Retired tier"]);
  });

  it("names both tiers when somebody holds a plan and a pack", () => {
    const rows = build([event()], [meter({ planNames: ["Starter", "Top-up"] })]);
    expect(rows[0]!.planNames).toEqual(["Starter", "Top-up"]);
  });
});

describe("what never comes out of here", () => {
  // The privacy page promises a builder cannot export a customer as a
  // contact. The only identity on a row is the opaque per-team id, and this
  // test exists so that adding a name or an email has to be a deliberate act
  // that breaks a test with a reason written on it.
  it("carries no name, email or anything about what a customer did", () => {
    const row = build([event()], [meter()])[0]!;
    expect(Object.keys(row).sort()).toEqual(
      [
        "endUserId",
        "granted",
        "lastEventAt",
        "low",
        "planNames",
        "processorRef",
        "remaining",
        "resetsAt",
        "since",
        "state",
        "used",
      ].sort(),
    );
  });
});

describe("the order a builder reads it in", () => {
  it("puts a failed payment above everybody", () => {
    const rows = build(
      [
        event({ endUserId: "healthy" }),
        event({ endUserId: "broke" }),
        event({ endUserId: "broke", eventType: "payment_failed", occurredAt: NOW, grantRuns: null }),
      ],
      [meter({ endUserId: "healthy" }), meter({ endUserId: "broke" })],
    );
    expect(rows[0]!.endUserId).toBe("broke");
  });

  it("puts somebody out of runs above somebody merely low", () => {
    const rows = build(
      [event({ endUserId: "low" }), event({ endUserId: "out" })],
      [
        meter({ endUserId: "low", granted: 100, used: 95, remaining: 5 }),
        meter({ endUserId: "out", granted: 100, used: 100, remaining: 0 }),
      ],
    );
    expect(rows.map((r) => r.endUserId)).toEqual(["out", "low"]);
  });

  it("sinks lapsed customers below live ones", () => {
    const rows = build(
      [
        event({ endUserId: "gone", expiresAt: new Date(NOW.getTime() - DAY) }),
        event({ endUserId: "here" }),
      ],
      [meter({ endUserId: "here" })],
    );
    expect(rows.map((r) => r.endUserId)).toEqual(["here", "gone"]);
  });

  it("sorts healthy customers by who has least left", () => {
    const rows = build(
      [event({ endUserId: "a" }), event({ endUserId: "b" })],
      [
        meter({ endUserId: "a", granted: 1000, used: 100, remaining: 900 }),
        meter({ endUserId: "b", granted: 1000, used: 500, remaining: 500 }),
      ],
    );
    expect(rows.map((r) => r.endUserId)).toEqual(["b", "a"]);
  });
});

describe("the totals", () => {
  it("counts people, live customers and the two kinds of trouble", () => {
    const rows = build(
      [
        event({ endUserId: "fine" }),
        event({ endUserId: "low" }),
        event({ endUserId: "out" }),
        event({ endUserId: "gone", expiresAt: new Date(NOW.getTime() - DAY) }),
      ],
      [
        meter({ endUserId: "fine", granted: 100, used: 10, remaining: 90 }),
        meter({ endUserId: "low", granted: 100, used: 95, remaining: 5 }),
        meter({ endUserId: "out", granted: 100, used: 100, remaining: 0 }),
      ],
    );
    const totals = summariseCustomers(rows);
    expect(totals.people).toBe(4);
    expect(totals.active).toBe(3);
    expect(totals.low).toBe(1);
    expect(totals.out).toBe(1);
    expect(totals.runsUsed).toBe(205);
    expect(totals.runsGranted).toBe(300);
  });

  // "low" and "out" are different states, not degrees of one: somebody at
  // zero has already been refused in the conversation.
  it("never counts somebody as both low and out", () => {
    const rows = build([event()], [meter({ granted: 100, used: 100, remaining: 0 })]);
    const totals = summariseCustomers(rows);
    expect(totals.out).toBe(1);
    expect(totals.low).toBe(0);
  });

  it("counts a cancellation as something to look at", () => {
    const rows = build(
      [event(), event({ eventType: "revoked", occurredAt: NOW, grantRuns: null })],
      [meter()],
    );
    expect(summariseCustomers(rows).attention).toBe(1);
  });
});
