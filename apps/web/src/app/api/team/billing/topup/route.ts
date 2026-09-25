import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";
import { createTopupCheckout, returningPayer } from "@/lib/dodo";
import { lastDodoPaymentId } from "@/lib/wallet";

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

  // ALWAYS A HOSTED CHECKOUT, never the mandate (25 Sep 2026). From 24 Sep a
  // builder holding a mandate was charged on it to spare them typing the
  // card again - but a mandate charge on an Indian card is debited 48 hours
  // after it starts (RBI pre-debit rule, Dodo's India docs), so "Add $20" to
  // unpause an agent took two days. With the builder present, the checkout
  // is instant on every card.
  const returnUrl = new URL("/org/billing?topup=done", env.BETTER_AUTH_URL).toString();

  const result = await createTopupCheckout(env, {
    organizationId: minted.teamId,
    amountCents,
    returnUrl,
    payer: await returningPayer(env, await lastDodoPaymentId(env.DB, minted.teamId), minted.email),
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: 502 });

  // NOTHING IS WRITTEN HERE. A started checkout is not a payment, and a
  // pending row would be a balance a builder could see before they had paid
  // for it. The webhook is the only thing that credits the wallet.
  return Response.json({ checkoutUrl: result.checkoutUrl });
}
