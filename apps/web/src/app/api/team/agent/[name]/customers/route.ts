import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";
import { listAgentCustomers, type CustomerMeterRow } from "@/lib/customers";

// THE BUILDER'S CUSTOMER LIST (17 Sep 2026, slice 5).
//
// NOT A PLAIN PROXY, unlike most of `api/team/agent/*`. The answer is a join
// across both halves of the billing split: the agent Worker holds what is
// LEFT (`end_user_allowance`) and D1 holds what was PAID
// (`end_user_entitlement_event`), and neither side can see the other's. So
// this reads the meter over the service binding, reads the ledger locally,
// and merges - which is only possible here, in the one Worker that can reach
// both.
//
// Owner/admin on both sides. This says who is paying a builder and how much
// of what they bought is gone; a team member who can use an agent has no
// business with its revenue. The agent Worker enforces it again on its own
// route rather than trusting this one - the token carries the role, and the
// far side is the store.
//
// IF THE METER IS UNREACHABLE the ledger still answers. What a builder sees
// then is who bought what and when, with usage missing rather than wrong:
// `listAgentCustomers` falls back to the ledger's own granted totals and
// reports nothing used. A billing page that 500s because a Durable Object is
// briefly asleep is worse than one that is briefly less precise, and the
// failure is visible in the response.

export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }

  const { name } = await params;

  let meter: CustomerMeterRow[] = [];
  let meterError: string | null = null;
  try {
    const res = await env.AGENT.fetch(
      `https://agent/api/team/agent/${encodeURIComponent(name)}/customers`,
      { headers: { Authorization: `Bearer ${minted.token}` } },
    );
    const body = (await res.json().catch(() => ({}))) as {
      holders?: CustomerMeterRow[];
      error?: string;
    };
    // A 404 here is a real answer and has to travel: it means the agent is
    // not in this team's registry, and pretending the meter merely failed
    // would render an empty customer list for a name that does not exist.
    if (res.status === 404) {
      return Response.json({ error: body.error ?? "Not found" }, { status: 404 });
    }
    if (!res.ok || body.error) meterError = body.error ?? "Could not read current balances.";
    else meter = body.holders ?? [];
  } catch {
    meterError = "Could not read current balances.";
  }

  const result = await listAgentCustomers(env.DB, {
    organizationId: minted.teamId,
    agentName: name,
    meter,
  });

  return Response.json({ ...result, meterError });
}
