import { getPlatformDO, type PlatformVendorRow } from "../platform";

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
// git"): a static entry's own OAuth App is registered once per deployment (a
// localhost-callback dev app and a real-domain prod app are necessarily two
// different registrations, since most vendors validate `redirect_uri` by
// exact match - KB §8.4a's GitHub example), so the *client id* is genuinely
// environment-specific even though it isn't secret. The env var *name* is
// the catalog data; its value is still just a Worker var, same as
// AGENT_PUBLIC_URL already is. `clientSecret` never appears here at all -
// it's looked up by vendor `id` from PlatformDO at connect time
// (platform.ts, KB §8.8).
//
// `secretSource` (Aug 2026, bucket-B-is-deferred-not-dropped correction):
// splits `oauth-registered` into the two places its client id/secret pair
// can come from, matching KB §8.2's two right-hand columns.
//   - "platform" (bucket C, our own registered app) - a static entry names a
//     Worker var via `clientIdEnvVar`; an admin-dashboard-added entry
//     carries the id as a literal `clientId` instead (no Worker var to
//     name). Either way the secret comes from PlatformDO.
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

// `clientId` (Aug 2026, admin dashboard): a second way to name the platform
// client id, alongside the original `clientIdEnvVar`. A *static* catalog
// entry still uses a Worker var, because it's checked into this file and
// reviewed like any other config. A row added through the
// admin dashboard (apps/admin) has no Worker var to point at - PlatformDO
// has no code-deploy step - so it carries the id as a literal string
// instead, resolved the same way client secrets already are. Exactly one of
// the two is ever set; see resolvePlatformClientId in server.ts/team.ts.
export type VendorAuth =
  | { type: "none" }
  // headerPrefix (Aug 2026, live-caught against mcp.sentry.dev): most
  // token-auth vendors take a plain `Bearer <token>`, but some reserve
  // `Bearer` for their own OAuth access tokens and require a pasted
  // personal token under a different scheme instead (Sentry's remote MCP
  // server: `Sentry-Bearer <token>`, per getsentry/sentry-mcp's own
  // README). Undefined means the default "Bearer" - every entry that
  // predates this field keeps working unchanged.
  | { type: "token"; credentialProvider: string; headerPrefix?: string }
  | { type: "dcr" }
  | { type: "oauth-registered"; secretSource: "platform"; clientIdEnvVar?: string; clientId?: string; scopes?: string[] }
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
  // Admin-dashboard-added vendors only (apps/admin) - two R2-hosted image
  // URLs, one per theme (Aug 2026: a mark made for one background reads as
  // low/no-contrast on the other - see PlatformVendorRow's own comment). No
  // static catalog entry sets these; both undefined renders as the
  // Connections page's plain-text fallback (same as before this field
  // existed), same "additive metadata only" note as `label` above. Either
  // can be set without the other - the Connections page falls back to
  // whichever exists for the theme that's missing one.
  logoUrlDark?: string;
  logoUrlLight?: string;
}

// Empty as of the admin dashboard (apps/admin) shipping - GitHub was the one
// static entry here and has been fully removed (catalog row, OAuth app
// secrets, PlatformDO's stored secret), not just delisted. Every vendor from
// here forward is added at runtime through the dashboard (dynamicVendors,
// below), not by editing this file - a static entry is still supported for
// a vendor that genuinely needs to ship with the deployment, just no longer
// the only way to add one.
export const vendorMcpServers: VendorMcpServer[] = [];

// Admin-dashboard-added vendors (Aug 2026): the mutable overlay on top of
// the static array above. A `const` array reference (never reassigned) so
// every existing `...vendorMcpServers` spread / `vendorMcpServers.find(...)`
// call site keeps working untouched - only server.ts's and team.ts's few
// call sites needed a second `...dynamicVendors` spread or an OR'd lookup
// (see findVendorMcpServer below). Populated by ensureDynamicVendorsLoaded,
// never written to directly from outside this module.
export const dynamicVendors: VendorMcpServer[] = [];

function platformVendorRowToVendor(row: PlatformVendorRow): VendorMcpServer {
  const base = {
    id: row.vendorId,
    label: row.label,
    url: row.url,
    logoUrlDark: row.logoUrlDark ?? undefined,
    logoUrlLight: row.logoUrlLight ?? undefined,
  };
  switch (row.authType) {
    case "none":
      return { ...base, auth: { type: "none" } };
    case "dcr":
      return { ...base, auth: { type: "dcr" } };
    case "token":
      return { ...base, auth: { type: "token", credentialProvider: row.credentialProvider ?? row.vendorId } };
    case "oauth-registered":
      return row.secretSource === "team"
        ? { ...base, auth: { type: "oauth-registered", secretSource: "team", scopes: row.scopes ?? undefined } }
        : {
            ...base,
            auth: {
              type: "oauth-registered",
              secretSource: "platform",
              clientId: row.clientId ?? undefined,
              scopes: row.scopes ?? undefined,
            },
          };
  }
}

let dynamicVendorsLoadedAt = 0;
const DYNAMIC_VENDORS_TTL_MS = 30_000;

// Called once per request (server.ts, ahead of every catalog consumer) -
// cheap no-op once warm (a Date.now() comparison), so it costs nothing on
// the request paths that never touch the vendor catalog at all. A stale
// isolate serves up to 30s of lag on a newly-added vendor before its next
// natural refresh; forceRefreshDynamicVendors below skips that wait for the
// admin dashboard's own view of its own write.
export async function ensureDynamicVendorsLoaded(env: Env): Promise<void> {
  if (Date.now() - dynamicVendorsLoadedAt < DYNAMIC_VENDORS_TTL_MS) return;
  dynamicVendorsLoadedAt = Date.now();
  try {
    const rows = await getPlatformDO(env).listVendorCatalogEntries();
    dynamicVendors.length = 0;
    dynamicVendors.push(...rows.map(platformVendorRowToVendor));
  } catch {
    // Best-effort - a failed refresh just keeps whatever was loaded last
    // (or empty, on a first-ever load), same spirit as getPlatformSecret's
    // decrypt-failure fallback.
  }
}

export function forceRefreshDynamicVendors(env: Env): Promise<void> {
  dynamicVendorsLoadedAt = 0;
  return ensureDynamicVendorsLoaded(env);
}

/**
 * The catalog as OFFERED to a builder, a customer or the model (owner, 23 Sep
 * 2026): one-click connect is hidden for now, the whole catalog. Every vendor
 * is connected by its MCP server URL plus a token or the builder's own OAuth
 * app. A vendor already connected stays listed, so it can still be seen and
 * disconnected. Lookups by id (findVendorMcpServer) and token refresh still
 * see the whole catalog; the code behind one-click is untouched.
 */
export function offeredVendors(connected: Record<string, unknown> = {}): VendorMcpServer[] {
  return [...vendorMcpServers, ...dynamicVendors].filter((v) => v.id in connected);
}

export function findVendorMcpServer(id: string): VendorMcpServer | undefined {
  return vendorMcpServers.find((s) => s.id === id) ?? dynamicVendors.find((s) => s.id === id);
}
