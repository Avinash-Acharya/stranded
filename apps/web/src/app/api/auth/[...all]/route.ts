import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAuth } from "@/lib/auth";

async function handler(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  return createAuth(env).handler(request);
}

export { handler as GET, handler as POST };
