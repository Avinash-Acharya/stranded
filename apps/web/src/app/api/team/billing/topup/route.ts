import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";
import { readAutoTopup } from "@/lib/auto-topup";
import { chargeOnDemand, createTopupCheckout } from "@/lib/dodo";

// PUT MONEY IN THE WALLET (21 Sep 2026). Layer 1.
//
// This route does not move any money and never sees a card. It asks Dodo for
// a hosted checkout and hands back the URL; the builder pays on Dodo's page,
// to Dodo, who are merchant of record. What comes back to us is a webhook -
// `api/hooks/dodo` - and a row in the wallet.
//
// OWNER/ADMIN. Topping up spends the builder's money.

/** The band a top-up has to sit inside. The floor is Dodo's own minimum
 *  charge territory and the point below which our fee share is pure loss; the
 *  ceiling is not a limit on generosity but on a typo - $5,000 typed as an
 *  extra zero is a support conversation and a refund, and a builder who
 *  genuinely wants more can do it twice. */
const MIN_TOPUP_CENTS = 500;
const MAX_TOPUP_CENTS = 50_000;

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const body = await request
    .json<{ amountCents?: unknown }>()
    .catch(() => ({}) as { amountCents?: unknown });
  const amountCents = body.amountCents;
  // Validated here rather than trusted from the page, because this is the
  // number that becomes a charge on somebody's card. An integer, in band, or
  // nothing happens.
  if (
    typeof amountCents !== "number" ||
    !Number.isInteger(amountCents) ||
    amountCents < MIN_TOPUP_CENTS ||
    amountCents > MAX_TOPUP_CENTS
  ) {
    return Response.json(
      {
        error: `amountCents must be a whole number between ${MIN_TOPUP_CENTS} and ${MAX_TOPUP_CENTS}`,
      },
      { status: 400 },
    );
  }

  // CARD ALREADY ON FILE? Charge it (24 Sep 2026). A builder who approved a
  // mandate at the setup wall was sent through a fresh hosted checkout and
  // typed the card in again. The credit still arrives by the webhook, keyed
  // on the payment id, exactly as below.
  const mandate = await readAutoTopup(env.DB, minted.teamId).catch(() => null);
  if (mandate?.subscriptionId) {
    const charged = await chargeOnDemand(env, {
      subscriptionId: mandate.subscriptionId,
      amountCents,
      organizationId: minted.teamId,
    });
    if (charged.ok) return Response.json({ charged: true, checkoutUrl: null });
    // A declined saved card falls through to a checkout, where they can use another.
  }

  // Built from OUR origin, never from anything in the request. A return URL
  // taken from a body is an open redirect with a payment page in front of it.
  const returnUrl = new URL("/org/billing?topup=done", env.BETTER_AUTH_URL).toString();

  const result = await createTopupCheckout(env, {
    organizationId: minted.teamId,
    amountCents,
    returnUrl,
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: 502 });

  // NOTHING IS WRITTEN HERE. A started checkout is not a payment, and a
  // pending row would be a balance a builder could see before they had paid
  // for it. The webhook is the only thing that credits the wallet.
  return Response.json({ checkoutUrl: result.checkoutUrl });
}
