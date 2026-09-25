import { getCloudflareContext } from "@opennextjs/cloudflare";
import { capture as captureAnalytics } from "@/lib/analytics";
import { attachMandate, autoChargeUnwanted, disarmAutoTopup } from "@/lib/auto-topup";
import { syncBillingCredit } from "@/lib/billing";
import { creditableCents, reversalCents, verifyDodoWebhook } from "@/lib/dodo";
import { findWalletEntry, recordWalletEntry } from "@/lib/wallet";
import { refundTopup } from "@/lib/withdraw";

// LAYER 1's WEBHOOK (21 Sep 2026) - Dodo telling us a builder paid US.
//
// A SECOND UNAUTHENTICATED WRITE, and the product now has exactly two. The
// other is `api/hooks/[endpoint]/[secret]`, where a BUILDER's processor
// reports that a customer paid the BUILDER. That one is per-builder, so its
// URL carries an endpoint id and a path secret to say whose it is. This one
// is ours, singular, with one signing secret in the environment - so the URL
// is fixed and the signature is the entire authentication. It is enough: the
// same statement is true of the other route, where the id and the secret only
// ever served to pick which key to verify against.
//
// THE SAME FOUR RULES THAT ROUTE LEARNED THE HARD WAY, restated because they
// are properties of webhook delivery rather than of Stripe:
//
//   - VERIFY OVER THE RAW BODY. `request.text()` once, then parse. Parsing
//     and re-serialising reorders keys and drops whitespace; every signature
//     scheme signs exact bytes.
//   - NEVER REDIRECT. A 3xx counts as a delivery failure.
//   - A FINAL ANSWER IS A 200, whatever it says. Duplicate, ignored, and
//     unmatched are all decisions, not failures, and a non-2xx buys three
//     days of retries of something that will never succeed. Only a missing
//     secret or a bad signature is an error, because those are the two a
//     retry could genuinely fix.
//   - BE FAST. One HMAC and one indexed insert.
//
// IDEMPOTENT ON THE PAYMENT, not on the delivery. `entryKey` names Dodo's
// payment id, so a redelivered event - which their docs say to expect, and
// whose `webhook-id` they offer for exactly this - collapses onto the row
// already there instead of crediting a second $20. The unique index is what
// enforces that, not this file.

export const dynamic = "force-dynamic";

/** 200 with a reason. Every one of these is a final answer - see above. */
function done(status: string, detail?: string) {
  return Response.json({ status, detail }, { status: 200 });
}

