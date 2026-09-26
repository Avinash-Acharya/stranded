import { timingSafeEqual } from "../secret-box";
import type { NormalizedEvent, ProviderAdapter, VerifyResult } from "./types";

// STRIPE, VERIFIED BY HAND.
//
// Every rule below was read off Stripe's own documentation on 17 Sep 2026, not
// recalled - the repository rule is that a comment asserting vendor behaviour
// is not evidence of it, and this is the file where being wrong costs money.
// What the docs say, in their words:
//
//   "The `Stripe-Signature` header included in each signed event contains a
//    timestamp and one or more signatures that you must verify. The timestamp
//    has a `t=` prefix, and each signature has a scheme prefix."
//   "Stripe generates signatures using a hash-based message authentication
//    code (HMAC) with SHA-256. To prevent downgrade attacks, ignore all
//    schemes that aren't `v1`."
//   "The `signed_payload` string is created by concatenating: the timestamp
//    (as a string), the character `.`, the actual JSON payload."
//   "To protect against timing attacks, use a constant-time-string comparison."
//   "Our libraries have a default tolerance of 5 minutes... Don't use a
//    tolerance value of `0`."
//
// THE HEADER CAN CARRY MORE THAN ONE v1, and missing that would be a live
// outage rather than a bug: "You can have multiple signatures with the same
// scheme-secret pair when you roll an endpoint's secret, and keep the previous
// secret active for up to 24 hours." A builder rotating their secret sends two
// signatures, and an implementation that checks only the first rejects half of
// them. So every v1 is checked and any match wins.

const TOLERANCE_SECONDS = 300;

/** Stripe's own event types, mapped to the four that mean something here. */
const EVENT_MAP: Record<string, NormalizedEvent["type"]> = {
  "checkout.session.completed": "subscribed",
  // A bank debit (ACH, SEPA, BACS) completes the checkout "unpaid" and sends
  // this once the money actually clears - same session object, now "paid".
  "checkout.session.async_payment_succeeded": "subscribed",
  "invoice.paid": "renewed",
  "invoice.payment_succeeded": "renewed",
  "customer.subscription.deleted": "cancelled",
  "invoice.payment_failed": "payment_failed",
  "charge.refunded": "refunded",
  "charge.dispute.created": "refunded",
};

function hex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

/** "t=123,v1=abc,v1=def,v0=ghi" -> the timestamp and every v1. */
export function parseStripeSignature(
  header: string,
): { timestamp: number; signatures: string[] } | null {
  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    // `split("=", 2)` would drop everything after a second `=`; a signature is
    // hex and has none, but parsing defensively costs nothing here.
    const index = part.indexOf("=");
    if (index < 0) continue;
    const prefix = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (prefix === "t") {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) timestamp = parsed;
    } else if (prefix === "v1") {
      // v0 is deliberately dropped: the docs call it a fake scheme sent on
      // test events, and accepting any scheme but v1 is the downgrade attack
      // they warn about.
      signatures.push(value);
    }
  }
  if (timestamp === null || signatures.length === 0) return null;
  return { timestamp, signatures };
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asDate(seconds: unknown): Date | null {
  const value = asNumber(seconds);
  return value === null ? null : new Date(value * 1000);
}

/**
 * An id that may be a bare string or an expanded object.
 *
 * Stripe returns `"customer": "cus_123"` normally and
 * `"customer": { "id": "cus_123", ... }` when the account has expansion
 * configured on the endpoint. Reading only the string shape works right up
 * until a builder turns expansion on, and then every payment silently becomes
 * unmatched.
 */
function asId(value: unknown): string | null {
  if (typeof value === "string") return value || null;
  if (value && typeof value === "object") return asString((value as { id?: unknown }).id);
  return null;
}

