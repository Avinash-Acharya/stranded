import { describe, expect, it, vi } from "vitest";
import { maybeAutoTopUp, underThreshold } from "./auto-topup";
import * as billing from "./billing";
import * as dodo from "./dodo";
import * as wallet from "./wallet";

// THE ONLY CODE PATH IN THIS PRODUCT THAT TAKES MONEY WITH NOBODY PRESENT, so
// what is pinned here is every reason it must NOT charge. The arithmetic it
// decides on is the same one the spend gate refuses on - balance minus this
// month's accrual - and a threshold measured against the raw balance would
// fire far too late, so that is pinned too.

const ORG = "org_abc";

function envWith(row: Record<string, unknown> | null) {
  // Enough of drizzle's fluent chain for `readAutoTopup` and the two writes.
  const select = () => ({
    from: () => ({ where: () => ({ limit: async () => (row ? [row] : []) }) }),
  });
  const update = () => ({ set: () => ({ where: async () => undefined }) });
  return { DB: { select, update, __row: row } } as unknown as CloudflareEnv;
}

// Only the D1 adapter is stubbed. `drizzle-orm` itself stays real, because
// schema.ts is built with its `sql` template and mocking the whole module
// takes the schema down with it.
vi.mock("drizzle-orm/d1", () => ({
  drizzle: (d1: { select: unknown; update: unknown }) => d1,
}));

function stub(balanceCents: number, runs: number, activeEndUsers: number) {
  vi.spyOn(wallet, "readWallet").mockResolvedValue({
    balanceCents,
    toppedUpCents: 0,
    spentCents: 0,
  });
  vi.spyOn(billing, "readMonthUsage").mockResolvedValue({
    ok: true,
    usage: { month: "2026-09", runs, builderRuns: 0, activeEndUsers },
  });
}

describe("maybeAutoTopUp", () => {
  it("does nothing for a team that never armed it", async () => {
    const charge = vi.spyOn(dodo, "chargeOnDemand");
    const result = await maybeAutoTopUp(envWith(null), ORG);
    expect(result).toEqual({ acted: false, reason: "not armed" });
    expect(charge).not.toHaveBeenCalled();
  });

  it("does nothing while the mandate is unapproved", async () => {
    // The row exists because the builder started the flow; it is not
    // chargeable until `subscription.active` hands us the handle.
    const charge = vi.spyOn(dodo, "chargeOnDemand");
    const result = await maybeAutoTopUp(
      envWith({
        organizationId: ORG,
        subscriptionId: null,
        thresholdCents: 1000,
        amountCents: 2500,
        lastChargedAt: null,
        lastError: null,
      }),
      ORG,
    );
    expect(result).toEqual({ acted: false, reason: "no mandate" });
    expect(charge).not.toHaveBeenCalled();
  });

  it("does nothing inside the cooldown, however low the balance", async () => {
    // A declining card costs the builder a fee per attempt. The cooldown is
    // checked BEFORE the wallet, so a dead card is not retried on every
    // customer request.
    const charge = vi.spyOn(dodo, "chargeOnDemand");
    stub(-9_999, 0, 50);
    const result = await maybeAutoTopUp(
      envWith({
        organizationId: ORG,
        subscriptionId: "sub_1",
        thresholdCents: 1000,
        amountCents: 2500,
        lastChargedAt: new Date(Date.now() - 60_000),
        lastError: "card declined",
      }),
      ORG,
    );
    expect(result).toEqual({ acted: false, reason: "cooling off" });
    expect(charge).not.toHaveBeenCalled();
  });

  it("measures against what is LEFT, not against the raw balance", async () => {
    // $50 in the wallet and 20 active customers is $40 accrued, so $10 left -
    // at the threshold, not above it by $40. A check against the balance
    // alone would never fire until the month had already been charged.
    const charge = vi.spyOn(dodo, "chargeOnDemand").mockResolvedValue({
      ok: true,
      paymentId: "pay_1",
    });
    stub(5_000, 0, 20);
    const result = await maybeAutoTopUp(
      envWith({
        organizationId: ORG,
        subscriptionId: "sub_1",
        thresholdCents: 1500,
        amountCents: 2500,
        lastChargedAt: null,
        lastError: null,
      }),
      ORG,
    );
    expect(result).toEqual({ acted: true, amountCents: 2500, paymentId: "pay_1" });
    expect(charge).toHaveBeenCalledWith(expect.anything(), {
      subscriptionId: "sub_1",
      amountCents: 2500,
      organizationId: ORG,
    });
  });

  it("leaves a comfortable team alone", async () => {
    const charge = vi.spyOn(dodo, "chargeOnDemand");
    stub(5_000, 0, 1);
    const result = await maybeAutoTopUp(
      envWith({
        organizationId: ORG,
        subscriptionId: "sub_1",
        thresholdCents: 1000,
        amountCents: 2500,
        lastChargedAt: null,
        lastError: null,
      }),
      ORG,
    );
    expect(result).toEqual({ acted: false, reason: "above threshold" });
    expect(charge).not.toHaveBeenCalled();
  });

  it("does not charge when it cannot read the usage", async () => {
    // Unable to see the accrual is unable to say whether anything is needed,
    // and the safe answer to that is to do nothing.
    const charge = vi.spyOn(dodo, "chargeOnDemand");
    vi.spyOn(wallet, "readWallet").mockResolvedValue({
      balanceCents: 0,
      toppedUpCents: 0,
      spentCents: 0,
    });
    vi.spyOn(billing, "readMonthUsage").mockResolvedValue({ ok: false, error: "unreachable" });
    const result = await maybeAutoTopUp(
      envWith({
        organizationId: ORG,
        subscriptionId: "sub_1",
        thresholdCents: 1000,
        amountCents: 2500,
        lastChargedAt: null,
        lastError: null,
      }),
      ORG,
    );
    expect(result).toEqual({ acted: false, reason: "above threshold" });
    expect(charge).not.toHaveBeenCalled();
  });
});

describe("underThreshold", () => {
  // Decides whether "Turn on" takes the first recharge in the checkout. A
  // wrong "no" leaves an empty wallet to an unattended mandate charge, which
  // an Indian card debits two days later (25 Sep 2026).
  it("is true for an empty wallet, even when the usage cannot be read", async () => {
    vi.spyOn(wallet, "readWallet").mockResolvedValue({ balanceCents: 0, toppedUpCents: 0, spentCents: 0 });
    vi.spyOn(billing, "readMonthUsage").mockResolvedValue({ ok: false, error: "unreachable" });
    expect(await underThreshold(envWith(null), ORG, 1000)).toBe(true);
  });

  it("counts the month's accrual against the balance", async () => {
    stub(5_000, 0, 20); // $50 less $40 accrued
    expect(await underThreshold(envWith(null), ORG, 1500)).toBe(true);
    stub(5_000, 0, 1);
    expect(await underThreshold(envWith(null), ORG, 1500)).toBe(false);
  });
});
