import { afterEach, describe, expect, it, vi } from "vitest";
import { creditableCents, keyMaterial, parseWebhookSignature, returningPayer, reversalCents, verifyDodoWebhook } from "./dodo";
import type { DodoEvent } from "./dodo";

// THE SIGNATURE IS THE ENTIRE AUTHENTICATION on Layer 1's webhook - there is
// no path secret and no endpoint id in front of it, unlike Layer 2's route -
// so it gets tested the way the Stripe adapter's does: by signing real
// payloads with the real algorithm and then breaking them one at a time.

const SECRET = "whsec_c3VwZXJzZWNyZXRrZXltYXRlcmlhbA==";

async function sign(id: string, timestamp: string, body: string, secret = SECRET) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyMaterial(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${id}.${timestamp}.${body}`),
  );
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

const NOW = new Date("2026-09-21T12:00:00.000Z");
const TS = String(Math.floor(NOW.getTime() / 1000));

function payload(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    type: "payment.succeeded",
    data: {
      payment_id: "pay_123",
      total_amount: 2000,
      currency: "USD",
      metadata: { organizationId: "org_abc" },
      ...overrides,
    },
  });
}

async function headersFor(body: string, id = "msg_1", ts = TS, secret = SECRET) {
  return new Headers({
    "webhook-id": id,
    "webhook-timestamp": ts,
    "webhook-signature": `v1,${await sign(id, ts, body, secret)}`,
  });
}

describe("parseWebhookSignature", () => {
  it("returns EVERY v1, not just the first", () => {
    // A secret mid-roll is signed with both. Checking only the first rejects
    // half a builder's deliveries for as long as the roll lasts - the exact
    // bug the Stripe adapter carries a comment about.
    expect(parseWebhookSignature("v1,aaa v1,bbb")).toEqual(["aaa", "bbb"]);
  });

  it("ignores versions it does not understand", () => {
    expect(parseWebhookSignature("v0,old v1,new")).toEqual(["new"]);
  });

  it("is empty rather than throwing on nonsense", () => {
    expect(parseWebhookSignature("")).toEqual([]);
  });
});

describe("keyMaterial", () => {
  it("base64-decodes a whsec_ secret, per Standard Webhooks", () => {
    const bytes = new Uint8Array(keyMaterial("whsec_aGVsbG8="));
    expect(new TextDecoder().decode(bytes)).toBe("hello");
  });

  it("uses a prefix-less secret as raw bytes", () => {
    const bytes = new Uint8Array(keyMaterial("hello"));
    expect(new TextDecoder().decode(bytes)).toBe("hello");
  });
});

describe("verifyDodoWebhook", () => {
  it("accepts a correctly signed payment and pulls out the four fields", async () => {
    const body = payload();
    const result = await verifyDodoWebhook({
      rawBody: body,
      headers: await headersFor(body),
      signingSecret: SECRET,
      now: NOW,
    });
    expect(result.ok).toBe(true);
    expect(result.ok === true && result.event).toEqual({
      id: "msg_1",
      type: "payment.succeeded",
      organizationId: "org_abc",
      amountCents: 2000,
      currency: "USD",
      taxCents: null,
      settlementAmountCents: null,
      settlementTaxCents: null,
      settlementCurrency: null,
      paymentId: "pay_123",
      subscriptionId: null,
      reversalId: null,
      reversalAmountCents: null,
      autoTopup: false,
      createdAt: null,
    });
  });

  it("rejects a body edited after signing", async () => {
    // The whole point. Someone who can replay a delivery must not be able to
    // turn $20 into $20,000 on the way past.
    const body = payload();
    const headers = await headersFor(body);
    const tampered = payload({ total_amount: 2_000_000 });
    const result = await verifyDodoWebhook({
      rawBody: tampered,
      headers,
      signingSecret: SECRET,
      now: NOW,
    });
    expect(result).toEqual({ ok: false, error: "signature mismatch" });
  });

  it("rejects a signature made with a different secret", async () => {
    const body = payload();
    const headers = await headersFor(body, "msg_1", TS, "whsec_b3RoZXJzZWNyZXQ=");
    const result = await verifyDodoWebhook({
      rawBody: body,
      headers,
      signingSecret: SECRET,
      now: NOW,
    });
    expect(result.ok).toBe(false);
  });

  it("rejects a replay from outside the tolerance", async () => {
    const body = payload();
    const old = String(Math.floor(NOW.getTime() / 1000) - 3600);
    const result = await verifyDodoWebhook({
      rawBody: body,
      headers: await headersFor(body, "msg_1", old),
      signingSecret: SECRET,
      now: NOW,
    });
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toContain("tolerance");
  });

  it("rejects a delivery missing any of the three headers", async () => {
    const body = payload();
    for (const drop of ["webhook-id", "webhook-timestamp", "webhook-signature"]) {
      const headers = await headersFor(body);
      headers.delete(drop);
      const result = await verifyDodoWebhook({
        rawBody: body,
        headers,
        signingSecret: SECRET,
        now: NOW,
      });
      expect(result.ok).toBe(false);
    }
  });

  it("ignores an event type this product does not act on", async () => {
    // Verified, genuinely theirs, and of no interest. That is a 200 and a
    // shrug, never an error - see the route. `payment.failed` is deliberately
    // in this group: nothing was credited, so there is nothing to take back,
    // and disarming auto top-up on one bank decline would switch a builder
    // off over a transient refusal.
    const body = JSON.stringify({ type: "payment.failed", data: {} });
    const result = await verifyDodoWebhook({
      rawBody: body,
      headers: await headersFor(body),
      signingSecret: SECRET,
      now: NOW,
    });
    expect(result).toEqual({ ok: true, event: null, ignored: "payment.failed" });
  });

  it("surfaces a payment with no organizationId rather than inventing one", async () => {
    // A Dodo dashboard test, or a hand-made payment link. There is no wallet
    // to credit and guessing is how money lands in the wrong account.
    const body = payload({ metadata: {} });
    const result = await verifyDodoWebhook({
      rawBody: body,
      headers: await headersFor(body),
      signingSecret: SECRET,
      now: NOW,
    });
    expect(result.ok === true && result.event?.organizationId).toBeNull();
  });

  it("does not throw on a signed body that is not JSON", async () => {
    const body = "not json at all";
    const result = await verifyDodoWebhook({
      rawBody: body,
      headers: await headersFor(body),
      signingSecret: SECRET,
      now: NOW,
    });
    expect(result).toEqual({ ok: false, error: "body is not JSON" });
  });
});

describe("the mandate events", () => {
  it("carries the subscription id off subscription.active", async () => {
    // The handle every automatic charge needs. Without it an arming exists
    // and cannot be acted on, which is the state the billing page shows as
    // "waiting" rather than "on".
    const body = JSON.stringify({
      type: "subscription.active",
      data: { subscription_id: "sub_1", metadata: { organizationId: "org_abc" } },
    });
    const result = await verifyDodoWebhook({
      rawBody: body,
      headers: await headersFor(body),
      signingSecret: SECRET,
      now: NOW,
    });
    expect(result.ok === true && result.event).toMatchObject({
      type: "subscription.active",
      organizationId: "org_abc",
      subscriptionId: "sub_1",
    });
  });

  it("surfaces a cancellation so the arming can be removed", async () => {
    const body = JSON.stringify({
      type: "subscription.cancelled",
      data: { subscription_id: "sub_1", metadata: { organizationId: "org_abc" } },
    });
    const result = await verifyDodoWebhook({
      rawBody: body,
      headers: await headersFor(body),
      signingSecret: SECRET,
      now: NOW,
    });
    expect(result.ok === true && result.event?.type).toBe("subscription.cancelled");
  });
});

// WHAT ONE PAYMENT IS WORTH IN WALLET, which is not what the buyer was
// charged. Every case here is from a real test-mode payment made on 22 Sep
// 2026: a $15.00 top-up bought from India, billed ₹1,759.67, settled $17.70
// with $2.70 of that being tax.
describe("creditableCents", () => {
  const event = (over: Partial<DodoEvent> = {}): DodoEvent => ({
    id: "msg_1",
    type: "payment.succeeded",
    organizationId: "org_abc",
    amountCents: null,
    currency: null,
    taxCents: null,
    settlementAmountCents: null,
    settlementTaxCents: null,
    settlementCurrency: null,
    paymentId: "pay_123",
    subscriptionId: null,
    reversalId: null,
    reversalAmountCents: null,
    autoTopup: false,
    createdAt: null,
    ...over,
  });

  it("credits the settlement net of tax, never the foreign total", () => {
    expect(
      creditableCents(
        event({
          amountCents: 175_967,
          currency: "INR",
          taxCents: 25_810,
          settlementAmountCents: 1770,
          settlementTaxCents: 270,
          settlementCurrency: "USD",
        }),
      ),
    ).toBe(1500);
  });

  it("falls back to the charge itself when it was already in dollars", () => {
    expect(creditableCents(event({ amountCents: 2000, currency: "USD", taxCents: 200 }))).toBe(
      1800,
    );
  });

  it("refuses rather than guesses when nothing on the event is in dollars", () => {
    expect(creditableCents(event({ amountCents: 175_967, currency: "INR" }))).toBeNull();
  });

  it("refuses a settlement that is entirely tax", () => {
    expect(
      creditableCents(
        event({ settlementAmountCents: 270, settlementTaxCents: 270, settlementCurrency: "USD" }),
      ),
    ).toBeNull();
  });
});

describe("reversalCents", () => {
  const base = {
    id: "m", type: "refund.succeeded", organizationId: null, amountCents: null, taxCents: null,
    settlementAmountCents: null, settlementTaxCents: null, settlementCurrency: null,
    paymentId: "pay_1", subscriptionId: null, reversalId: "ref_1", autoTopup: false, createdAt: null,
  };
  it("takes back a partial USD refund, capped at what was credited", () => {
    expect(reversalCents({ ...base, currency: "USD", reversalAmountCents: 500 }, 1500)).toBe(500);
    expect(reversalCents({ ...base, currency: "USD", reversalAmountCents: 9000 }, 1500)).toBe(1500);
  });
  it("takes back the whole credit when the refund is in another currency", () => {
    expect(reversalCents({ ...base, currency: "INR", reversalAmountCents: 50000 }, 1500)).toBe(1500);
  });
});

describe("returningPayer", () => {
  const env = { DODO_API_KEY: "k", DODO_ENVIRONMENT: "test_mode" } as unknown as CloudflareEnv;
  const payment = {
    customer: { customer_id: "cus_1", email: "Owner@Example.com" },
    billing: { country: "IN", state: "KA", city: "Bengaluru", street: "1 Road", zipcode: "560001" },
  };
  afterEach(() => vi.unstubAllGlobals());

  it("names the customer and fills the address when the signed-in builder paid", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(payment)));
    expect(await returningPayer(env, "pay_1", "owner@example.com")).toEqual({
      customerId: "cus_1",
      billing: payment.billing,
    });
  });

  it("gives a plain checkout when another admin of the org paid", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(payment)));
    expect(await returningPayer(env, "pay_1", "admin@example.com")).toBeNull();
  });

  it("gives a plain checkout when there is no earlier payment or Dodo fails", async () => {
    const fetch = vi.fn(async () => new Response("no", { status: 404 }));
    vi.stubGlobal("fetch", fetch);
    expect(await returningPayer(env, null, "owner@example.com")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(await returningPayer(env, "pay_1", "owner@example.com")).toBeNull();
  });
});
