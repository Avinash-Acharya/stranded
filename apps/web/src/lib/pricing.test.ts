import { describe, expect, it } from "vitest";
import {
  describePrice,
  INCLUDED_RUNS_PER_MONTH,
  PRICE_PER_ACTIVE_END_USER_CENTS,
  PRICE_PER_RUN_CENTS,
  priceMonth,
} from "./pricing";

// The arithmetic behind an invoice. Pure, so it runs without a database or a
// Durable Object - the same reason entitlements.ts gives for summariseLedger:
// arithmetic that can only be exercised by standing up a database is
// arithmetic that does not get exercised.

describe("priceMonth", () => {
  it("charges per active customer", () => {
    const charge = priceMonth({ runs: 100, activeEndUsers: 12 });
    expect(charge.endUserCents).toBe(12 * PRICE_PER_ACTIVE_END_USER_CENTS);
    expect(charge.totalCents).toBe(12 * PRICE_PER_ACTIVE_END_USER_CENTS);
  });

  it("includes the first tranche of runs free", () => {
    const charge = priceMonth({ runs: INCLUDED_RUNS_PER_MONTH, activeEndUsers: 0 });
    expect(charge.billableRuns).toBe(0);
    expect(charge.totalCents).toBe(0);
  });

  it("bills the builder who has NO customers but uses the harness", () => {
    // The hole the whole audit was about: under a pure per-paying-customer
    // price this builder is free forever, while running agents on our
    // Durable Objects around the clock.
    const charge = priceMonth({ runs: INCLUDED_RUNS_PER_MONTH + 5_000, activeEndUsers: 0 });
    expect(charge.endUserCents).toBe(0);
    expect(charge.billableRuns).toBe(5_000);
    expect(charge.totalCents).toBe(5_000 * PRICE_PER_RUN_CENTS);
  });

  it("adds the two lines rather than taking the larger", () => {
    // A team with customers AND heavy automation is doing both things. Taking
    // a maximum would make a team's own unattended usage free as long as they
    // had one customer, which is the same hole wearing a hat.
    const charge = priceMonth({ runs: INCLUDED_RUNS_PER_MONTH + 1_000, activeEndUsers: 3 });
    expect(charge.totalCents).toBe(
      3 * PRICE_PER_ACTIVE_END_USER_CENTS + 1_000 * PRICE_PER_RUN_CENTS,
    );
  });

  it("is free for a month nobody used", () => {
    expect(priceMonth({ runs: 0, activeEndUsers: 0 })).toEqual({
      totalCents: 0,
      endUserCents: 0,
      runCents: 0,
      billableRuns: 0,
    });
  });

  it("never returns a negative charge from nonsense input", () => {
    // Usage arrives over a service binding from another Worker. It should
    // never be negative; a bill that can go negative would be a credit issued
    // by a bug, so the floor is here rather than trusted upstream.
    const charge = priceMonth({ runs: -5, activeEndUsers: -2 });
    expect(charge.totalCents).toBe(0);
    expect(charge.billableRuns).toBe(0);
  });
});

describe("describePrice", () => {
  it("quotes the same numbers the arithmetic uses", () => {
    // free-pro.ts's trade: prose and constant maintained together or the
    // prose goes stale silently. One customer costs exactly what the sentence
    // claims.
    const sentence = describePrice();
    expect(sentence).toContain((PRICE_PER_ACTIVE_END_USER_CENTS / 100).toFixed(2));
    expect(sentence).toContain(INCLUDED_RUNS_PER_MONTH.toLocaleString("en-US"));
  });
});
