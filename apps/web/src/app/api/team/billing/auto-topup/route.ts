import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";
import { armAutoTopup, attachMandate, disarmAutoTopup, readAutoTopup, underThreshold } from "@/lib/auto-topup";
import { createMandateCheckout, readMandate, returningPayer } from "@/lib/dodo";
import { lastDodoPaymentId } from "@/lib/wallet";

// ARM OR DISARM AUTOMATIC RECHARGE (21 Sep 2026). Layer 1.
//
// POST starts an arming and hands back a Dodo checkout URL where the builder
// approves the mandate themselves. DELETE removes it.
//
// THIS ROUTE NEVER CHARGES ANYTHING and never sees a card. What it writes is
// a row saying "when the balance gets low, charge this much" - and that row
// cannot be acted on until `subscription.active` arrives from Dodo with the
// mandate handle. Until then the billing page says "waiting", not "on".
//
// OWNER/ADMIN. Authorizing an unattended charge against the team's card is
// the single most consequential thing a builder can do in this product, and
// it is not a thing a member should be able to do quietly.

/** The band an automatic charge sits inside, and it is the SAME band a manual
 *  top-up is capped to. A number typed once and then repeated by a machine
 *  forever deserves no more trust than the one typed each time. */
const MIN_AMOUNT_CENTS = 500;
const MAX_AMOUNT_CENTS = 50_000;

/** And the band for the trigger. A threshold of zero would mean "recharge
 *  once the agents have already stopped", which is the failure this exists to
 *  prevent; a threshold above the recharge amount would mean recharging
 *  forever without ever clearing it. */
const MIN_THRESHOLD_CENTS = 100;
const MAX_THRESHOLD_CENTS = 25_000;

export const dynamic = "force-dynamic";

function bad(error: string) {
  return Response.json({ error }, { status: 400 });
}

export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  type Body = {
    thresholdCents?: unknown;
    amountCents?: unknown;
    chargeNow?: unknown;
    goLiveAgent?: unknown;
    theme?: unknown;
  };
  const body = await request.json<Body>().catch(() => ({}) as Body);
  const thresholdCents = body.thresholdCents;
  const amountCents = body.amountCents;

  if (
    typeof amountCents !== "number" ||
    !Number.isInteger(amountCents) ||
    amountCents < MIN_AMOUNT_CENTS ||
    amountCents > MAX_AMOUNT_CENTS
  ) {
    return bad(
      `amountCents must be a whole number between ${MIN_AMOUNT_CENTS} and ${MAX_AMOUNT_CENTS}`,
    );
  }
  if (
    typeof thresholdCents !== "number" ||
    !Number.isInteger(thresholdCents) ||
    thresholdCents < MIN_THRESHOLD_CENTS ||
    thresholdCents > MAX_THRESHOLD_CENTS
  ) {
    return bad(
      `thresholdCents must be a whole number between ${MIN_THRESHOLD_CENTS} and ${MAX_THRESHOLD_CENTS}`,
    );
  }
  // A recharge smaller than the trigger never clears the trigger, so the next
  // check fires again and only the cooldown stops it repeating. Refused here
  // rather than absorbed, because the shape of that bug is "charged every day
  // and still paused", which is the worst outcome this feature can produce.
  if (amountCents <= thresholdCents) {
    return bad("The recharge has to be larger than the level that triggers it.");
  }

  // ALREADY HOLDS A MANDATE? Then this was a change of threshold or amount,
  // not a new authorization, and sending the builder back through a hosted
  // checkout to re-approve something they already approved would be a worse
  // experience for no extra safety - the mandate they gave is the same one.
  const existing = await readAutoTopup(env.DB, minted.teamId);
  if (existing?.subscriptionId) {
    await armAutoTopup(env.DB, { organizationId: minted.teamId, thresholdCents, amountCents });
    return Response.json({ ok: true, checkoutUrl: null });
  }

  // ALREADY UNDER THE TRIGGER? Then take the first recharge in the checkout,
  // with the builder present. Left to the mandate it is an unattended charge,
  // and on an Indian card that is debited 48 hours after it starts (RBI
  // pre-debit rule, Dodo's India docs) - so an empty wallet stayed empty for
  // two days after "Turn on" (25 Sep 2026).
  const chargeNow =
    body.chargeNow === true || (await underThreshold(env, minted.teamId, thresholdCents));
  await armAutoTopup(env.DB, {
    organizationId: minted.teamId,
    thresholdCents,
    amountCents,
    chargedAt: chargeNow ? new Date() : undefined,
  });

  // Built from OUR origin, never from the body - an open redirect with a
  // payment page in front of it is still an open redirect. The go-live
  // checkout (28 Sep 2026) comes back to its own page: the body names an
  // agent, never a path, and it only ever lands as one encoded segment of
  // our own /agents/<name>/go-live.
  const back =
    typeof body.goLiveAgent === "string" && body.goLiveAgent
      ? `/agents/${encodeURIComponent(body.goLiveAgent)}/go-live`
      : "/org/billing?auto=armed";
  const returnUrl = new URL(back, env.BETTER_AUTH_URL).toString();
  const result = await createMandateCheckout(env, {
    organizationId: minted.teamId,
    returnUrl,
    // The first recharge rides the mandate's checkout when the go-live
    // checkout asks or the wallet is already under the trigger. Same band.
    initialCents: chargeNow ? amountCents : undefined,
    payer: await returningPayer(env, await lastDodoPaymentId(env.DB, minted.teamId), minted.email),
    theme: body.theme === "light" || body.theme === "dark" ? body.theme : undefined,
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: 502 });
  return Response.json({ ok: true, checkoutUrl: result.checkoutUrl });
}

/**
 * Confirm a mandate the builder was just sent back from, by asking Dodo
 * directly rather than waiting for the webhook. Arms only a subscription
 * Dodo says is active AND whose metadata names this team - the id arrives
 * on a URL, so it is a claim until Dodo backs it.
 */
export async function PATCH(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }
  const body = await request.json<{ subscriptionId?: unknown }>().catch(() => ({}) as { subscriptionId?: unknown });
  if (typeof body.subscriptionId !== "string" || !body.subscriptionId) return bad("subscriptionId required");
  const sub = await readMandate(env, body.subscriptionId);
  const ours = sub?.organizationId === minted.teamId;
  const armed = ours && sub?.status === "active";
  if (armed) await attachMandate(env.DB, { organizationId: minted.teamId, subscriptionId: body.subscriptionId });
  // `paid` lets the go-live checkout through while Dodo is still activating the
  // mandate; the `subscription.active` webhook arms it when it lands.
  return Response.json({ armed, paid: ours && (armed || sub?.paid === true), status: sub?.status ?? null });
}

/**
 * Switch it off.
 *
 * DOES NOT CANCEL THE MANDATE AT DODO, and that is worth stating rather than
 * hiding: removing the row is what stops Stranded charging, which is the part
 * we control and the part that matters here. A builder who wants the
 * authorization itself revoked does that in Dodo's own portal, and when they
 * do, the `subscription.cancelled` webhook removes this row too. The page
 * says both.
 */
export async function DELETE(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }
  await disarmAutoTopup(env.DB, minted.teamId);
  return Response.json({ ok: true });
}
