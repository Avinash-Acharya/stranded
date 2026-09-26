import { describe, expect, it } from "vitest";
import { parseStripeSignature, stripeAdapter } from "./stripe";

// Every expectation here comes from Stripe's own manual-verification
// documentation, read on 17 Sep 2026 rather than recalled. The costly ones to
// get wrong are the two at the bottom: a rolled secret sends TWO v1
// signatures, and a new subscription produces TWO events that each mean one
// month.

const SECRET = "whsec_testsecret";

async function sign(body: string, secret = SECRET, timestamp = 1758000000): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${body}`),
  );
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `t=${timestamp},v1=${hex}`;
}

const NOW = new Date(1758000010 * 1000);

function headers(signature: string): Headers {
  return new Headers({ "stripe-signature": signature });
}

function event(type: string, object: Record<string, unknown>, id = "evt_1") {
  return JSON.stringify({ id, type, created: 1758000000, data: { object } });
}

async function verify(body: string, signature?: string) {
  return stripeAdapter.verify({
    rawBody: body,
    headers: headers(signature ?? (await sign(body))),
    signingSecret: SECRET,
    now: NOW,
  });
}

describe("parseStripeSignature", () => {
  it("pulls the timestamp and every v1", () => {
    const parsed = parseStripeSignature("t=123,v1=aaa,v1=bbb,v0=ccc")!;
    expect(parsed.timestamp).toBe(123);
    expect(parsed.signatures).toEqual(["aaa", "bbb"]);
  });

  // "To prevent downgrade attacks, ignore all schemes that aren't v1."
  it("never accepts a v0-only header", () => {
    expect(parseStripeSignature("t=123,v0=ccc")).toBeNull();
  });

  it("rejects a header with no timestamp", () => {
    expect(parseStripeSignature("v1=aaa")).toBeNull();
  });
});

describe("signature verification", () => {
  it("accepts a correctly signed body", async () => {
    const body = event("customer.subscription.deleted", { id: "sub_1", customer: "cus_1" });
    const result = await verify(body);
    expect(result.ok).toBe(true);
  });

  it("rejects a body signed with a different secret", async () => {
    const body = event("customer.subscription.deleted", { id: "sub_1" });
    const result = await verify(body, await sign(body, "whsec_wrong"));
    expect(result).toMatchObject({ ok: false });
  });

  // The signature covers the exact bytes, so a single changed character must
  // fail even though the JSON still parses.
  it("rejects a body changed after signing", async () => {
    const body = event("customer.subscription.deleted", { id: "sub_1" });
    const signature = await sign(body);
    const tampered = body.replace("sub_1", "sub_2");
    const result = await stripeAdapter.verify({
      rawBody: tampered,
      headers: headers(signature),
      signingSecret: SECRET,
      now: NOW,
    });
    expect(result).toMatchObject({ ok: false });
  });

  it("rejects a replayed event outside the tolerance", async () => {
    const body = event("customer.subscription.deleted", { id: "sub_1" });
    const result = await stripeAdapter.verify({
      rawBody: body,
      headers: headers(await sign(body)),
      signingSecret: SECRET,
      // Six minutes later; the documented tolerance is five.
      now: new Date(1758000000 * 1000 + 6 * 60 * 1000),
    });
    expect(result).toMatchObject({ ok: false });
  });

  // "You can have multiple signatures with the same scheme-secret pair when
  // you roll an endpoint's secret." Checking only the first would reject half
  // of a rolling builder's events.
  it("accepts when the SECOND v1 is the matching one", async () => {
    const body = event("customer.subscription.deleted", { id: "sub_1" });
    const real = (await sign(body)).split("v1=")[1]!;
    const result = await stripeAdapter.verify({
      rawBody: body,
      headers: headers(`t=1758000000,v1=${"0".repeat(64)},v1=${real}`),
      signingSecret: SECRET,
      now: NOW,
    });
    expect(result.ok).toBe(true);
  });

  it("refuses a request with no signature at all", async () => {
    const body = event("invoice.paid", {});
    const result = await stripeAdapter.verify({
      rawBody: body,
      headers: new Headers(),
      signingSecret: SECRET,
      now: NOW,
    });
    expect(result).toMatchObject({ ok: false });
  });
});

describe("normalising events", () => {
  it("reads the reference and the ids off a checkout", async () => {
    const body = event("checkout.session.completed", {
      client_reference_id: "user-1__plan-1",
      customer: "cus_1",
      subscription: "sub_1",
      customer_details: { email: "payer@example.com" },
      amount_total: 500,
      currency: "usd",
      payment_status: "paid",
    });
    const result = await verify(body);
    expect(result).toMatchObject({
      ok: true,
      event: {
        type: "subscribed",
        clientReferenceId: "user-1__plan-1",
        providerCustomerId: "cus_1",
        providerSubscriptionId: "sub_1",
        payerEmail: "payer@example.com",
        amount: 500,
      },
    });
  });

  it("grants nothing for an unpaid checkout", async () => {
    const body = event("checkout.session.completed", {
      client_reference_id: "user-1__plan-1",
      payment_status: "unpaid",
    });
    const result = await verify(body);
    expect(result).toMatchObject({ ok: true, event: null });
  });

  // THE DOUBLE-GRANT. A new subscription fires checkout.session.completed AND
  // an invoice.paid with billing_reason subscription_create. Both are real.
  // Only one is a month.
  it("drops the first invoice of a new subscription", async () => {
    const body = event("invoice.paid", {
      billing_reason: "subscription_create",
      customer: "cus_1",
    });
    const result = await verify(body);
    expect(result).toMatchObject({ ok: true, event: null });
  });

  // The period comes off the LINE ITEM. On a renewal the invoice's own
  // period_start/period_end describe the month that just ended - reading them
  // expired each renewed month six hours in.
  it("treats a cycle invoice as a renewal and reads the period it pays for", async () => {
    const body = event("invoice.paid", {
      billing_reason: "subscription_cycle",
      customer: "cus_1",
      subscription: "sub_1",
      amount_paid: 500,
      currency: "usd",
      period_start: 1753400000,
      period_end: 1756000000,
      lines: { data: [{ period: { start: 1756000000, end: 1758600000 } }] },
    });
    const result = await verify(body);
    expect(result).toMatchObject({
      ok: true,
      event: { type: "renewed", providerSubscriptionId: "sub_1" },
    });
    const { periodStart, periodEnd } = (result as { event: { periodStart: Date; periodEnd: Date } }).event;
    expect(periodStart).toEqual(new Date(1756000000 * 1000));
    expect(periodEnd).toEqual(new Date(1758600000 * 1000));
  });

  it("falls back to the invoice boundary when a payload has no lines", async () => {
    const body = event("invoice.paid", {
      billing_reason: "subscription_cycle",
      customer: "cus_1",
      subscription: "sub_1",
      amount_paid: 500,
      currency: "usd",
      period_start: 1753400000,
      period_end: 1756000000,
    });
    const { periodStart, periodEnd } = (await verify(body) as { event: { periodStart: Date; periodEnd: Date | null } }).event;
    expect(periodStart).toEqual(new Date(1756000000 * 1000));
    expect(periodEnd).toBeNull();
  });

  // The current Invoice reference has no top-level `subscription` - it moved
  // to parent.subscription_details. The payload's shape is fixed by the
  // BUILDER'S account API version, which we do not control, so both work.
  it("finds the subscription under parent on a newer API version", async () => {
    const body = event("invoice.paid", {
      billing_reason: "subscription_cycle",
      customer: "cus_1",
      parent: { subscription_details: { subscription: "sub_nested" } },
    });
    const result = await verify(body);
    expect(result).toMatchObject({
      ok: true,
      event: { providerSubscriptionId: "sub_nested" },
    });
  });

  // Stripe sends an id as a bare string normally and as an object when the
  // endpoint has expansion configured. Reading only the string shape works
  // until a builder turns expansion on and every payment goes unmatched.
  it("reads an expanded customer object as well as a bare id", async () => {
    const body = event("invoice.paid", {
      billing_reason: "subscription_cycle",
      customer: { id: "cus_expanded", object: "customer" },
    });
    const result = await verify(body);
    expect(result).toMatchObject({
      ok: true,
      event: { providerCustomerId: "cus_expanded" },
    });
  });

  it("maps a failed payment without treating it as a cancellation", async () => {
    const body = event("invoice.payment_failed", { customer: "cus_1", subscription: "sub_1" });
    const result = await verify(body);
    expect(result).toMatchObject({ ok: true, event: { type: "payment_failed" } });
  });

  it("maps a deleted subscription to a cancellation", async () => {
    const body = event("customer.subscription.deleted", { id: "sub_1", customer: "cus_1" });
    const result = await verify(body);
    expect(result).toMatchObject({
      ok: true,
      event: { type: "cancelled", providerSubscriptionId: "sub_1" },
    });
  });

  // Signed, genuine, and none of our business. Must be a quiet 200 rather
  // than an error a builder has to investigate.
  it("ignores an event type we do not act on", async () => {
    const body = event("customer.created", { id: "cus_1" });
    const result = await verify(body);
    expect(result).toMatchObject({ ok: true, event: null, ignored: "customer.created" });
  });

  it("rejects a signed body that is not JSON", async () => {
    const result = await verify("not json at all");
    expect(result).toMatchObject({ ok: false });
  });
});

describe("refunds and chargebacks", () => {
  it("turns a refund and a dispute into a revocation for that customer", async () => {
    for (const type of ["charge.refunded", "charge.dispute.created"]) {
      const result = await verify(event(type, { customer: "cus_9", amount_refunded: 500, currency: "usd" }));
      expect(result.ok && result.event?.type).toBe("refunded");
      expect(result.ok && result.event?.providerCustomerId).toBe("cus_9");
    }
  });

  // A one-off Payment Link makes no Customer by default, so a pack's checkout
  // and its refund share nothing but the PaymentIntent.
  it("carries the payment intent on a pack bought with no customer, and on its refund", async () => {
    const paid = await verify(
      event("checkout.session.completed", {
        client_reference_id: "user-1__plan-1",
        customer: null,
        payment_intent: "pi_7",
        amount_total: 500,
        currency: "usd",
        payment_status: "paid",
      }),
    );
    expect(paid.ok && paid.event?.providerCustomerId).toBeNull();
    expect(paid.ok && paid.event?.providerPaymentId).toBe("pi_7");
    for (const type of ["charge.refunded", "charge.dispute.created"]) {
      const back = await verify(event(type, { customer: null, payment_intent: "pi_7", amount: 500, currency: "usd" }));
      expect(back.ok && back.event?.providerPaymentId).toBe("pi_7");
    }
  });
});