export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });

  const signingSecret = env.DODO_WEBHOOK_SECRET;
  if (!signingSecret) {
    // 500, not 200: this is our own misconfiguration, the retries are wanted,
    // and a silent 200 here would drop real payments on the floor during the
    // window between pointing Dodo at this URL and setting the secret.
    return Response.json({ error: "webhook secret not configured" }, { status: 500 });
  }

  const rawBody = await request.text();
  const verified = await verifyDodoWebhook({
    rawBody,
    headers: request.headers,
    signingSecret,
  });

  if (!verified.ok) {
    // The verifier's reasons are short fixed strings, never anything taken
    // from the request - an echoed body would put attacker-chosen text in
    // our logs.
    return Response.json({ error: verified.error }, { status: 400 });
  }
  if (!verified.event) {
    return done("ignored", verified.ignored);
  }

  const event = verified.event;

  // A REFUND OR A LOST DISPUTE takes back the credit its payment bought. The
  // event names the PAYMENT, not the team - refunds do not carry our
  // checkout metadata - so the team and the amount come from the wallet row
  // that payment wrote. A payment we never credited reverses nothing.
  // A WITHDRAWAL debited the wallet when it asked for the refund
  // (`withdraw.ts`), so its `refund.succeeded` has nothing left to take, and
  // its `refund.failed` gives the money back.
  if (event.type === "refund.succeeded" || event.type === "refund.failed") {
    const withdrawn = event.paymentId ? await findWalletEntry(env.DB, `withdraw:${event.paymentId}`) : null;
    if (event.type === "refund.failed") {
      if (!withdrawn) return done("ignored", "refund we did not ask for");
      const restored = await recordWalletEntry(env.DB, {
        organizationId: withdrawn.organizationId,
        amountCents: -withdrawn.amountCents,
        kind: "adjustment",
        note: `Withdrawal of Dodo payment ${event.paymentId} failed; credit restored`,
        entryKey: `withdraw-failed:${event.paymentId}`,
      });
      await syncBillingCredit(env, withdrawn.organizationId).catch(() => null);
      return done(restored ? "applied" : "duplicate", "withdrawal restored");
    }
    if (withdrawn) return done("duplicate", "withdrawal already debited");
  }

  if (event.type === "refund.succeeded" || event.type.startsWith("dispute.")) {
    if (!event.paymentId) return done("ignored", "reversal carried no payment_id");
    const original = await findWalletEntry(env.DB, `dodo:${event.paymentId}`);
    if (!original || original.amountCents <= 0) return done("ignored", "no credit for that payment");
    const reversed = await recordWalletEntry(env.DB, {
      organizationId: original.organizationId,
      amountCents: -reversalCents(event, original.amountCents),
      kind: "refund",
      note: `${event.type === "refund.succeeded" ? "Refund" : "Chargeback"} of Dodo payment ${event.paymentId}`,
      entryKey: `dodo-reversal:${event.reversalId ?? event.id}`,
    });
    if (event.type.startsWith("dispute.")) await disarmAutoTopup(env.DB, original.organizationId);
    if (reversed) {
      await captureAnalytics(env, "stranded-web", {
        event: "wallet_reversed",
        distinctId: `org_${original.organizationId}`,
        teamId: original.organizationId,
        properties: {
          kind: event.type === "refund.succeeded" ? "refund" : "chargeback",
          amountCents: reversalCents(event, original.amountCents),
        },
      });
    }
    await syncBillingCredit(env, original.organizationId).catch(() => null);
    return done(reversed ? "applied" : "duplicate", "credit reversed");
  }

  if (!event.organizationId) {
    // A payment with no metadata is one that did not come from our checkout
    // route - a Dodo dashboard test, or a payment link somebody made by hand.
    // There is no wallet to credit and no way to guess one. 200, because no
    // number of retries will grow the field back.
    return done("unmatched", "payment carried no organizationId");
  }
  // THE MANDATE EVENTS, handled before the payment branch because they are
  // not payments and carry no amount.
  //
  // An arming is only chargeable once `subscription.active` has handed us the
  // handle, and it stops being chargeable the moment Dodo says the mandate is
  // gone - cancelled by the builder in their own portal, expired, or put on
  // hold after repeated failures. Disarming DELETES the row (see
  // `disarmAutoTopup`), so there is no state where a switched-off arming is
  // still holding a live handle.
  if (event.type === "subscription.active") {
    if (!event.subscriptionId) return done("ignored", "subscription event carried no id");
    await attachMandate(env.DB, {
      organizationId: event.organizationId,
      subscriptionId: event.subscriptionId,
    });
    return done("applied", "mandate armed");
  }
  if (event.type.startsWith("subscription.")) {
    await disarmAutoTopup(env.DB, event.organizationId, event.subscriptionId);
    return done("applied", "auto top-up disarmed");
  }

  // NOT `event.amountCents` - that is the buyer's currency, tax included, and
  // reading it as US cents credited a ₹1,759.67 charge as $1,759.67. See
  // `creditableCents`, which is where the arithmetic and the reasoning live.
  const creditCents = creditableCents(event);
  if (creditCents === null) {
    // 200: a retry cannot add the settlement fields, and a payment we cannot
    // price in dollars is a human's problem rather than a delivery failure.
    return done("unmatched", "could not price the payment in USD");
  }

  // THE ORGANIZATION IS NOT CHECKED AGAINST D1, deliberately, and the reason
  // is worth writing down because the Layer 2 route does the opposite. There,
  // the reference travels through a builder's own processor and comes back as
  // a string somebody could have edited, so it is a claim to verify. Here the
  // metadata was written by `createTopupCheckout` - by us, from a verified
  // session - and comes back over a signature only Dodo can produce. A bad id
  // would credit a wallet nobody can spend, which the foreign key refuses
  // anyway, and the insert failing is the right outcome for that.
  // An automatic recharge overtaken while it was in flight - see
  // `autoChargeUnwanted`. Asked before the credit below, which would
  // otherwise count as the top-up that overtook it.
  const unwanted =
    event.type === "payment.succeeded" && event.autoTopup && event.paymentId
      ? await autoChargeUnwanted(env, event.organizationId, event.createdAt).catch(() => false)
      : false;

  const credited = await recordWalletEntry(env.DB, {
    organizationId: event.organizationId,
    amountCents: creditCents,
    kind: "topup",
    note: event.paymentId ? `Dodo payment ${event.paymentId}` : "Dodo top-up",
    // The PAYMENT, not the delivery - see the header. Falls back to the
    // webhook id so an event without a payment id still cannot double.
    entryKey: `dodo:${event.paymentId ?? event.id}`,
  });

  // Credited, then withdrawn, so the history shows both and `refund.failed`
  // restores it like any withdrawal. Only on the first delivery: a
  // redelivery finds the credit already there and leaves it to Withdraw.
  if (credited && unwanted && event.paymentId) {
    await refundTopup(
      env,
      event.organizationId,
      { paymentId: event.paymentId, amountCents: creditCents },
      `Automatic top-up refunded: overtaken by a manual top-up, or switched off, while Dodo payment ${event.paymentId} was in flight`,
    ).catch(() => false);
  }

  // MIRROR THE NEW BALANCE INTO THE GATE. Done here rather than left to the
  // next page view because this is the one moment a builder is watching: they
  // just paid to unpause an agent, and "it starts working when you next open
  // your billing page" is not a product. Failure is soft for the same reason
  // the grant push is - the wallet row is already committed, and the number
  // is recoverable from D1 on any later read.
  await syncBillingCredit(env, event.organizationId).catch(() => null);

  // Money reaching STRANDED (not a builder): every wallet top-up, first one
  // at the setup wall included.
  if (credited) {
    await captureAnalytics(env, "stranded-web", {
      event: "wallet_topped_up",
      distinctId: `org_${event.organizationId}`,
      teamId: event.organizationId,
      properties: { amountCents: creditCents },
    });
  }

  return done(credited ? "applied" : "duplicate");
}

/** A GET is what a person does when they paste the URL into a browser to see
 *  whether it is real. Answer plainly rather than 405. */
export async function GET() {
  return Response.json(
    { status: "ready", detail: "This endpoint accepts signed POST requests from Dodo Payments." },
    { status: 200 },
  );
}
