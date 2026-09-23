import { describe, expect, it } from "vitest";
import {
  paymentCoversPlan,
  buildClientReference,
  parseClientReference,
  summariseLedger,
  type LedgerRow,
} from "./entitlements";

// The two pieces of this module that decide money and can be run without a
// database: the reference that says who paid, and the sum that says what they
// have left.

const NOW = new Date("2026-09-17T12:00:00Z");

function grant(overrides: Partial<LedgerRow> = {}): LedgerRow {
  return { eventType: "granted", grantRuns: 100, expiresAt: null, ...overrides };
}

describe("the checkout reference", () => {
  it("round-trips a pair of ids", () => {
    const reference = buildClientReference("user-1", "plan-2");
    expect(parseClientReference(reference)).toEqual({ endUserId: "user-1", planId: "plan-2" });
  });

  // UUIDs contain dashes but never underscores, so the separator is
  // unambiguous - this is the assumption the whole matching path rests on.
  it("splits real uuids correctly", () => {
    const a = "0199b2c1-4a5e-7f00-8c1d-2b3a4c5d6e7f";
    const b = "0199b2c1-4a5e-7f00-8c1d-2b3a4c5d6e70";
    expect(parseClientReference(buildClientReference(a, b))).toEqual({
      endUserId: a,
      planId: b,
    });
  });

  it("refuses anything that is not exactly two halves", () => {
    for (const value of [null, "", "onlyone", "a__b__c", "__b", "a__"]) {
      expect(parseClientReference(value)).toBeNull();
    }
  });
});

describe("summarising the ledger", () => {
  it("adds up live grants", () => {
    expect(summariseLedger([grant(), grant({ eventType: "renewed" })], NOW).granted).toBe(200);
  });

  // This is how a monthly plan "resets" with nothing resetting it: last
  // month's grant simply stops counting.
  it("does not count a grant that has expired", () => {
    const rows = [
      grant({ expiresAt: new Date("2026-10-01T00:00:00Z") }),
      grant({ expiresAt: new Date("2026-09-01T00:00:00Z") }),
    ];
    expect(summariseLedger(rows, NOW).granted).toBe(100);
  });

  it("reports the soonest expiry as the reset date", () => {
    const rows = [
      grant({ expiresAt: new Date("2026-12-01T00:00:00Z") }),
      grant({ expiresAt: new Date("2026-10-01T00:00:00Z") }),
    ];
    expect(summariseLedger(rows, NOW).resetsAt).toBe("2026-10-01T00:00:00.000Z");
  });

  it("has no reset date when nothing expires", () => {
    expect(summariseLedger([grant()], NOW).resetsAt).toBeNull();
  });

  // A cancellation stops future grants. It does not claw back the period
  // somebody has already paid for, and getting this backwards would mean
  // taking away runs a customer bought.
  it("keeps paid-for runs after a cancellation", () => {
    const rows: LedgerRow[] = [
      { eventType: "revoked", grantRuns: null, expiresAt: null },
      grant({ expiresAt: new Date("2026-10-01T00:00:00Z") }),
    ];
    const summary = summariseLedger(rows, NOW);
    expect(summary.cancelled).toBe(true);
    expect(summary.granted).toBe(100);
  });

  // A failed charge is a warning, never a lock. The processor retries for
  // days, and cutting somebody off on the first attempt punishes an expired
  // card rather than a non-payer.
  it("flags a failed payment without taking anything away", () => {
    const rows: LedgerRow[] = [
      { eventType: "payment_failed", grantRuns: null, expiresAt: null },
      grant({ expiresAt: new Date("2026-10-01T00:00:00Z") }),
    ];
    const summary = summariseLedger(rows, NOW);
    expect(summary.paymentFailed).toBe(true);
    expect(summary.cancelled).toBe(false);
    expect(summary.granted).toBe(100);
  });

  it("is empty for somebody who has never paid", () => {
    expect(summariseLedger([], NOW)).toEqual({
      granted: 0,
      resetsAt: null,
      cancelled: false,
      paymentFailed: false,
    });
  });

  // The comped rows written before billing existed carry no run count. They
  // must not crash the sum, and must not silently grant anything either.
  it("treats a grant with no run count as zero", () => {
    expect(summariseLedger([grant({ grantRuns: null })], NOW).granted).toBe(0);
  });
});

describe("paymentCoversPlan", () => {
  const plan = { priceAmount: 9900, currency: "usd" };
  it("refuses the cheap link carrying the expensive tier's id", () => {
    expect(paymentCoversPlan({ amount: 500, currency: "usd" }, plan)).toBe(false);
  });
  it("accepts the full price, tax on top included", () => {
    expect(paymentCoversPlan({ amount: 9900, currency: "USD" }, plan)).toBe(true);
    expect(paymentCoversPlan({ amount: 10890, currency: "usd" }, plan)).toBe(true);
  });
  it("refuses another currency or an unknown amount", () => {
    expect(paymentCoversPlan({ amount: 99000, currency: "inr" }, plan)).toBe(false);
    expect(paymentCoversPlan({ amount: null, currency: "usd" }, plan)).toBe(false);
  });
});
