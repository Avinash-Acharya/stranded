import { Agent } from "agents";
import { decryptSecret, encryptSecret, importVaultKey } from "./crypto";

// Final verdict on tool connectivity (Aug 2026), Part 1: "Two kinds of
// secret, kept apart. Team credentials -> per-team DEK, TeamDO. Platform
// secrets (your client secrets) -> one platform_secrets table ... encrypted
// under the root key ... Secrets Store holds exactly one thing: the root
// key." Corrected in the same conversation from "one platform_secrets table
// in D1" to this singleton Durable Object, once it came out that
// CREDENTIAL_KEY (the Secrets Store root key, KB §8.8) binds only to this
// `agent` Worker, never to `web` - and D1 only binds to `web`. Binding the
// root key onto `web` too (hundreds of transitive npm packages, public
// attack surface) to satisfy a literal D1 table was judged a worse tradeoff
// than reusing the encrypt/decrypt path `agent` already has for team
// credentials (crypto.ts), just without the per-team DEK layer - platform
// secrets have no tenants to isolate from each other, so one encryption
// layer under the root key is enough (KB §8.8's new "two kinds of secret"
// note has the full reasoning).
//
// Deliberately NOT reachable from TeamDO.setCredential()/getCredential() -
// different table, different class, different Durable Object entirely, so a
// future "show my team's credentials" read path can never accidentally
// surface a platform secret shared across every team connected to a vendor.
//
// Not a hot path: connects are rare (a handful per team, ever), so no
// caching here beyond what a single request needs - see the "preload before
// addMcpServer" pattern in server.ts's connectVendor for why the read
// itself has to happen before the SDK's synchronous createMcpOAuthProvider
// callback, not because this class needs to be fast.
// A dynamically-added catalog entry (admin dashboard, apps/admin) - the non-
// secret half of a VendorMcpServer row (tools/mcp-servers.ts). The matching
// client secret, when auth_type is oauth-registered/platform, lives in
// platform_secrets above, keyed by the same vendor_id - never duplicated
// here. client_id is deliberately plaintext (KB §8.7: "public config, safe
// in git" - true whether it sits in a Worker var or this table).
export interface PlatformVendorRow {
  vendorId: string;
  label: string;
  url: string;
  authType: "none" | "token" | "dcr" | "oauth-registered";
  secretSource: "platform" | "team" | null;
  clientId: string | null;
  credentialProvider: string | null;
  scopes: string[] | null;
  logoUrl: string | null;
  hasSecret: boolean;
}

export class PlatformDO extends Agent<Env> {
  private ready = false;

  private ensureReady(): void {
    if (this.ready) return;
    this.sql`
      CREATE TABLE IF NOT EXISTS platform_secrets (
        vendor_id  TEXT PRIMARY KEY,
        ciphertext TEXT NOT NULL,
        iv         TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `;
    // Admin-dashboard-added vendors (apps/admin, gated the same way as
    // setPlatformSecret below) - lets a new vendor MCP server go live
    // without a code change + redeploy of this Worker. Built-in vendors
    // (tools/mcp-servers.ts's `vendorMcpServers`) never get a row here;
    // findVendorMcpServer checks both.
    this.sql`
      CREATE TABLE IF NOT EXISTS platform_vendors (
        vendor_id           TEXT PRIMARY KEY,
        label               TEXT NOT NULL,
        url                 TEXT NOT NULL,
        auth_type           TEXT NOT NULL,
        secret_source       TEXT,
        client_id           TEXT,
        credential_provider TEXT,
        scopes              TEXT,
        logo_url            TEXT,
        created_at          TEXT NOT NULL,
        updated_at          TEXT NOT NULL
      )
    `;
    this.ready = true;
  }

  private async importRootKey(): Promise<CryptoKey> {
    // Same Secrets Store binding team.ts's getDek() reads (KB §8.8) - one
    // root key, two independent uses (wrapping a team DEK vs. encrypting a
    // platform secret directly), never the other way around.
    return importVaultKey(await this.env.CREDENTIAL_KEY.get());
  }

