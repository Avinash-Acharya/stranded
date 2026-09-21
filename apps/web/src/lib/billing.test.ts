import { describe, expect, it } from "vitest";
import { billingMonth, monthlyChargeKeyFor, previousMonth } from "./billing";
import { monthlyChargeKey } from "./wallet";

// The three pure pieces of settlement. The rest of `billing.ts` is I/O
// against a service binding and D1, which is exercised by the routes; what is
// worth pinning here is the month arithmetic, because every one of these
// mistakes is silent and lands in somebody's invoice.

describe("billingMonth", () => {
  it("zero-pads, so October and January cannot collide", () => {
    expect(billingMonth(new Date(Date.UTC(2026, 9, 5)))).toBe("2026-10");
    expect(billingMonth(new Date(Date.UTC(2026, 0, 5)))).toBe("2026-01");
  });

  it("is UTC, so a bill does not depend on which edge answered", () => {
    expect(billingMonth(new Date("2026-01-31T23:30:00.000Z"))).toBe("2026-01");
  });

  it("sorts lexically in calendar order, which the settle guard relies on", () => {
    // `settleMonth` compares two of these with `>=` rather than parsing them
    // back into Dates. That only works because zero-padded YYYY-MM sorts
    // correctly as a string - including across a year boundary.
    const dec = billingMonth(new Date(Date.UTC(2025, 11, 1)));
    const jan = billingMonth(new Date(Date.UTC(2026, 0, 1)));
    const sep = billingMonth(new Date(Date.UTC(2026, 8, 1)));
    const oct = billingMonth(new Date(Date.UTC(2026, 9, 1)));
    expect(dec < jan).toBe(true);
    // The one that would break under an unpadded format: "2026-9" > "2026-10".
    expect(sep < oct).toBe(true);
  });
});

describe("previousMonth", () => {
  it("steps back one month", () => {
    expect(billingMonth(previousMonth(new Date(Date.UTC(2026, 9, 15))))).toBe("2026-09");
  });

  it("rolls back across a year boundary", () => {
    expect(billingMonth(previousMonth(new Date(Date.UTC(2026, 0, 15))))).toBe("2025-12");
  });

  it("does not skip a month from the 31st", () => {
    // The classic Date bug: month - 1 on 31 March lands on 3 March, not
    // February, if the day is carried. Anchoring to the 1st is what avoids
    // it, and this is the test that fails if somebody stops doing that.
    expect(billingMonth(previousMonth(new Date(Date.UTC(2026, 2, 31))))).toBe("2026-02");
  });
});

describe("monthlyChargeKeyFor", () => {
  it("matches the key wallet.ts builds from a Date", () => {
    // Two spellings of one key, and a divergence would mean a month charged
    // twice under two different names - the exact failure the unique index
    // exists to make impossible.
    const month = new Date(Date.UTC(2026, 8, 1));
    expect(monthlyChargeKeyFor("org_abc", billingMonth(month))).toBe(
      monthlyChargeKey("org_abc", month),
    );
  });

  it("separates two builders in the same month", () => {
    expect(monthlyChargeKeyFor("org_a", "2026-09")).not.toBe(
      monthlyChargeKeyFor("org_b", "2026-09"),
    );
  });

  it("separates two months for one builder", () => {
    expect(monthlyChargeKeyFor("org_a", "2026-09")).not.toBe(
      monthlyChargeKeyFor("org_a", "2026-10"),
    );
  });
});
