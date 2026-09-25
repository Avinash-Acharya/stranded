import { describe, expect, it, vi } from "vitest";
import { autoChargeUnwanted, maybeAutoTopUp, underThreshold } from "./auto-topup";
import * as billing from "./billing";
import * as dodo from "./dodo";
import * as wallet from "./wallet";

// THE ONLY CODE PATH IN THIS PRODUCT THAT TAKES MONEY WITH NOBODY PRESENT, so
// what is pinned here is every reason it must NOT charge. The arithmetic it
// decides on is the same one the spend gate refuses on - balance minus this
// month's accrual - and a threshold measured against the raw balance would
// fire far too late, so that is pinned too.

const ORG = "org_abc";

function envWith(row: Record<string, unknown> | null, changes = 1) {
  // Enough of drizzle's fluent chain for `readAutoTopup` and the two writes.
  // `changes` is what the compare-and-swap claim sees: 0 means another
  // request stamped the row first.
  const select = () => ({
    from: () => ({ where: () => ({ limit: async () => (row ? [row] : []) }) }),
  });
  const update = () => ({ set: () => ({ where: async () => ({ meta: { changes } }) }) });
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

  it("does not start a second charge while the first is still being debited", async () => {
    // An Indian mandate charge lands ~48h after it starts; the cooldown is
    // 24h. Past the cooldown the wallet still looks empty, and this is what
    // stops a second charge landing on top of the first.
    const charge = vi.spyOn(dodo, "chargeOnDemand");
    vi.spyOn(wallet, "toppedUpSince").mockResolvedValue(false);
    stub(0, 0, 0);
    const result = await maybeAutoTopUp(
      envWith({
        organizationId: ORG,
        subscriptionId: "sub_1",
        thresholdCents: 1000,
        amountCents: 2500,
        lastChargedAt: new Date(Date.now() - 30 * 60 * 60 * 1000),
        lastError: null,
      }),
      ORG,
    );
    expect(result).toEqual({ acted: false, reason: "in flight" });
    expect(charge).not.toHaveBeenCalled();
  });

  it("charges again once the last charge has landed", async () => {
    const charge = vi.spyOn(dodo, "chargeOnDemand").mockResolvedValue({ ok: true, paymentId: "pay_2" });
    vi.spyOn(wallet, "toppedUpSince").mockResolvedValue(true);
    stub(0, 0, 0);
    const result = await maybeAutoTopUp(
      envWith({
        organizationId: ORG,
        subscriptionId: "sub_1",
        thresholdCents: 1000,
        amountCents: 2500,
        lastChargedAt: new Date(Date.now() - 30 * 60 * 60 * 1000),
        lastError: null,
      }),
      ORG,
    );
    expect(result).toEqual({ acted: true, amountCents: 2500, paymentId: "pay_2" });
    expect(charge).toHaveBeenCalledOnce();
  });

  it("does not charge when a concurrent request claimed the attempt first", async () => {
    const charge = vi.spyOn(dodo, "chargeOnDemand");
    stub(0, 0, 0);
    const result = await maybeAutoTopUp(
      envWith(
        {
          organizationId: ORG,
          subscriptionId: "sub_1",
          thresholdCents: 1000,
          amountCents: 2500,
          lastChargedAt: null,
          lastError: null,
        },
        0,
      ),
      ORG,
    );
    expect(result).toEqual({ acted: false, reason: "cooling off" });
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

describe("autoChargeUnwanted", () => {
  // Decides whether a recharge that landed two days after it started is
  // refunded. A wrong "yes" takes back money a builder needs; a wrong "no"
  // keeps a charge they overtook by hand.
  const armed = {
    organizationId: ORG,
    subscriptionId: "sub_1",
    thresholdCents: 1000,
    amountCents: 2500,
    lastChargedAt: new Date("2026-09-25T14:22:38Z"),
    lastError: null,
  };
  const started = new Date("2026-09-25T14:22:39Z");

  it("refunds when recharging was switched off in the meantime", async () => {
    expect(await autoChargeUnwanted(envWith(null), ORG, started)).toBe(true);
  });

  it("keeps it when nothing was topped up by hand", async () => {
    vi.spyOn(wallet, "toppedUpSince").mockResolvedValue(false);
    stub(0, 0, 0);
    expect(await autoChargeUnwanted(envWith(armed), ORG, started)).toBe(false);
  });

  it("refunds when a manual top-up already lifted the wallet over the trigger", async () => {
    vi.spyOn(wallet, "toppedUpSince").mockResolvedValue(true);
    stub(2_000, 0, 0);
    expect(await autoChargeUnwanted(envWith(armed), ORG, started)).toBe(true);
  });

  it("keeps it when the manual top-up was too small to lift it", async () => {
    vi.spyOn(wallet, "toppedUpSince").mockResolvedValue(true);
    stub(500, 0, 0);
    expect(await autoChargeUnwanted(envWith(armed), ORG, started)).toBe(false);
  });
});