  // Server-side only, called from an owner-only admin route
  // (/debug/platform-secret, server.ts) - never from a tool, never surfaced
  // to the model. Same "the agent never sees the credential" rule as team
  // credentials (KB §8.8), just for a secret with no team to belong to.
  async setPlatformSecret(vendorId: string, plaintext: string): Promise<void> {
    this.ensureReady();
    const key = await this.importRootKey();
    const { ciphertext, iv } = await encryptSecret(key, plaintext);
    this.sql`
      INSERT INTO platform_secrets (vendor_id, ciphertext, iv, updated_at)
      VALUES (${vendorId}, ${ciphertext}, ${iv}, datetime('now'))
      ON CONFLICT(vendor_id) DO UPDATE SET
        ciphertext = excluded.ciphertext,
        iv = excluded.iv,
        updated_at = excluded.updated_at
    `;
  }

  async getPlatformSecret(vendorId: string): Promise<string | null> {
    this.ensureReady();
    const rows = this.sql<{ ciphertext: string; iv: string }>`
      SELECT ciphertext, iv FROM platform_secrets WHERE vendor_id = ${vendorId}
    `;
    const row = rows[0];
    if (!row) return null;
    try {
      const key = await this.importRootKey();
      return await decryptSecret(key, row.ciphertext, row.iv);
    } catch {
      // Same defensive fallback as TeamDO.getCredential(): a row encrypted
      // under a since-rotated root key must not throw the connect flow, just
      // read as "not configured yet".
      return null;
    }
  }

  async deletePlatformSecret(vendorId: string): Promise<void> {
    this.ensureReady();
    this.sql`DELETE FROM platform_secrets WHERE vendor_id = ${vendorId}`;
  }

  async listPlatformSecretVendorIds(): Promise<string[]> {
    this.ensureReady();
    const rows = this.sql<{ vendor_id: string }>`SELECT vendor_id FROM platform_secrets`;
    return rows.map((r) => r.vendor_id);
  }

  // Server-side only, called from the admin-dashboard routes (server.ts's
  // /admin/vendors, same PLATFORM_ADMIN_SECRET gate as setPlatformSecret
  // above). The client secret, if any, is written separately via
  // setPlatformSecret - this never touches that table directly, so a caller
  // that only wants to edit the label/url/logo can't accidentally clobber an
  // already-stored secret by omitting it.
  async setVendorCatalogEntry(row: Omit<PlatformVendorRow, "hasSecret">): Promise<void> {
    this.ensureReady();
    this.sql`
      INSERT INTO platform_vendors
        (vendor_id, label, url, auth_type, secret_source, client_id, credential_provider, scopes, logo_url, created_at, updated_at)
      VALUES (
        ${row.vendorId}, ${row.label}, ${row.url}, ${row.authType}, ${row.secretSource},
        ${row.clientId}, ${row.credentialProvider}, ${row.scopes ? JSON.stringify(row.scopes) : null},
        ${row.logoUrl}, datetime('now'), datetime('now')
      )
      ON CONFLICT(vendor_id) DO UPDATE SET
        label = excluded.label,
        url = excluded.url,
        auth_type = excluded.auth_type,
        secret_source = excluded.secret_source,
        client_id = excluded.client_id,
        credential_provider = excluded.credential_provider,
        scopes = excluded.scopes,
        logo_url = excluded.logo_url,
        updated_at = excluded.updated_at
    `;
  }

  // Sets only logo_url on an existing row - split from setVendorCatalogEntry
  // so the admin dashboard's "upload logo" step (which happens before the
  // rest of the form is known to be valid, since the file has to go to R2
  // first to get a URL) never has to resend every other field just to avoid
  // wiping them.
  async setVendorLogoUrl(vendorId: string, logoUrl: string): Promise<void> {
    this.ensureReady();
    this.sql`UPDATE platform_vendors SET logo_url = ${logoUrl}, updated_at = datetime('now') WHERE vendor_id = ${vendorId}`;
  }

  async listVendorCatalogEntries(): Promise<PlatformVendorRow[]> {
    this.ensureReady();
    const rows = this.sql<{
      vendor_id: string;
      label: string;
      url: string;
      auth_type: PlatformVendorRow["authType"];
      secret_source: string | null;
      client_id: string | null;
      credential_provider: string | null;
      scopes: string | null;
      logo_url: string | null;
    }>`SELECT * FROM platform_vendors`;
    const secretVendorIds = new Set(await this.listPlatformSecretVendorIds());
    return rows.map((r) => ({
      vendorId: r.vendor_id,
      label: r.label,
      url: r.url,
      authType: r.auth_type,
      secretSource: (r.secret_source as PlatformVendorRow["secretSource"]) ?? null,
      clientId: r.client_id,
      credentialProvider: r.credential_provider,
      scopes: r.scopes ? (JSON.parse(r.scopes) as string[]) : null,
      logoUrl: r.logo_url,
      hasSecret: secretVendorIds.has(r.vendor_id),
    }));
  }

