import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/lib/db/schema";
import ConsentClient from "./consent-client";

// THE MCP CONSENT SCREEN (23 Sep 2026).
//
// better-auth's MCP plugin skips consent unless the AUTHORIZE REQUEST asks for
// it with `prompt=consent` (node_modules/better-auth/dist/plugins/mcp/
// authorize.mjs) - and the request is written by whoever built the link.
// Combined with open dynamic client registration, that was one-click token
// theft: register a client that redirects to your own site, send a signed-in
// builder the authorize link, and receive a code for an MCP token that can
// `run_agent` against their connected accounts. auth.ts now forces
// `prompt=consent` on every authorize, which lands here.
//
// The redirect target is shown in full, because it is the one thing that
// tells a person "this is my editor" from "this is somebody else's server".
export const dynamic = "force-dynamic";

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ consent_code?: string; client_id?: string; scope?: string }>;
}) {
  const params = await searchParams;
  const { env } = await getCloudflareContext({ async: true });
  const [client] = params.client_id
    ? await drizzle(env.DB, { schema })
        .select({ name: schema.oauthApplication.name, redirectUrls: schema.oauthApplication.redirectUrls })
        .from(schema.oauthApplication)
        .where(eq(schema.oauthApplication.clientId, params.client_id))
        .limit(1)
    : [];
  return (
    <ConsentClient
      consentCode={params.consent_code ?? null}
      clientName={client?.name?.trim() || "An unnamed application"}
      redirectHosts={(client?.redirectUrls ?? "")
        .split(",")
        .map((u) => {
          try {
            return new URL(u).host || u;
          } catch {
            return u;
          }
        })
        .filter(Boolean)}
    />
  );
}
