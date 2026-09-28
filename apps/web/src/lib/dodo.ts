import { timingSafeEqual } from "./secret-box";

/**
 * DODO PAYMENTS - LAYER 1 ONLY (21 Sep 2026). Stranded billing its own
 * builders, through Stranded's own merchant account, with Stranded's own API
 * key.
 *
 * READ THIS BEFORE "FIXING" THE FACT THAT THIS FILE HOLDS A WRITE-CAPABLE
 * PAYMENT CREDENTIAL. CLAUDE.md says "No Stripe API keys, restricted or
 * otherwise. Inbound webhooks only." That rule governs LAYER 2 - a builder's
 * own customers paying the builder, through the builder's own processor,
 * money Stranded never touches and must never be able to touch, because an
 * India-based entity cannot act as a payment aggregator. Nothing here goes
 * near that. This is the ordinary, boring thing every SaaS does: charge your
 * own customers on your own account. The two layers share a word and nothing
 * else, and conflating them in either direction is the mistake this paragraph
 * exists to prevent.
 *
 * WHY DODO RATHER THAN STRIPE, for this half. Dodo is merchant of record:
 * they own the transaction, calculate and remit sales tax and VAT in the
 * buyer's jurisdiction, and hand us a settled amount. Their API makes that
 * structural rather than optional - `tax_category` is a REQUIRED field on a
 * product, which is not a shape a pure gateway would have. For an India-based
 * entity selling software to builders in thirty countries, that is the
 * difference between a payments integration and a tax department.
 *
 * WHY NOT THE `dodopayments` SDK. It is a Node-targeted client and this runs
 * on Workers; the two calls we make are a POST and an HMAC, which is less
 * code than the shim would be. Both are written against Dodo's published API
 * rather than from memory - the checkout shape from `POST /checkouts` in
 * their TypeScript SDK reference, the signature scheme from their webhooks
 * page, which states outright that they follow Standard Webhooks. Re-verify
 * before changing either; a doc asserting vendor behaviour is not evidence of
 * it (CLAUDE.md).
 *
 * WHY NOT DODO'S OWN CREDIT ENTITLEMENTS, which exist and would hold the
 * balance for us. Three reasons, in order of weight: the deduction is
 * computed from facts that only exist on our side (active end users, runs on
 * our Durable Objects), so we would compute locally and then push - the same
 * failure mode that made their usage meters wrong for this; the gate that
 * refuses work has to read a balance on the hot path, and a remote balance is
 * a network call to refuse a run; and adopting their credit model commits our
 * pricing to its shape before we know our own. The wallet is ~120 lines and
 * reversible. See `wallet.ts`.
 */

/** Dodo's two environments. Live is the default so a missing variable fails
 *  closed into "real money" rather than silently taking test payments that
 *  never arrive. */
function apiBase(env: CloudflareEnv): string {
  return env.DODO_ENVIRONMENT === "test_mode"
    ? "https://test.dodopayments.com"
    : "https://live.dodopayments.com";
}

export type CheckoutResult =
  | { ok: true; checkoutUrl: string; sessionId: string }
  | { ok: false; error: string };

/** A builder who has paid before (25 Sep 2026). Without it every top-up
 *  checkout asked for the card, name and address again, although Dodo had the
 *  card saved all along: a checkout only shows saved methods when it names
 *  the customer. */
export interface ReturningPayer {
  customerId: string;
  billing: { country: string; state?: string; city?: string; street?: string; zipcode?: string } | null;
}

/**
 * The payer behind one earlier payment of this org, read from Dodo - but only
 * when it is the signed-in builder. An org's other admin must not be shown
 * the owner's card, phone and address, so a payment made from another email
 * gives the plain checkout. Never throws: a failed read is a blank checkout.
 */
