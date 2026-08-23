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
//
// `secretSource` (Aug 2026, bucket-B-is-deferred-not-dropped correction):
// splits `oauth-registered` into the two places its client id/secret pair
// can come from, matching KB §8.2's two right-hand columns.
//   - "platform" (bucket C, our own registered app) - `clientIdEnvVar` names
//     a Worker var, the secret comes from PlatformDO. This is the only kind
//     in the catalog today (github).
//   - "team" (bucket B, the customer's own registered app) - no
//     `clientIdEnvVar`, because there's no single client id to name: each
//     team pastes its own app's client id *and* secret, stored in that
//     team's own vault (team.ts's setOAuthAppCredential/getOAuthAppCredential,
//     reusing the same `credentials` table setCredential already writes to).
// Deliberately no catalog rows use "team" yet - it's a real, wired path
// (connectVendor below branches on it, the Connections page renders a paste
// form for it), just with nothing routed through it until the named trigger
// fires: the first customer who asks for a vendor that doesn't support DCR
// and that we haven't registered our own app for (Google Workspace's
// sensitive scopes, Slack App Directory, Atlassian, HubSpot are the
// currently-known four - see KB §8.2). Adding one of those then is a
// catalog row plus a real MCP URL, not new code.

export type VendorAuth =
  | { type: "none" }
  | { type: "token"; credentialProvider: string }
  | { type: "dcr" }
  | { type: "oauth-registered"; secretSource: "platform"; clientIdEnvVar: string; scopes?: string[] }
  | { type: "oauth-registered"; secretSource: "team"; scopes?: string[] };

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
    auth: { type: "oauth-registered", secretSource: "platform", clientIdEnvVar: "GITHUB_OAUTH_CLIENT_ID" },
  },
];

export function findVendorMcpServer(id: string): VendorMcpServer | undefined {
  return vendorMcpServers.find((s) => s.id === id);
}
