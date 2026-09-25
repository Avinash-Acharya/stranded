import { getCloudflareContext } from "@opennextjs/cloudflare";
import { mintAgentToken } from "@/lib/agent-token";
import { withdraw } from "@/lib/withdraw";

// Refund the builder's unspent wallet balance to their card. Owner/admin, the
// same line every other Layer 1 route draws. See `lib/withdraw.ts`.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const minted = await mintAgentToken(env, request.headers);
  if (!minted.ok) return Response.json({ error: minted.error }, { status: minted.status });
  if (minted.role === "member") {
    return Response.json({ error: "owner or admin required" }, { status: 403 });
  }
  const result = await withdraw(env, minted.teamId);
  if (!result.ok) return Response.json({ error: result.error }, { status: 503 });
  return Response.json(result);
}
