import { getCloudflareContext } from "@opennextjs/cloudflare";
import { capture as captureAnalytics } from "@/lib/analytics";
import { applyEvent } from "@/lib/entitlements";
import { pushGrant, pushRevoke } from "@/lib/meter-push";
import { recordDelivery, resolveEndpoint } from "@/lib/processor";
import { openSecret } from "@/lib/secret-box";
import { PROVIDERS } from "@/lib/webhooks/stripe";
import { builderRecipients, notify } from "@/lib/notifications";

// THE ONE DOOR A PAYMENT PROCESSOR KNOCKS ON.
//
// Unauthenticated by design - Stripe has no Stranded session and never will.
// What stands in for a login is, in order: a URL nobody can guess, a path
// secret compared against its hash, and an HMAC signature over the exact
// bytes of the body. Only the third of those is real security; the first two
// exist so that unsigned noise is refused before any crypto happens.
//
// THINGS THIS ROUTE MUST NOT DO, each learned from Stripe's own delivery
// documentation rather than guessed:
//
//   - REDIRECT. "We consider redirect responses to webhook requests as
//     failures." A trailing-slash or case redirect here would look to a
//     builder like an endpoint that has never worked.
//   - READ THE BODY AS JSON FIRST. Every signature scheme signs exact bytes,
//     and parsing then re-serialising reorders keys and drops whitespace.
//     `request.text()` is read once, verified, and only then parsed.
//   - RETRY-BAIT. A non-2xx gets retried for three days with backoff. So a
//     duplicate, an event we ignore, and a payment we cannot match are all
//     200: they are all final answers. Only a failed signature, a
//     misconfigured endpoint and a grant that could not reach the agent
//     return an error, because those are the three a retry could genuinely
//     fix.
//   - BE SLOW. "Your endpoint must quickly return a successful status code
//     before any complex logic." The work here is a handful of indexed D1
//     statements and one HMAC, which is why it is done inline rather than
//     queued; if it ever stops being that, a queue goes here and not a
//     bigger timeout.

export const dynamic = "force-dynamic";

