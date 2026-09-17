import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";
import {
  listPlans,
  replacePlans,
  validatePlan,
  MAX_PLANS_PER_AGENT,
  type PlanInput,
} from "@/lib/plans";

// WHAT AN AGENT COSTS - the builder's side of `agent_plan`.
//
// A PLAN IS A CAPABILITY GRANT, and gets the same treatment as the three
// already in this codebase (`enabled_vendors`, `end_user_schedules`,
// `end_user_mcp`): written only by a human, on their own page, through a route
// that checks the role. It is deliberately absent from the agent config
// surface, so no `propose_config` and no `applyConfigPatch` can reach it - an
// agent must never be able to edit the terms on which its own runs are paid
// for, and the way to guarantee that is for the path not to exist rather than
// for a filter somewhere to remember to exclude it.
//
// The write lands entirely in D1, which the agent Worker never reads, so the
// role check below IS the enforcement point rather than defence in depth.

type Body = { plans?: unknown };

/** The wire shape, narrowed before anything touches it. Every field is read
 *  positively - an unexpected key is dropped rather than carried through. */
function coercePlans(input: unknown): { ok: true; plans: PlanInput[] } | { ok: false; error: string } {
  if (!Array.isArray(input)) return { ok: false, error: "Expected a list of tiers." };
  if (input.length > MAX_PLANS_PER_AGENT) {
    return { ok: false, error: `At most ${MAX_PLANS_PER_AGENT} tiers.` };
  }
  const plans: PlanInput[] = [];
  const names = new Set<string>();
  for (const raw of input) {
    const row = (raw ?? {}) as Record<string, unknown>;
    const plan: PlanInput = {
      id: typeof row.id === "string" && row.id ? row.id : undefined,
      name: typeof row.name === "string" ? row.name : "",
      blurb: typeof row.blurb === "string" ? row.blurb : null,
      priceAmount: typeof row.priceAmount === "number" ? row.priceAmount : NaN,
      currency: typeof row.currency === "string" ? row.currency.toLowerCase() : "",
      grantRuns: typeof row.grantRuns === "number" ? row.grantRuns : NaN,
      period: row.period as PlanInput["period"],
      checkoutUrl: typeof row.checkoutUrl === "string" ? row.checkoutUrl : null,
    };
    const check = validatePlan(plan);
    if (!check.ok) return { ok: false, error: check.error };
    // Two tiers with the same name is a pricing table a reader cannot refer to
    // and a support conversation nobody can hold.
    const key = plan.name.trim().toLowerCase();
    if (names.has(key)) return { ok: false, error: `You have two tiers called "${plan.name.trim()}".` };
    names.add(key);
    plans.push(plan);
  }
  return { ok: true, plans };
}

export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });

  const { name } = await params;
  const plans = await listPlans(env.DB, { organizationId: minted.teamId, agentName: name });
  return Response.json({ plans });
}

export async function POST(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { name } = await params;
  const body = (await request.json().catch(() => ({}))) as Body;
  const coerced = coercePlans(body.plans);
  if (!coerced.ok) return Response.json({ error: coerced.error }, { status: 400 });

  const plans = await replacePlans(env.DB, {
    organizationId: minted.teamId,
    agentName: name,
    plans: coerced.plans,
  });
  return Response.json({ plans });
}