  async deleteVendorCatalogEntry(vendorId: string): Promise<void> {
    this.ensureReady();
    this.sql`DELETE FROM platform_vendors WHERE vendor_id = ${vendorId}`;
    this.sql`DELETE FROM platform_secrets WHERE vendor_id = ${vendorId}`;
  }

  private ensureCallbackRouteTable(): void {
    this.sql`
      CREATE TABLE IF NOT EXISTS oauth_callback_routes (
        state      TEXT PRIMARY KEY,
        team_id    TEXT NOT NULL,
        agent_name TEXT NOT NULL DEFAULT 'agent_default',
        expires_at INTEGER NOT NULL
      )
    `;
    // Live-caught (Aug 2026): this table predates `agent_name` (it originally
    // just routed state->teamId, back when every OAuth connect was hardcoded
    // to agent_default) - `CREATE TABLE IF NOT EXISTS` above is a no-op
    // against the table that already exists in the deployed PlatformDO
    // singleton, so the new column never actually landed there and every
    // `putOAuthCallbackRoute` call started throwing "no column named
    // agent_name". Same backfill idiom team.ts's knowledge_meta table already
    // uses for this exact situation (new column on a table that predates it).
    try {
      this.sql`ALTER TABLE oauth_callback_routes ADD COLUMN agent_name TEXT NOT NULL DEFAULT 'agent_default'`;
    } catch {
      // Column already exists - expected on every call after the first.
    }
  }

  // Replaces the old OAUTH_CALLBACK_TEAMS KV binding (Aug 2026): live-caught
  // a real Sentry connect that completed the whole OAuth round trip - click
  // Connect, approve on Sentry, land back on /mcp/callback - in well under a
  // minute, and still got "Unauthorized" because the callback's KV .get()
  // missed the .put() written moments earlier by connectVendor. KV is
  // eventually consistent across Cloudflare's edge (its own docs put
  // propagation at up to ~60s); a write and a read landing on different
  // colos is exactly the "different request, different edge location" shape
  // this route always has. This DO is already a fixed-name singleton
  // (getPlatformDO), so routing the same state->teamId mapping through it
  // instead gives read-after-write consistency for free - the write and the
  // read of a given key always hit the same object, no propagation window.
  async putOAuthCallbackRoute(state: string, teamId: string, agentName: string): Promise<void> {
    this.ensureCallbackRouteTable();
    this.sql`
      INSERT INTO oauth_callback_routes (state, team_id, agent_name, expires_at)
      VALUES (${state}, ${teamId}, ${agentName}, ${Date.now() + 30 * 60 * 1000})
      ON CONFLICT(state) DO UPDATE SET team_id = excluded.team_id, agent_name = excluded.agent_name, expires_at = excluded.expires_at
    `;
  }

  // Get-and-delete in one call (the KV version needed two separate calls -
  // get() then delete() - which was its own small window for a duplicate
  // callback delivery to race a legitimate one; a single RPC into one DO
  // closes that too, not just the consistency gap above). Also sweeps
  // expired rows on every call rather than on a schedule - traffic here is a
  // handful of connects per team, ever, so there's no volume to justify
  // anything more than piggybacking the cleanup on the next real read.
  async takeOAuthCallbackRoute(state: string): Promise<{ teamId: string; agentName: string } | null> {
    this.ensureCallbackRouteTable();
    this.sql`DELETE FROM oauth_callback_routes WHERE expires_at < ${Date.now()}`;
    const rows = this.sql<{ team_id: string; agent_name: string }>`
      SELECT team_id, agent_name FROM oauth_callback_routes WHERE state = ${state}
    `;
    const row = rows[0];
    if (!row) return null;
    this.sql`DELETE FROM oauth_callback_routes WHERE state = ${state}`;
    return { teamId: row.team_id, agentName: row.agent_name };
  }
}

const PLATFORM_DO_NAME = "platform";

export function getPlatformDO(env: Env): DurableObjectStub<PlatformDO> {
  return env.PlatformDO.get(env.PlatformDO.idFromName(PLATFORM_DO_NAME));
}

export async function getPlatformSecret(env: Env, vendorId: string): Promise<string | null> {
  return getPlatformDO(env).getPlatformSecret(vendorId);
}
