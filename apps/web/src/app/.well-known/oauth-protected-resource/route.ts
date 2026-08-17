import { getCloudflareContext } from "@opennextjs/cloudflare";
import { oAuthProtectedResourceMetadata } from "better-auth/plugins";
import { createAuth } from "@/lib/auth";

// KB §14 item 6: same root-level well-known requirement as
// oauth-authorization-server/route.ts - advertises the mcp plugin's
// `resource` (the /api/mcp endpoint, auth.ts) to MCP clients doing
// discovery before they ever have a token.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  return oAuthProtectedResourceMetadata(createAuth(env))(request);
}