/**
 * Where an invoice keeps its subscription - which MOVED.
 *
 * Older API versions put it at `invoice.subscription`. Current ones nest it at
 * `invoice.parent.subscription_details.subscription`, and the current Invoice
 * reference has no top-level `subscription` field at all. The payload's shape
 * is fixed by the BUILDER'S account API version, which we neither control nor
 * can ask about, so both shapes are read and the first one found wins.
 */
function invoiceSubscription(invoice: Record<string, unknown>): string | null {
  const direct = asId(invoice.subscription);
  if (direct) return direct;
  const parent = invoice.parent as { subscription_details?: { subscription?: unknown } } | null;
  return asId(parent?.subscription_details?.subscription);
}

/**
 * The service period an invoice PAYS FOR, read off its line items (24 Sep 2026).
 *
 * NOT `invoice.period_start`/`period_end`. Stripe's Invoice reference says to
 * "use the line item period to get the service period for each price", and on
 * a renewal the invoice-level fields describe the period that just ENDED - so
 * an expiry built from them ended each paid month six hours after it began.
 * The latest-ending line wins, which is the subscription item on an invoice
 * that also carries a proration.
 */
function invoiceServicePeriod(invoice: Record<string, unknown>): {
  start: Date | null;
  end: Date | null;
} {
  const lines = (invoice.lines as { data?: unknown } | undefined)?.data;
  let start: number | null = null;
  let end: number | null = null;
  for (const line of Array.isArray(lines) ? lines : []) {
    const period = (line as { period?: { start?: unknown; end?: unknown } } | null)?.period;
    const s = asNumber(period?.start);
    const e = asNumber(period?.end);
    if (s === null || e === null) continue;
    if (end === null || e > end) {
      start = s;
      end = e;
    }
  }
  if (start !== null && end !== null) {
    return { start: new Date(start * 1000), end: new Date(end * 1000) };
  }
  // No lines in the payload. The invoice's own period_end is the boundary the
  // new period starts at, so it still names this renewal uniquely for the
  // grant key; the expiry then counts one period from the payment.
  return { start: asDate(invoice.period_end), end: null };
}

