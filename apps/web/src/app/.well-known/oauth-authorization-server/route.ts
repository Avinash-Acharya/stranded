import { getCloudflareContext } from "@opennextjs/cloudflare";
import { oAuthDiscoveryMetadata } from "better-auth/plugins";
import { createAuth } from "@/lib/auth";

// KB §14 item 6: OAuth/MCP discovery convention requires this at the domain
// root, not under /api/auth/* - the mcp plugin's endpoints (auth.ts) live
// under the auth base path, but this document has to be reachable at the
// well-known URI itself, so it's its own route rather than something the
// api/auth/[...all] catch-all can serve.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  return oAuthDiscoveryMetadata(createAuth(env))(request);
}
