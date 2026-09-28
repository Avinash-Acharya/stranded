import { describe, expect, it } from "vitest";
import { fundedToGoLive, monthlyChargeKey, summariseWallet, type WalletRow } from "./wallet";

// The two pieces of this module that decide money and run without a database:
// the sum that says what a builder has left, and the key that stops a charge
// job billing the same month twice.

const rows: WalletRow[] = [
  { amountCents: 2000, kind: "topup" },
  { amountCents: -600, kind: "charge" },
  { amountCents: -400, kind: "charge" },
];

describe("the wallet balance", () => {
  it("nets top-ups against charges", () => {
    expect(summariseWallet(rows)).toEqual({
      balanceCents: 1000,
      toppedUpCents: 2000,
      spentCents: 1000,
    });
  });

  it("keeps the two halves apart, because a balance is deferred revenue", () => {
    // Same net as a builder who topped up $10 and spent nothing, and the books
    // have to be able to tell those apart.
    const summary = summariseWallet(rows);
    expect(summary.toppedUpCents).not.toBe(summary.balanceCents);
  });

  it("counts a refund against what was paid in, not as spend", () => {
    const summary = summariseWallet([
      { amountCents: 2000, kind: "topup" },
      { amountCents: -500, kind: "refund" },
    ]);
    expect(summary).toEqual({ balanceCents: 1500, toppedUpCents: 1500, spentCents: 0 });
  });

  it("reports an empty wallet as zero rather than throwing", () => {
    expect(summariseWallet([])).toEqual({
      balanceCents: 0,
      toppedUpCents: 0,
      spentCents: 0,
    });
  });

  it("lets the balance go negative, so a gate bug is visible instead of hidden", () => {
    expect(summariseWallet([{ amountCents: -100, kind: "charge" }]).balanceCents).toBe(-100);
  });
});

describe("the monthly charge key", () => {
  it("is the same for two runs in one month", () => {
    const a = monthlyChargeKey("org_1", new Date("2026-10-01T00:00:00Z"));
    const b = monthlyChargeKey("org_1", new Date("2026-10-28T23:59:00Z"));
    expect(a).toBe(b);
  });

  it("pads the month, so October and January cannot collide", () => {
    expect(monthlyChargeKey("org_1", new Date("2026-01-15T00:00:00Z"))).toBe(
      "charge:org_1:2026-01",
    );
  });

  it("separates two builders in the same month", () => {
    const month = new Date("2026-10-01T00:00:00Z");
    expect(monthlyChargeKey("org_1", month)).not.toBe(monthlyChargeKey("org_2", month));
  });
});

describe("fundedToGoLive", () => {
  const base = { organizationId: "org_a", mandateId: null, balanceCents: 0, checkout: null };
  const paid = { organizationId: "org_a", status: "pending", paid: true };

  it("refuses a team that has paid nothing", () => {
    expect(fundedToGoLive(base)).toBe(false);
  });
  it("lets through a live mandate or money in the wallet", () => {
    expect(fundedToGoLive({ ...base, mandateId: "sub_1" })).toBe(true);
    expect(fundedToGoLive({ ...base, balanceCents: 1 })).toBe(true);
  });
  it("lets through the checkout just paid, while the mandate is still pending", () => {
    expect(fundedToGoLive({ ...base, checkout: paid })).toBe(true);
    expect(fundedToGoLive({ ...base, checkout: { ...paid, paid: false, status: "active" } })).toBe(true);
  });
  it("refuses a checkout that is unpaid, or another team's", () => {
    expect(fundedToGoLive({ ...base, checkout: { ...paid, paid: false } })).toBe(false);
    expect(fundedToGoLive({ ...base, checkout: { ...paid, organizationId: "org_b" } })).toBe(false);
    expect(fundedToGoLive({ ...base, checkout: { ...paid, organizationId: null } })).toBe(false);
  });
});
