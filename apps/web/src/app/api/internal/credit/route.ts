import { getCloudflareContext } from "@opennextjs/cloudflare";
import { verifyAgentCall } from "@/lib/agent-token";
import { maybeAutoTopUp } from "@/lib/auto-topup";
import { readWallet } from "@/lib/wallet";

// THE SPEND GATE ASKING BEFORE IT REFUSES (23 Sep 2026). The agent Worker
// cannot read D1, and the balance it holds is only pushed on a billing page
// view or a top-up - so a team with money was being refused until somebody
// opened that page. TeamDO calls this before it turns a customer away.
//
// Reads, never settles: settling asks TeamDO for usage, and TeamDO is the
// caller, waiting on this answer.
export async function GET(request: Request) {
  const { env, ctx } = await getCloudflareContext({ async: true });
  const teamId = await verifyAgentCall(request, env, "agent_credit");
  if (!teamId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const wallet = await readWallet(env.DB, teamId);
  // The gate is about to refuse: this is exactly when an armed auto top-up
  // should fire (it only ran on page views before). The charge credits the
  // wallet through the webhook, which pushes the new balance to the gate.
  // After the response, so TeamDO is not waiting while it reads usage.
  ctx.waitUntil(maybeAutoTopUp(env, teamId).catch(() => null));
  return Response.json({ balanceCents: wallet.balanceCents });
}