export async function returningPayer(
  env: CloudflareEnv,
  paymentId: string | null,
  email: string,
): Promise<ReturningPayer | null> {
  if (!env.DODO_API_KEY || !paymentId) return null;
  try {
    const res = await fetch(`${apiBase(env)}/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Bearer ${env.DODO_API_KEY}` },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      customer?: { customer_id?: unknown; email?: unknown };
      billing?: Record<string, unknown> | null;
    };
    const id = body.customer?.customer_id;
    const payerEmail = body.customer?.email;
    if (typeof id !== "string" || typeof payerEmail !== "string") return null;
    if (payerEmail.toLowerCase() !== email.toLowerCase()) return null;
    const b = body.billing;
    const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
    return {
      customerId: id,
      billing: b && str(b.country)
        ? { country: str(b.country)!, state: str(b.state), city: str(b.city), street: str(b.street), zipcode: str(b.zipcode) }
        : null,
    };
  } catch {
    return null;
  }
}

/** Checkout fields for a returning payer: their saved card, details filled in. */
function payerFields(payer: ReturningPayer | null | undefined) {
  if (!payer) return {};
  return {
    customer: { customer_id: payer.customerId },
    show_saved_payment_methods: true,
    ...(payer.billing ? { billing_address: payer.billing } : {}),
  };
}

/**
 * Start a hosted checkout for one wallet top-up.
 *
 * `POST /checkouts` with a single-item cart. The product is a pay-what-you-
 * want one-time product configured once in the Dodo dashboard, which is why
 * `amount` travels per-session rather than there being one product per
 * top-up size - a fixed ladder of products would mean a dashboard change
 * every time somebody wants to add $37.
 *
 * `metadata.organizationId` IS THE ENTIRE BINDING between a payment and a
 * builder, and it is why this route exists at all rather than a static
 * payment link. The webhook has no session and no cookie; the only reason it
 * can tell whose wallet to credit is that we put the id there on the way out.
 * It is echoed back verbatim on the payment event. Never send anything else -
 * a name or an email here would be a person's data travelling to a third
 * party for no purpose, and the id is opaque.
 */
