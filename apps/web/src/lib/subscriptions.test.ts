import { describe, expect, it } from "vitest";
import {
  daysUntil,
  filterSubscriptions,
  sortSubscriptions,
  type SubscriptionRow,
} from "./subscriptions";

const NOW = new Date("2026-09-22T00:00:00.000Z");

function row(over: Partial<SubscriptionRow>): SubscriptionRow {
  return {
    teamSlug: "acme",
    teamName: "Acme",
    agentName: "triage",
    planName: "Starter",
    priceAmount: 500,
    currency: "usd",
    period: "month",
    granted: 100,
    renewsAt: "2026-10-01T00:00:00.000Z",
    cancelled: false,
    paymentFailed: false,
    portalUrl: null,
    ...over,
  };
}

describe("daysUntil", () => {
  it("has no answer for a grant that never expires", () => {
    expect(daysUntil(null, NOW)).toBeNull();
  });

  it("counts a date in the past as negative rather than as zero", () => {
    expect(daysUntil("2026-09-20T00:00:00.000Z", NOW)).toBe(-2);
  });

  it("rounds a part day up, so a renewal later today is one day away", () => {
    expect(daysUntil("2026-09-22T09:00:00.000Z", NOW)).toBe(1);
  });
});

describe("sortSubscriptions", () => {
  it("puts a grant with no end date last, not first", () => {
    // A prepaid pack is not a renewal due in the year 9999, and sorting it
    // as one buries every date a customer actually has to act on.
    const sorted = sortSubscriptions(
      [
        row({ agentName: "pack", renewsAt: null }),
        row({ agentName: "soon", renewsAt: "2026-09-25T00:00:00.000Z" }),
      ],
      "renewal",
    );
    expect(sorted.map((r) => r.agentName)).toEqual(["soon", "pack"]);
  });

  it("sinks an unpriced row in BOTH price directions", () => {
    // Null is "we cannot price this", never "free" - so it must not top the
    // cheapest list.
    const rows = [row({ agentName: "unpriced", priceAmount: null }), row({ agentName: "paid" })];
    expect(sortSubscriptions(rows, "price-low").map((r) => r.agentName)).toEqual([
      "paid",
      "unpriced",
    ]);
    expect(sortSubscriptions(rows, "price-high").map((r) => r.agentName)).toEqual([
      "paid",
      "unpriced",
    ]);
  });

  it("orders by price both ways", () => {
    const rows = [
      row({ agentName: "cheap", priceAmount: 100 }),
      row({ agentName: "dear", priceAmount: 9900 }),
    ];
    expect(sortSubscriptions(rows, "price-high").map((r) => r.agentName)).toEqual(["dear", "cheap"]);
    expect(sortSubscriptions(rows, "price-low").map((r) => r.agentName)).toEqual(["cheap", "dear"]);
  });

  it("does not mutate what it was given", () => {
    const rows = [row({ agentName: "b" }), row({ agentName: "a" })];
    sortSubscriptions(rows, "operator");
    expect(rows.map((r) => r.agentName)).toEqual(["b", "a"]);
  });
});

describe("filterSubscriptions", () => {
  it("counts an already-expired renewal as due, not as gone", () => {
    // Past due is the most urgent case on the page; a `<= DUE_SOON_DAYS`
    // window that excluded negatives would hide exactly the rows somebody
    // opened this page for.
    const rows = [row({ renewsAt: "2026-09-01T00:00:00.000Z" })];
    expect(filterSubscriptions(rows, "due-soon", NOW)).toHaveLength(1);
  });

  it("leaves a never-expiring pack out of due-soon", () => {
    expect(filterSubscriptions([row({ renewsAt: null })], "due-soon", NOW)).toHaveLength(0);
  });

  it("filters by billing period", () => {
    const rows = [row({ period: "month" }), row({ period: "once" }), row({ period: null })];
    expect(filterSubscriptions(rows, "once", NOW)).toHaveLength(1);
    expect(filterSubscriptions(rows, "month", NOW)).toHaveLength(1);
  });

  it("gathers cancellations and failed charges under one filter", () => {
    const rows = [row({ cancelled: true }), row({ paymentFailed: true }), row({})];
    expect(filterSubscriptions(rows, "attention", NOW)).toHaveLength(2);
  });
});
