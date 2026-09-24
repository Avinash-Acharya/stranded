import { getCloudflareContext } from "@opennextjs/cloudflare";
import { sweepAbandonedOrgs } from "@/lib/abandoned-orgs";

// Called by this Worker's own cron (worker.ts), in-process. Public like every
// route, so it is gated on the token-signing secret - and even a caller who
// had that could only run the sweep early, which removes nothing the daily
// run would not.
export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  if (request.headers.get("authorization") !== `Bearer ${env.AGENT_TOKEN_SECRET}`) {
    return Response.json({ error: "not found" }, { status: 404 });
  }
  return Response.json(await sweepAbandonedOrgs(env));
}
