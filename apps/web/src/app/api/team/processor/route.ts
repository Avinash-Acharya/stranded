import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";
import { listUnmatched } from "@/lib/entitlements";
import {
  createEndpoint,
  deleteEndpoint,
  getEndpoint,
  savePortalUrl,
  saveSigningSecret,
} from "@/lib/processor";

// CONNECTING A BUILDER'S PAYMENT PROCESSOR.
//
// PER TEAM, NOT PER AGENT, which is why this sits here rather than under
// `/api/team/agent/[name]/`. A builder has one Stripe account and pastes one
// URL into it; every agent they sell shares it, and which agent a payment
// bought is carried on the payment itself rather than by having four
// endpoints. Four would also mean four signing secrets to keep straight, and
// a builder pasting the wrong one into the wrong box is a failure mode worth
// not inventing.
//
// Owner/admin for everything including the read: this returns a webhook URL,
// and a webhook URL is a credential.

const PROVIDER = "stripe";
/** Stripe's are `whsec_` + 32-ish chars. A cap rather than a shape check -
 *  refusing an unfamiliar-looking secret would break the day they change the
 *  prefix, and the real test is whether a signature verifies. */
const MAX_SECRET = 200;

export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const [endpoint, unmatched] = await Promise.all([
    getEndpoint(env.DB, {
      organizationId: minted.teamId,
      provider: PROVIDER,
      baseUrl: env.BETTER_AUTH_URL,
    }),
    listUnmatched(env.DB, minted.teamId),
  ]);
  return Response.json({ endpoint, unmatched });
}

export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    signingSecret?: string;
    portalUrl?: string;
  };

  // Two verbs, one route, distinguished by an explicit action - the same
  // reasoning as /api/me/connections. An unknown verb is refused rather than
  // defaulted, because either default is destructive here: one would rotate a
  // working URL, the other would overwrite a working secret.
  if (body.action === "create") {
    const created = await createEndpoint(env.DB, {
      organizationId: minted.teamId,
      provider: PROVIDER,
      baseUrl: env.BETTER_AUTH_URL,
    });
    // `fullUrl` is in this response and in no other, ever. The path secret is
    // stored hashed, so this is the only moment it can be shown - the page
    // says so, and every later read renders it masked.
    return Response.json({ endpoint: created });
  }

  if (body.action === "secret") {
    const secret = body.signingSecret?.trim();
    if (!secret) return Response.json({ error: "Paste the signing secret." }, { status: 400 });
    if (secret.length > MAX_SECRET) {
      return Response.json({ error: "That does not look like a signing secret." }, { status: 400 });
    }
    const existing = await getEndpoint(env.DB, {
      organizationId: minted.teamId,
      provider: PROVIDER,
      baseUrl: env.BETTER_AUTH_URL,
    });
    if (!existing) {
      return Response.json({ error: "Create the endpoint first." }, { status: 400 });
    }
    await saveSigningSecret(env.DB, {
      organizationId: minted.teamId,
      provider: PROVIDER,
      signingSecret: secret,
      encryptionKey: env.WEBHOOK_KEY,
    });
    return Response.json({ ok: true });
  }

  // The customer portal link. Not a secret and shown back in full, unlike
  // the two strings above - see the column's own note for why it is safe to
  // hand to every customer of this team.
  if (body.action === "portal") {
    const existing = await getEndpoint(env.DB, {
      organizationId: minted.teamId,
      provider: PROVIDER,
      baseUrl: env.BETTER_AUTH_URL,
    });
    if (!existing) {
      return Response.json({ error: "Create the endpoint first." }, { status: 400 });
    }
    const saved = await savePortalUrl(env.DB, {
      organizationId: minted.teamId,
      provider: PROVIDER,
      portalUrl: body.portalUrl ?? "",
    });
    if (!saved) {
      return Response.json(
        { error: "That must be an https link — copy it from Stripe's customer portal settings." },
        { status: 400 },
      );
    }
    return Response.json({ ok: true });
  }

  return Response.json({ error: "unknown action" }, { status: 400 });
}

export async function DELETE(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }
  // Disconnecting takes the endpoint away and nothing else. Every grant it
  // ever wrote stays: people paid for those, and a builder changing processor
  // must not silently empty their customers' balances.
  await deleteEndpoint(env.DB, { organizationId: minted.teamId, provider: PROVIDER });
  return Response.json({ ok: true });
}
