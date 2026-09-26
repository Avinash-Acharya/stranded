import { signAgentToken } from "@/lib/agent-token";
import type { GrantPush } from "@/lib/entitlements";

/**
 * THE METER's one-way bridge from the money record to the counter
 * (17 Sep 2026).
 *
 * D1 holds what was paid; TeamDO's `end_user_allowance` holds what is left.
 * Grants travel from the first to the second and consumption never travels
 * back, for a reason worth stating plainly: a run is subtracted on the hot
 * path of every single turn, and a cross-worker write there would put a
 * network round trip - and a failure mode - between a customer and a reply.
 * `apps/agent` also does not read D1 at all and never will (CLAUDE.md), so
 * there is no version of this where the meter reads the ledger live.
 *
 * WHY A SELF-MINTED TOKEN. The webhook has no session: the caller is Stripe,
 * not a person, and the thing that makes the request trustworthy is a verified
 * signature, which has already been checked by the time anything here runs.
 * `web` is the only holder of `AGENT_TOKEN_SECRET` besides `agent` itself, so
 * minting is the established way one speaks to the other - the same
 * `signAgentToken` every `/api/team/*` proxy route uses, with a synthetic
 * subject instead of a user id.
 *
 * THE TOKEN IS SCOPED BY THE TEAM IT NAMES, and that scoping is the whole
 * boundary. `organizationId` comes from the webhook endpoint row the request
 * arrived on - which is looked up by a hashed path secret, not supplied by
 * the caller - so a payload cannot name another builder's team. Every route
 * on the other side derives its Durable Object from the token's `teamId` and
 * from nothing in the body.
 *
 * FAILURE IS RETRIED BY THE PROCESSOR. If the agent Worker is unreachable,
 * the ledger row is already committed and the webhook answers 503, so Stripe
 * delivers the event again; the ledger calls the redelivery a duplicate and
 * hands back the recorded grant, which is pushed again. A retried webhook
 * cannot grant twice - both stores are idempotent on `grantKey`.
 */

/** Long enough to cover a cold start on the agent Worker, short enough that a
 *  webhook never sits holding a connection. A processor is waiting on this
 *  response, and a slow endpoint is an endpoint a processor disables. */
const PUSH_TIMEOUT_MS = 5_000;

async function callAgent(
  env: CloudflareEnv,
  organizationId: string,
  agentName: string,
  path: string,
  body: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const token = await signAgentToken(
      {
        // Not a real user, and it must not look like one: this identity acts
        // for the team, on the authority of a verified payment, and every
        // place that records "who did this" should say so rather than name
        // somebody who was not there.
        userId: "system:billing",
        teamId: organizationId,
        // The agent routes this reaches are owner/admin. A webhook acting for
        // the team is not a member of it, and the alternative - inventing a
        // fourth role for one caller - buys nothing over saying so here.
        role: "owner",
        agentName,
      },
      env,
    );
    const res = await env.AGENT.fetch(
      `https://agent/api/team/agent/${encodeURIComponent(agentName)}/${path}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
      },
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return { ok: false, error: `agent responded ${res.status} ${detail.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "push failed" };
  }
}

/**
 * Mirror one grant into the agent Worker's meter.
 *
 * Idempotent on the far side too - `grantKey` is the primary key of the
 * allowance row - so calling this again for a grant already mirrored is a
 * no-op rather than a second month. That matters because the retry story for
 * this push is "the next payment fixes it", and the next payment re-pushes
 * nothing it should not.
 */
export async function pushGrant(
  env: CloudflareEnv,
  organizationId: string,
  grant: GrantPush,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return callAgent(env, organizationId, grant.agentName, "allowance", {
    grantKey: grant.grantKey,
    endUserId: grant.endUserId,
    planName: grant.planName,
    runs: grant.runs,
    expiresAt: grant.expiresAt,
  });
}

/**
 * Tell the agent Worker whether this agent charges at all.
 *
 * Called whenever a builder saves their Pricing tab. It has to be pushed
 * rather than derived, because the meter's refusal is "you hold no grant" and
 * that is indistinguishable from "this agent is free" without being told
 * which one it is - see `TeamAgentRow.metered`.
 *
 * ORDER MATTERS ON THE WAY ON, NOT ON THE WAY OFF. Turning the meter ON while
 * a push fails would close a working agent to every customer, so the caller
 * treats a failed enable as a failed save and says so. Turning it OFF is the
 * safe direction: worst case an agent keeps metering for a few seconds longer
 * than its builder intended, which refuses nobody who has a balance.
 */
export async function pushMetered(
  env: CloudflareEnv,
  organizationId: string,
  agentName: string,
  metered: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return callAgent(env, organizationId, agentName, "metered", { metered });
}

/** A refund or lost chargeback: spend whatever this customer has left on this
 *  agent (23 Sep 2026). Same one-way road as a grant. */
export async function pushRevoke(
  env: CloudflareEnv,
  organizationId: string,
  agentName: string,
  endUserId: string,
  /** Epoch ms of the refund; grants recorded after it are kept. */
  before: number,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return callAgent(env, organizationId, agentName, "allowance", { revoke: true, endUserId, before });
}
