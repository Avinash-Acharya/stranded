// WHAT A PAYMENT EVENT LOOKS LIKE ONCE THE PROCESSOR IS FORGOTTEN.
//
// Everything past this file deals in these four facts and nothing else, which
// is the whole reason adding Razorpay or Polar later is a new file rather than
// a rewrite: a second processor writes a second `verify` and a second
// `normalize`, and the ledger, the matching and the granting never learn that
// it exists.

/** The four state changes that matter. A processor emits dozens of event
 *  types; these are the ones that change what somebody may do. */
export type NormalizedEventType =
  /** First payment. The ONLY one that says who is paying. */
  | "subscribed"
  /** A later period was paid for. */
  | "renewed"
  /** They stopped. Existing runs are theirs; no more will be granted. */
  | "cancelled"
  /** A charge did not go through. Recorded and shown, never acted on - see
   *  the note on `payment_failed` in schema.ts. */
  | "payment_failed"
  /** The builder refunded them, or lost a chargeback (23 Sep 2026). Recorded
   *  as a revocation AND whatever runs they had left are taken away. */
  | "refunded";

export type NormalizedEvent = {
  /** The processor's own event id, for deduplication. */
  id: string;
  type: NormalizedEventType;
  /** The provider's own type string, kept so a delivery can be found again in
   *  their dashboard. */
  rawType: string;
  /** Set ONLY on a first checkout: the `end_user.id` we put in the checkout
   *  URL, echoed back. Everything else has to be matched through a binding
   *  this value created. */
  clientReferenceId: string | null;
  providerCustomerId: string | null;
  providerSubscriptionId: string | null;
  /** The one payment (Stripe's `pi_...`). A one-off Payment Link creates no
   *  Customer unless the builder set `customer_creation=always`, so for a pack
   *  this is the only key its later refund or dispute carries (26 Sep 2026). */
  providerPaymentId?: string | null;
  /** The payer's billing email. Used for ONE thing: letting a builder resolve
   *  a payment we could not match. Never used to match automatically. */
  payerEmail: string | null;
  amount: number | null;
  currency: string | null;
  /** The billing period this payment covers, when the processor says. Used to
   *  build the grant key, so two events describing one month grant once. */
  periodStart: Date | null;
  periodEnd: Date | null;
  occurredAt: Date;
  /** A first checkout that started a FREE TRIAL: the subscription exists and
   *  nothing was charged. It says who the customer is but proves nothing
   *  about what they will pay, so it binds and grants nothing. */
  trial?: boolean;
};

export type VerifyResult =
  | { ok: true; event: NormalizedEvent }
  /** `ignored` separates "this was genuinely from you and we do not care about
   *  it" from "this failed verification". The first is a 200 and a quiet log;
   *  the second is a 400 the builder needs to see. Collapsing them would mean
   *  either alarming people about events they chose to send, or swallowing a
   *  real signature failure. */
  | { ok: true; event: null; ignored: string }
  | { ok: false; error: string };

export type ProviderAdapter = {
  name: string;
  /** Raw body in, normalized event out. Takes the BODY AS TEXT, never a parsed
   *  object: every signature scheme signs the exact bytes, and a JSON round
   *  trip reorders keys and drops whitespace, which is the single most common
   *  way this goes wrong. */
  verify(input: {
    rawBody: string;
    headers: Headers;
    signingSecret: string;
    now?: Date;
  }): Promise<VerifyResult>;
};
