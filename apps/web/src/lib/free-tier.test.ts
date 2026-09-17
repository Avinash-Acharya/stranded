import { describe, expect, it } from "vitest";
import { bucketEnd, periodBucket } from "./free-tier";

// The part of the free tier that decides WHEN somebody gets more runs. It has
// no database in it on purpose - this is the arithmetic that stands in for the
// payment a free tier never receives, so it is worth being able to read it
// straight.

describe("which period a moment falls in", () => {
  it("names the calendar month", () => {
    expect(periodBucket("month", new Date("2026-09-17T12:00:00Z"))).toBe("2026-09");
    expect(periodBucket("month", new Date("2026-01-01T00:00:00Z"))).toBe("2026-01");
    expect(periodBucket("month", new Date("2026-12-31T23:59:59Z"))).toBe("2026-12");
  });

  it("names the calendar year", () => {
    expect(periodBucket("year", new Date("2026-09-17T12:00:00Z"))).toBe("2026");
  });

  // A one-off free pack is granted once and never again, so its key carries no
  // period at all.
  it("has one bucket, forever, for a one-off tier", () => {
    expect(periodBucket("once", new Date("2026-09-17T12:00:00Z"))).toBe("once");
    expect(periodBucket("once", new Date("2030-01-01T00:00:00Z"))).toBe("once");
  });

  // Two visits in the same month must produce the same key, or the second one
  // grants a second month. This is the whole idempotency guarantee, and the
  // reason the claim is safe to run on every page load.
  it("gives two visits in one month the same key", () => {
    const a = periodBucket("month", new Date("2026-09-01T00:00:00Z"));
    const b = periodBucket("month", new Date("2026-09-30T23:59:59Z"));
    expect(a).toBe(b);
  });

  it("gives the next month a different key", () => {
    expect(periodBucket("month", new Date("2026-09-30T23:59:59Z"))).not.toBe(
      periodBucket("month", new Date("2026-10-01T00:00:00Z")),
    );
  });

  // UTC everywhere, or a free tier renews at a different instant per customer
  // and two people in different time zones disagree about what month it is.
  it("reads the month in UTC, not locally", () => {
    // 23:30 on the 30th in UTC is already October in Sydney.
    expect(periodBucket("month", new Date("2026-09-30T23:30:00Z"))).toBe("2026-09");
  });
});

describe("when a period ends", () => {
  it("expires a monthly tier at the start of the next month", () => {
    expect(bucketEnd("month", new Date("2026-09-17T12:00:00Z"))?.toISOString()).toBe(
      "2026-10-01T00:00:00.000Z",
    );
  });

  it("rolls december into january of the next year", () => {
    expect(bucketEnd("month", new Date("2026-12-17T12:00:00Z"))?.toISOString()).toBe(
      "2027-01-01T00:00:00.000Z",
    );
  });

  it("expires a yearly tier at the start of the next year", () => {
    expect(bucketEnd("year", new Date("2026-09-17T12:00:00Z"))?.toISOString()).toBe(
      "2027-01-01T00:00:00.000Z",
    );
  });

  it("never expires a one-off tier", () => {
    expect(bucketEnd("once", new Date("2026-09-17T12:00:00Z"))).toBeNull();
  });

  // The expiry and the key have to agree, or a grant outlives its own bucket
  // and the next period's claim stacks on top of one still counting.
  it("expires exactly when the next bucket begins", () => {
    const now = new Date("2026-09-17T12:00:00Z");
    const end = bucketEnd("month", now)!;
    expect(periodBucket("month", end)).not.toBe(periodBucket("month", now));
    expect(periodBucket("month", new Date(end.getTime() - 1))).toBe(periodBucket("month", now));
  });
});
