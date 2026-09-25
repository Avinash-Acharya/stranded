import { getCloudflareContext } from "@opennextjs/cloudflare";
import { settleEveryWallet } from "@/lib/billing";

// Called by this Worker's own cron (worker.ts), gated exactly like
// abandoned-orgs: settling is idempotent, so an early run changes nothing the
// daily one would not.
export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  if (request.headers.get("authorization") !== `Bearer ${env.AGENT_TOKEN_SECRET}`) {
    return Response.json({ error: "not found" }, { status: 404 });
  }
  return Response.json(await settleEveryWallet(env));
}
