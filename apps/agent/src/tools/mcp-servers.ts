// The vendor MCP catalog (KB §6 outbound, §8.4, §8.7). Unlike a `BucketATool`,
// there is no per-vendor code to write here - the SDK does tool discovery
// against the vendor's own remote MCP server. Adding the next vendor is one
// entry.
//
// Final verdict on tool connectivity (Aug 2026), Part 1: four credential
// sources, not three bucket letters - `auth.type` below is exactly that
// table's four rows (`none` / `token` / `dcr` / `oauth-registered`), not the
// old `{type:"header"} | {type:"oauth"}` shape. `oauth-registered` carries
// `clientIdEnvVar`, not a literal `clientId` string, even though the doc's
// illustrative catalog entry shows a bare string ("public config, safe in
// git"): GitHub's own OAuth App is registered once per deployment (a
// localhost-callback dev app and a real-domain prod app are necessarily two
// different registrations, since GitHub validates `redirect_uri` by exact
// match - KB §8.4a), so the *client id* is genuinely environment-specific
// even though it isn't secret. The env var *name* is the catalog data; its
// value is still just a Worker var, same as AGENT_PUBLIC_URL already is.
// `clientSecret` never appears here at all - it's looked up by vendor `id`
// from PlatformDO at connect time (platform.ts, KB §8.8).

export type VendorAuth =
  | { type: "none" }
  | { type: "token"; credentialProvider: string }
  | { type: "dcr" }
  | { type: "oauth-registered"; clientIdEnvVar: string; scopes?: string[] };

export interface VendorMcpServer {
  id: string;
  // Task 9 of the onboarding redesign: human-readable label for the
  // Connections screen's vendor list - additive metadata only, not a new
  // vendor. Every existing caller destructures/spreads this interface
  // structurally, so adding a field here is safe.
  label: string;
  url: string;
  auth: VendorAuth;
}

export const vendorMcpServers: VendorMcpServer[] = [
  {
    id: "github",
    label: "GitHub",
    url: "https://api.githubcopilot.com/mcp/",
    // Requires real OAuth - GitHub's MCP server doesn't support Dynamic
    // Client Registration. See mcp-oauth-provider.ts and platform.ts.
    auth: { type: "oauth-registered", clientIdEnvVar: "GITHUB_OAUTH_CLIENT_ID" },
  },
];

export function findVendorMcpServer(id: string): VendorMcpServer | undefined {
  return vendorMcpServers.find((s) => s.id === id);
}