export const stripeAdapter: ProviderAdapter = {
  name: "stripe",

  async verify({ rawBody, headers, signingSecret, now }): Promise<VerifyResult> {
    const header = headers.get("stripe-signature");
    if (!header) return { ok: false, error: "missing Stripe-Signature header" };

    const parsed = parseStripeSignature(header);
    if (!parsed) return { ok: false, error: "malformed Stripe-Signature header" };

    // Replay protection. The timestamp is inside the signed payload, so it
    // cannot be edited without breaking the signature - which is what makes
    // checking it worth anything.
    const nowSeconds = Math.floor((now?.getTime() ?? Date.now()) / 1000);
    const age = Math.abs(nowSeconds - parsed.timestamp);
    if (age > TOLERANCE_SECONDS) {
      return { ok: false, error: `timestamp outside tolerance (${age}s)` };
    }

    const expected = await hmacSha256Hex(signingSecret, `${parsed.timestamp}.${rawBody}`);
    // EVERY candidate is compared, and the loop is not short-circuited early
    // on a match for the same reason the comparison is constant-time.
    let matched = false;
    for (const candidate of parsed.signatures) {
      if (timingSafeEqual(expected, candidate)) matched = true;
    }
    if (!matched) return { ok: false, error: "signature mismatch" };

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return { ok: false, error: "body is not JSON" };
    }

    const id = asString(body.id);
    const rawType = asString(body.type);
    if (!id || !rawType) return { ok: false, error: "event has no id or type" };

    const mapped = EVENT_MAP[rawType];
    if (!mapped) return { ok: true, event: null, ignored: rawType };

    const data = (body.data as { object?: Record<string, unknown> } | undefined)?.object ?? {};
    const occurredAt = asDate(body.created) ?? new Date();

    if (rawType === "checkout.session.completed" || rawType === "checkout.session.async_payment_succeeded") {
      // Nothing paid yet - a bank debit still clearing (the async event
      // follows), a $0 setup session, an abandoned one - grants nothing.
      const paymentStatus = asString(data.payment_status);
      if (paymentStatus === "unpaid") {
        return { ok: true, event: null, ignored: `${rawType} (unpaid)` };
      }
      const details = data.customer_details as { email?: unknown } | undefined;
      return {
        ok: true,
        event: {
          id,
          type: "subscribed",
          rawType,
          clientReferenceId: asString(data.client_reference_id),
          providerCustomerId: asId(data.customer),
          providerSubscriptionId: asId(data.subscription),
          providerPaymentId: asId(data.payment_intent),
          payerEmail: asString(details?.email) ?? asString(data.customer_email),
          amount: asNumber(data.amount_total),
          currency: asString(data.currency),
          periodStart: null,
          periodEnd: null,
          occurredAt,
          // A free trial: the subscription exists and nothing was charged.
          trial: paymentStatus === "no_payment_required" && Boolean(asId(data.subscription)),
        },
      };
    }

    if (rawType === "invoice.paid" || rawType === "invoice.payment_succeeded") {
      // THE DOUBLE-GRANT. A new subscription fires BOTH
      // `checkout.session.completed` and an `invoice.paid` whose
      // `billing_reason` is `subscription_create` - two real, distinct events
      // for one month. Dropping the invoice one here is the first guard; the
      // grant key in the ledger is the second, and it is the one that holds
      // when a processor we have never seen does the same thing under
      // different names.
      const reason = asString(data.billing_reason);
      if (reason === "subscription_create") {
        return { ok: true, event: null, ignored: `${rawType} (subscription_create)` };
      }
      const period = invoiceServicePeriod(data);
      return {
        ok: true,
        event: {
          id,
          type: "renewed",
          rawType,
          clientReferenceId: null,
          providerCustomerId: asId(data.customer),
          providerSubscriptionId: invoiceSubscription(data),
          payerEmail: asString(data.customer_email),
          amount: asNumber(data.amount_paid),
          currency: asString(data.currency),
          periodStart: period.start,
          periodEnd: period.end,
          occurredAt,
        },
      };
    }

    if (rawType === "invoice.payment_failed") {
      return {
        ok: true,
        event: {
          id,
          type: "payment_failed",
          rawType,
          clientReferenceId: null,
          providerCustomerId: asId(data.customer),
          providerSubscriptionId: invoiceSubscription(data),
          payerEmail: asString(data.customer_email),
          amount: asNumber(data.amount_due),
          currency: asString(data.currency),
          periodStart: null,
          periodEnd: null,
          occurredAt,
        },
      };
    }

    if (rawType === "charge.refunded" || rawType === "charge.dispute.created") {
      // A Charge for a refund, a Dispute for a chargeback - the dispute names
      // its charge, but only the charge's customer is on the refund. Both
      // resolve through the customer's binding, which the first checkout wrote.
      return {
        ok: true,
        event: {
          id,
          type: "refunded",
          rawType,
          clientReferenceId: null,
          providerCustomerId: asId(data.customer),
          providerSubscriptionId: null,
          // Both a Charge and a Dispute name their PaymentIntent.
          providerPaymentId: asId(data.payment_intent),
          payerEmail: null,
          amount: asNumber(data.amount_refunded) ?? asNumber(data.amount),
          currency: asString(data.currency),
          periodStart: null,
          periodEnd: null,
          occurredAt,
        },
      };
    }

    // customer.subscription.deleted - the object IS the subscription.
    return {
      ok: true,
      event: {
        id,
        type: "cancelled",
        rawType,
        clientReferenceId: null,
        providerCustomerId: asId(data.customer),
        providerSubscriptionId: asString(data.id),
        payerEmail: null,
        amount: null,
        currency: null,
        periodStart: null,
        periodEnd: null,
        occurredAt,
      },
    };
  },
};

export const PROVIDERS: Record<string, ProviderAdapter> = {
  stripe: stripeAdapter,
};