export async function createTopupCheckout(
  env: CloudflareEnv,
  params: { organizationId: string; amountCents: number; returnUrl: string; payer?: ReturningPayer | null },
): Promise<CheckoutResult> {
  const apiKey = env.DODO_API_KEY;
  const productId = env.DODO_TOPUP_PRODUCT_ID;
  if (!apiKey || !productId) {
    return { ok: false, error: "Top-ups are not configured yet." };
  }
  try {
    const res = await fetch(`${apiBase(env)}/checkouts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        product_cart: [{ product_id: productId, quantity: 1, amount: params.amountCents }],
        return_url: params.returnUrl,
        metadata: { organizationId: params.organizationId },
        ...payerFields(params.payer),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      // Never echoed to the builder - a processor's error body is not written
      // for them and can carry anything. The caller logs, they get a sentence.
      return { ok: false, error: `Dodo responded ${res.status}` };
    }
    const body = (await res.json()) as { checkout_url?: string; session_id?: string };
    if (!body.checkout_url || !body.session_id) {
      return { ok: false, error: "Dodo returned no checkout URL" };
    }
    return { ok: true, checkoutUrl: body.checkout_url, sessionId: body.session_id };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "checkout failed" };
  }
}

/**
 * Start a hosted checkout that AUTHORIZES A PAYMENT METHOD and charges
 * nothing (auto top-up, 21 Sep 2026).
 *
 * WHY A SUBSCRIPTION FOR SOMETHING THAT IS NOT A SUBSCRIPTION. Charging a
 * card when the cardholder is not present needs a mandate, and Dodo's
 * primitive for that is an on-demand subscription: `mandate_only: true`
 * authorizes the method without taking money, and later charges name their
 * own amount against it. The recurring product it hangs off is priced at
 * zero and never bills on its own schedule - it exists because the mandate
 * needs something in the cart, not because anybody is subscribing to
 * anything.
 *
 * THIS IS THE ONE PLACE STRANDED CAN TAKE MONEY WITHOUT A HUMAN PRESENT, so
 * it is the one place worth being loud about: the builder crosses a hosted
 * Dodo page and approves the mandate themselves, the arming is opt-in, and
 * `auto_topup` carries both a ceiling per charge and a cooldown. See
 * `maybeAutoTopUp`.
 */
const CHECKOUT_THEME = {
  font_primary_url: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap",
  radius: "6px",
  light: {
    bg_primary: "#ffffff",
    bg_secondary: "#f4f4f4",
    text_primary: "#0c0a09",
    text_secondary: "#57534e",
    border_primary: "rgba(12,10,9,0.22)",
    border_secondary: "rgba(12,10,9,0.12)",
    button_primary: "#1c1917",
    button_primary_hover: "#292524",
    button_text_primary: "#fafaf9",
    input_focus_border: "#1c1917",
  },
  dark: {
    bg_primary: "#1c1a18",
    bg_secondary: "#0a0a0a",
    text_primary: "#e7e5e4",
    text_secondary: "#a8a29e",
    border_primary: "rgba(231,229,228,0.2)",
    border_secondary: "rgba(231,229,228,0.12)",
    button_primary: "#e7e5e4",
    button_primary_hover: "#d6d3d1",
    button_text_primary: "#0c0a09",
    input_focus_border: "#e7e5e4",
  },
};

export async function createMandateCheckout(
  env: CloudflareEnv,
  params: {
    organizationId: string;
    returnUrl: string;
    initialCents?: number;
    payer?: ReturningPayer | null;
    /** The page's own theme, for a checkout embedded in it. */
    theme?: "light" | "dark";
  },
): Promise<CheckoutResult> {
  const apiKey = env.DODO_API_KEY;
  const productId = env.DODO_MANDATE_PRODUCT_ID;
  if (!apiKey || !productId) {
    return { ok: false, error: "Auto top-up is not configured yet." };
  }
  try {
    const res = await fetch(`${apiBase(env)}/checkouts`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        product_cart: [{ product_id: productId, quantity: 1 }],
        return_url: params.returnUrl,
        metadata: { organizationId: params.organizationId },
        ...payerFields(params.payer),
        // Mandate only, unless the caller asks for a first top-up with it
        // (the go-live checkout; the setup wall until 28 Sep 2026): a $0 checkout read as
        // "paying nothing" and left the wallet empty, so the agent was paused
        // the moment setup ended. The first charge credits the wallet through
        // the same `payment.succeeded` webhook, via this checkout's metadata.
        subscription_data: {
          on_demand: params.initialCents
            ? {
                mandate_only: false,
                product_price: params.initialCents,
                product_currency: "USD",
                product_description: "Stranded wallet credit",
              }
            : { mandate_only: true },
        },
        // The go-live page embeds this checkout inline (28 Sep 2026), so it
        // wears the app's look. Dodo takes hex/rgb, not oklch: these are the
        // globals.css tokens (--card, --page-bg, --foreground,
        // --muted-foreground, --border, --primary) converted by hand.
        // `theme` because an embedded frame otherwise follows the OS, and the
        // app defaults to light: a dark-OS builder got a dark form on a light
        // page. Absent (the Billing page's hosted checkout), Dodo's default.
        customization: { theme_config: CHECKOUT_THEME, ...(params.theme ? { theme: params.theme } : {}) },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false, error: `Dodo responded ${res.status}` };
    const body = (await res.json()) as { checkout_url?: string; session_id?: string };
    if (!body.checkout_url || !body.session_id) {
      return { ok: false, error: "Dodo returned no checkout URL" };
    }
    return { ok: true, checkoutUrl: body.checkout_url, sessionId: body.session_id };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "checkout failed" };
  }
}

/**
 * Read a mandate straight from Dodo (`GET /subscriptions/{id}`), so the setup
 * wall can confirm the moment the builder is sent back rather than waiting on
 * the `subscription.active` webhook, which trailed the redirect by long
 * enough to read as broken (25 Sep 2026). The webhook still arms it too;
 * `attachMandate` is idempotent.
 */
export async function readMandate(
  env: CloudflareEnv,
  subscriptionId: string,
): Promise<{ status: string; organizationId: string | null; paid: boolean } | null> {
  if (!env.DODO_API_KEY) return null;
  const init = { headers: { Authorization: `Bearer ${env.DODO_API_KEY}` }, signal: AbortSignal.timeout(10_000) };
  const id = encodeURIComponent(subscriptionId);
  try {
    // The subscription sits at `pending` for a while after its first payment
    // has already succeeded (measured 25 Sep 2026, test mode: 17 checks over
    // ~30s, all pending, payment long done), so the payment is read too.
    const [subRes, payRes] = await Promise.all([
      fetch(`${apiBase(env)}/subscriptions/${id}`, init),
      fetch(`${apiBase(env)}/payments?subscription_id=${id}`, init),
    ]);
    if (!subRes.ok) return null;
    const body = (await subRes.json()) as { status?: unknown; metadata?: { organizationId?: unknown } };
    const payments = payRes.ok ? ((await payRes.json()) as { items?: { status?: unknown }[] }).items ?? [] : [];
    return {
      status: typeof body.status === "string" ? body.status : "",
      organizationId: typeof body.metadata?.organizationId === "string" ? body.metadata.organizationId : null,
      paid: payments.some((p) => p.status === "succeeded"),
    };
  } catch {
    return null;
  }
}

/**
 * Charge an authorized mandate. The only call in this product that moves
 * money with nobody watching.
 *
 * NOTHING IS CREDITED HERE. A successful charge produces the same
 * `payment.succeeded` webhook a manual top-up does, and the wallet row is
 * written there, keyed on the payment id - so a charge whose response is lost
 * in transit still credits exactly once when the webhook lands, and a retry
 * of this call cannot double-credit even if it double-charges. The guard
 * against double-CHARGING is the caller's cooldown, which is a different
 * problem and solved in a different place on purpose.
 */
/** `metadata.source` on an unattended recharge - see `autoChargeUnwanted`. */
export const AUTO_TOPUP_SOURCE = "auto-topup";

export async function chargeOnDemand(
  env: CloudflareEnv,
  params: { subscriptionId: string; amountCents: number; organizationId: string },
): Promise<{ ok: true; paymentId: string | null } | { ok: false; error: string }> {
  const apiKey = env.DODO_API_KEY;
  if (!apiKey) return { ok: false, error: "Payments are not configured yet." };
  try {
    const res = await fetch(
      `${apiBase(env)}/subscriptions/${encodeURIComponent(params.subscriptionId)}/charge`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          product_price: params.amountCents,
          product_description: "Stranded credit (automatic top-up)",
          // Same binding as the manual path - the webhook has no session and
          // this is the only reason it can tell whose wallet to credit.
          // `source` lets it refund a charge a manual top-up overtook.
          metadata: { organizationId: params.organizationId, source: AUTO_TOPUP_SOURCE },
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) return { ok: false, error: `Dodo responded ${res.status}` };
    const body = (await res.json()) as { payment_id?: string };
    return { ok: true, paymentId: body.payment_id ?? null };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "charge failed" };
  }
}

/**
 * Refund one payment in full (`POST /refunds`, `items` omitted = whole
 * payment, per Dodo's API reference). Used only by a builder withdrawing
 * their own unspent balance - see `withdraw.ts`. The wallet side is written
 * by the caller; `refund.succeeded` then finds it already done.
 */
export async function refundPayment(
  env: CloudflareEnv,
  paymentId: string,
): Promise<{ ok: true; refundId: string | null } | { ok: false; error: string }> {
  const apiKey = env.DODO_API_KEY;
  if (!apiKey) return { ok: false, error: "Payments are not configured yet." };
  try {
    const res = await fetch(`${apiBase(env)}/refunds`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ payment_id: paymentId, reason: "Builder withdrew unspent Stranded wallet balance" }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false, error: `Dodo responded ${res.status}` };
    const body = (await res.json()) as { refund_id?: string; status?: string };
    if (body.status === "failed") return { ok: false, error: "Dodo refused the refund" };
    return { ok: true, refundId: body.refund_id ?? null };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "refund failed" };
  }
}

/** Five minutes, the Standard Webhooks recommendation and the same tolerance
 *  the Stripe adapter uses. Wide enough for clock skew, narrow enough that a
 *  captured delivery is not replayable tomorrow. */
const TOLERANCE_SECONDS = 300;

async function hmacSha256Base64(key: ArrayBuffer, message: string): Promise<string> {
  const imported = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", imported, new TextEncoder().encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

/**
 * THE SECRET'S KEY MATERIAL. Standard Webhooks specifies a `whsec_`-prefixed,
 * base64-encoded secret whose DECODED bytes are the HMAC key, and Dodo says
 * they follow that spec - but their own "manual verification" prose just says
 * "using your webhook secret key", which is ambiguous about the decode.
 *
 * Rather than guess: if it carries the spec's prefix it is treated as the
 * spec says, and anything else is used as raw UTF-8. That is three lines and
 * removes the guess entirely, which is worth more here than elsewhere because
 * getting it wrong fails in the direction of rejecting genuine payments.
 */
export function keyMaterial(secret: string): ArrayBuffer {
  if (secret.startsWith("whsec_")) {
    const raw = atob(secret.slice("whsec_".length));
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes.buffer;
  }
  return new TextEncoder().encode(secret).buffer as ArrayBuffer;
}

/** "v1,abc v1,def" -> ["abc", "def"]. Space-delimited, versioned, and there
 *  can be MORE THAN ONE - which is the whole reason this returns a list. A
 *  secret mid-roll is signed with both, and checking only the first rejects
 *  half the deliveries: the same lesson the Stripe adapter learned from
 *  Stripe's own docs, arrived at independently by the same spec. */
export function parseWebhookSignature(header: string): string[] {
  return header
    .split(" ")
    .map((part) => part.trim())
    .filter((part) => part.startsWith("v1,"))
    .map((part) => part.slice(3));
}

/** The events this product acts on. See the switch in `verifyDodoWebhook`. */
const HANDLED_EVENTS = new Set([
  "payment.succeeded",
  "subscription.active",
  "subscription.cancelled",
  "subscription.expired",
  "subscription.on_hold",
  // Money going back out (23 Sep 2026). Each one reverses the credit its
  // payment bought - see the route. `dispute.opened` is not here: the
  // outcome is not known yet, and most disputes are resolved one way or the
  // other before a builder could spend the difference.
  "refund.succeeded",
  // Only matters for a withdrawal, which debits before the refund settles.
  "refund.failed",
  "dispute.lost",
  "dispute.accepted",
]);

export type DodoVerifyResult =
  | { ok: true; event: DodoEvent }
  | { ok: true; event: null; ignored: string }
  | { ok: false; error: string };

export interface DodoEvent {
  /** The `webhook-id` header. The idempotency key Dodo's own docs name. */
  id: string;
  type: string;
  organizationId: string | null;
  /** The amount CHARGED, in the buyer's own currency and minor units, tax
   *  included. Almost never the number to credit - see `creditableCents`. */
  amountCents: number | null;
  currency: string | null;
  /** Tax inside `amountCents`, same currency. */
  taxCents: number | null;
  /** What Dodo settles to US, in `settlementCurrency`. This is the pair that
   *  matters: the wallet is denominated in USD and a buyer may pay in any
   *  currency Dodo supports. */
  settlementAmountCents: number | null;
  settlementTaxCents: number | null;
  settlementCurrency: string | null;
  paymentId: string | null;
  /** Set on the subscription events, and on a payment made against a mandate.
   *  The handle `chargeOnDemand` needs, and the thing an arming has to store
   *  before any automatic charge is possible. */
  subscriptionId: string | null;
  /** Refund or dispute events: their own id, the key their reversal is
   *  recorded under so a redelivery reverses once. */
  reversalId: string | null;
  /** Refund or dispute events: the amount going back, in `currency`. */
  reversalAmountCents: number | null;
  /** A payment `chargeOnDemand` started with nobody present. */
  autoTopup: boolean;
  /** When Dodo created the payment - for a mandate charge on an Indian card,
   *  two days before it succeeds. */
  createdAt: Date | null;
}

/**
 * Verify one Dodo delivery and pull out the four things Layer 1 cares about.
 *
 * The signed content is `${webhook-id}.${webhook-timestamp}.${rawBody}` - the
 * RAW body, read once and never re-serialised, for the reason the Layer 2
 * hooks route already states at length: parsing and re-encoding reorders keys
 * and drops whitespace, and every signature scheme signs exact bytes.
 */
export async function verifyDodoWebhook(params: {
  rawBody: string;
  headers: Headers;
  signingSecret: string;
  now?: Date;
}): Promise<DodoVerifyResult> {
  const id = params.headers.get("webhook-id");
  const timestamp = params.headers.get("webhook-timestamp");
  const signature = params.headers.get("webhook-signature");
  if (!id || !timestamp || !signature) {
    return { ok: false, error: "missing webhook-id, webhook-timestamp or webhook-signature" };
  }

  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return { ok: false, error: "malformed webhook-timestamp" };
  const nowSeconds = Math.floor((params.now?.getTime() ?? Date.now()) / 1000);
  const age = Math.abs(nowSeconds - ts);
  if (age > TOLERANCE_SECONDS) {
    return { ok: false, error: `timestamp outside tolerance (${age}s)` };
  }

  const expected = await hmacSha256Base64(
    keyMaterial(params.signingSecret),
    `${id}.${timestamp}.${params.rawBody}`,
  );
  // Every candidate compared, no early exit on a match - same reason the
  // comparison itself is constant-time.
  let matched = false;
  for (const candidate of parseWebhookSignature(signature)) {
    if (timingSafeEqual(expected, candidate)) matched = true;
  }
  if (!matched) return { ok: false, error: "signature mismatch" };

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(params.rawBody) as Record<string, unknown>;
  } catch {
    return { ok: false, error: "body is not JSON" };
  }

  const type = typeof body.type === "string" ? body.type : "";
  // FIVE EVENT TYPES MATTER, and everything else is a 200 and a shrug (see
  // the route).
  //
  //   payment.succeeded      money arrived - the only event that credits.
  //   subscription.active    a mandate was approved; store the handle.
  //   cancelled / expired /
  //   on_hold                the mandate is no longer chargeable. Disarm.
  //
  // `payment.failed` is deliberately NOT here. Nothing was credited, so there
  // is nothing to take back, and disarming on one decline would switch off a
  // builder's auto top-up over a bank's transient refusal. The cooldown is
  // what stops a dead card being retried in a loop.
  if (!HANDLED_EVENTS.has(type)) {
    return { ok: true, event: null, ignored: type || "untyped" };
  }

  const data = (body.data ?? {}) as Record<string, unknown>;
  const metadata = (data.metadata ?? {}) as Record<string, unknown>;
  return {
    ok: true,
    event: {
      id,
      type,
      organizationId: typeof metadata.organizationId === "string" ? metadata.organizationId : null,
      amountCents: typeof data.total_amount === "number" ? data.total_amount : null,
      currency: typeof data.currency === "string" ? data.currency : null,
      taxCents: typeof data.tax === "number" ? data.tax : null,
      settlementAmountCents:
        typeof data.settlement_amount === "number" ? data.settlement_amount : null,
      settlementTaxCents:
        typeof data.settlement_tax === "number" ? data.settlement_tax : null,
      settlementCurrency:
        typeof data.settlement_currency === "string" ? data.settlement_currency : null,
      paymentId: typeof data.payment_id === "string" ? data.payment_id : null,
      subscriptionId: typeof data.subscription_id === "string" ? data.subscription_id : null,
      reversalId:
        typeof data.refund_id === "string"
          ? data.refund_id
          : typeof data.dispute_id === "string"
            ? data.dispute_id
            : null,
      reversalAmountCents: typeof data.amount === "number" ? data.amount : null,
      autoTopup: metadata.source === AUTO_TOPUP_SOURCE,
      createdAt:
        typeof data.created_at === "string" && !Number.isNaN(Date.parse(data.created_at))
          ? new Date(data.created_at)
          : null,
    },
  };
}

/**
 * HOW MANY US CENTS OF WALLET ONE PAYMENT BUYS, or null when that cannot be
 * told from the event.
 *
 * FOUND BY PAYING FOR ONE (22 Sep 2026), which is the only reason it was
 * found at all. A $15.00 top-up paid from India was billed as ₹1,759.67 and
 * credited 175,967 cents - a hundred and seventeen times what was bought -
 * because this read `total_amount` and the wallet is denominated in USD.
 * Every test until then paid in dollars, so every test passed.
 *
 * TWO THINGS ARE WRONG WITH `total_amount` AND BOTH MATTER:
 *
 *   - IT IS IN THE BUYER'S CURRENCY. Dodo is merchant of record, so they
 *     price in whatever the buyer sees and settle to us in ours. `currency`
 *     is right there on the event and was being ignored.
 *   - IT INCLUDES TAX. GST, VAT and sales tax are collected by Dodo and
 *     remitted to a government; none of it is service we owe the builder, so
 *     crediting it would put the buyer's tax authority on our balance sheet
 *     as deferred revenue.
 *
 * So the answer is the SETTLEMENT pair, net of settlement tax - what actually
 * reaches us, in the currency the wallet is kept in. On the payment that
 * exposed this: settlement_amount 1770, settlement_tax 270, settlement
 * currency USD, net 1500 - exactly the $15.00 asked for, arrived at from the
 * event alone.
 *
 * The same-currency fallback exists because the settlement fields are not
 * documented as guaranteed on every event shape, and a USD payment's own
 * total minus its own tax is the identical number. Anything else RETURNS
 * NULL and the route parks it: a payment we cannot price is one a human
 * should look at, and guessing here writes money into a ledger.
 */
export function creditableCents(event: DodoEvent): number | null {
  if (event.settlementCurrency === "USD" && typeof event.settlementAmountCents === "number") {
    const net = event.settlementAmountCents - (event.settlementTaxCents ?? 0);
    return net > 0 ? net : null;
  }
  if (event.currency === "USD" && typeof event.amountCents === "number") {
    const net = event.amountCents - (event.taxCents ?? 0);
    return net > 0 ? net : null;
  }
  return null;
}

/**
 * How much wallet credit a refund or lost dispute takes back (23 Sep 2026).
 *
 * The wallet holds what the ORIGINAL payment credited, in USD. A refund of a
 * USD payment carries a USD amount, so a partial refund takes back that much,
 * capped at what was credited. Any other currency cannot be priced against
 * the credit from the event alone, so the whole credit is reversed - which
 * errs towards the builder holding less than they paid for, never more; the
 * builder can ask for the difference back by hand.
 */
export function reversalCents(event: DodoEvent, credited: number): number {
  if (event.currency === "USD" && typeof event.reversalAmountCents === "number" && event.reversalAmountCents > 0) {
    return Math.min(credited, event.reversalAmountCents);
  }
  return credited;
}
