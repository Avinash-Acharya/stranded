import { describe, expect, it } from "vitest";
import { pickRefunds } from "./withdraw";

const NOW = new Date("2026-09-25T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);

describe("pickRefunds", () => {
  it("refunds an untouched first top-up whole", () => {
    const picked = pickRefunds([{ paymentId: "p1", amountCents: 2000, occurredAt: daysAgo(3) }], 2000, NOW);
    expect(picked.map((p) => p.paymentId)).toEqual(["p1"]);
  });

  // Newest money is the unspent money; a partly spent one stops the walk, and
  // everything older than it is spent.
  it("takes the newest whole payments and stops at the partly spent one", () => {
    const picked = pickRefunds(
      [
        { paymentId: "old", amountCents: 2000, occurredAt: daysAgo(10) },
        { paymentId: "mid", amountCents: 2000, occurredAt: daysAgo(5) },
        { paymentId: "new", amountCents: 2000, occurredAt: daysAgo(1) },
      ],
      3500,
      NOW,
    );
    expect(picked.map((p) => p.paymentId)).toEqual(["new"]);
  });

  it("refunds nothing Dodo would refuse for age", () => {
    expect(pickRefunds([{ paymentId: "p1", amountCents: 2000, occurredAt: daysAgo(31) }], 2000, NOW)).toEqual([]);
  });

  it("refunds nothing when the month so far has used part of it", () => {
    expect(pickRefunds([{ paymentId: "p1", amountCents: 2000, occurredAt: daysAgo(1) }], 1800, NOW)).toEqual([]);
  });
});