/** 200 with a reason. Every one of these is a final answer - see above. */
function done(status: string, detail?: string) {
  return Response.json({ status, detail }, { status: 200 });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ endpoint: string; secret: string }> },
) {
  const { env } = await getCloudflareContext({ async: true });
  const { endpoint: endpointId, secret: pathSecret } = await params;

  const endpoint = await resolveEndpoint(env.DB, { id: endpointId, pathSecret });
  // One answer for "no such endpoint" and "wrong secret", so this cannot be
  // used to discover which endpoint ids exist.
  if (!endpoint) return Response.json({ error: "not found" }, { status: 404 });

  const adapter = PROVIDERS[endpoint.provider];
  if (!adapter) {
    return Response.json({ error: "unsupported provider" }, { status: 500 });
  }

  if (!endpoint.signingSecretCiphertext || !endpoint.signingSecretIv) {
    // 400, NOT 200: this one a retry really can fix, and the builder is
    // mid-setup with a Stripe dashboard open showing them the failure. Their
    // own page says the same thing in words.
    await recordDelivery(env.DB, {
      id: endpoint.id,
      error: "An event arrived before the signing secret was saved.",
    });
    return Response.json({ error: "no signing secret configured" }, { status: 400 });
  }

  const rawBody = await request.text();

  let signingSecret: string;
  try {
    signingSecret = await openSecret(
      env.WEBHOOK_KEY,
      endpoint.signingSecretCiphertext,
      endpoint.signingSecretIv,
    );
  } catch {
    // The stored secret cannot be opened - a rotated encryption key, or a row
    // written by a different environment. Never say which; tell the builder
    // to paste it again, which is the fix either way.
    await recordDelivery(env.DB, {
      id: endpoint.id,
      error: "Could not read the saved signing secret. Paste it again.",
    });
    return Response.json({ error: "endpoint misconfigured" }, { status: 500 });
  }

  const verified = await adapter.verify({ rawBody, headers: request.headers, signingSecret });
  if (!verified.ok) {
    await recordDelivery(env.DB, {
      id: endpoint.id,
      // The adapter's reasons are short and fixed strings, never anything
      // taken from the request - a message echoed out of a body would put
      // attacker-chosen text on a builder's dashboard.
      error: `Rejected an event: ${verified.error}.`,
    });
    return Response.json({ error: verified.error }, { status: 400 });
  }

  if (!verified.event) {
    // Genuinely from them, genuinely not interesting. Still counts as the
    // endpoint working, which is the thing their page is asking about.
    await recordDelivery(env.DB, { id: endpoint.id });
    return done("ignored", verified.ignored);
  }

  const result = await applyEvent(env.DB, {
    organizationId: endpoint.organizationId,
    provider: endpoint.provider,
    event: verified.event,
  });

  // A customer paying a BUILDER, as PostHog sees it: per agent, per team, and
  // whether it actually reached the customer's runs. `amount` is in the
  // processor's minor units of `currency`. Duplicates are redeliveries, not
  // money, so they are not counted.
  if (result.outcome !== "duplicate") {
    await captureAnalytics(env, "stranded-web", {
      event: "customer_payment",
      distinctId: result.outcome === "applied" ? `eu_${result.endUserId}` : `org_${endpoint.organizationId}`,
      teamId: endpoint.organizationId,
      agentName: result.outcome === "applied" ? result.agentName : undefined,
      properties: {
        outcome: result.outcome,
        reason: "reason" in result ? result.reason : undefined,
        type: verified.event.type,
        provider: endpoint.provider,
        amount: verified.event.amount ?? undefined,
        currency: verified.event.currency ?? undefined,
        runs: result.outcome === "applied" ? result.grant?.runs : undefined,
        trial: verified.event.trial === true,
      },
    });
  }

  // THE METER (17 Sep 2026). The ledger row is committed; mirror the runs
  // into the agent Worker so the customer can actually spend them.
  //
  // AFTER the write, never instead of it. A retried webhook can never grant a
  // second month: the ledger's event id and grant key stop it, and the agent
  // side is idempotent on `grantKey` - which is what makes answering 503 to a
  // failed push safe (see the grant push below).
  //
  // The error is written onto the endpoint row rather than only logged,
  // because the builder's Billing page is where somebody would go looking
  // when a customer says they paid and cannot run anything.
  // Money we could not attribute is parked for a human, and that human has to
  // be told: nothing else ever surfaces it.
  if (result.outcome === "unmatched") {
    await notify(env, await builderRecipients(env.DB, endpoint.organizationId), {
      kind: "unmatched_payment",
      title: "A payment could not be matched to a customer",
      body: `Stripe event ${verified.event.id} (${result.reason}). The customer paid, but no runs were granted.`,
      href: "/org/billing",
      dedupeKey: `unmatched:${verified.event.id}`,
    }).catch(() => {});
  }

  // A refund takes runs away, and a failed push answers 503 for the same
  // reason a failed grant does: the redelivery is the retry, and the ledger
  // hands a duplicate refund back with its payer so this runs again.
  // Answering 200 here (until 27 Sep 2026) left a refunded customer spending.
  const revoke =
    result.outcome === "applied" && result.revoke
      ? { endUserId: result.endUserId, agentName: result.agentName }
      : result.outcome === "duplicate"
        ? result.revoke
        : undefined;
  if (revoke) {
    const revoked = await pushRevoke(
      env,
      endpoint.organizationId,
      revoke.agentName,
      revoke.endUserId,
      verified.event.occurredAt.getTime(),
    );
    if (!revoked.ok) {
      await recordDelivery(env.DB, {
        id: endpoint.id,
        error: `Recorded the refund but could not remove the customer's runs: ${revoked.error}`,
      });
      return Response.json({ status: result.outcome, detail: "recorded, meter update pending" }, { status: 503 });
    }
  }

  // A DUPLICATE CARRIES ITS GRANT TOO (24 Sep 2026), and that is the retry. A
  // push that fails answers 503 below, so Stripe delivers the event again;
  // the ledger calls the redelivery a duplicate and hands back the grant it
  // already recorded, and this pushes it again. The agent side is idempotent
  // on `grantKey`, so a push that did land is a no-op. Before this a failed
  // push answered 200 and the customer's runs were never delivered.
  const grant = (result.outcome === "applied" || result.outcome === "duplicate") ? result.grant : undefined;
  if (grant) {
    const pushed = await pushGrant(env, endpoint.organizationId, grant);
    if (!pushed.ok) {
      await notify(env, await builderRecipients(env.DB, endpoint.organizationId), {
        kind: "meter_push_failed",
        title: "A customer's payment was recorded but their runs are not live yet",
        body: pushed.error,
        href: "/org/billing",
        dedupeKey: `push:${verified.event.id}`,
      }).catch(() => {});
      await recordDelivery(env.DB, {
        id: endpoint.id,
        error: `Recorded the payment but could not reach the agent: ${pushed.error}`,
      });
      // Not a 200: this is the one failure a redelivery fixes. See above.
      return Response.json({ status: result.outcome, detail: "recorded, meter update pending" }, { status: 503 });
    }
  }

  await recordDelivery(env.DB, { id: endpoint.id });
  return done(result.outcome, "reason" in result ? result.reason : undefined);
}

/** A GET is what a person does when they paste the URL into a browser to see
 *  whether it is real. Answer plainly instead of 405, and say nothing about
 *  whose endpoint it is. */
export async function GET() {
  return Response.json(
    { status: "ready", detail: "This endpoint accepts signed POST requests from a payment processor." },
    { status: 200 },
  );
}
