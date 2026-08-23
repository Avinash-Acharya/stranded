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
}

const PLATFORM_DO_NAME = "platform";

export function getPlatformDO(env: Env): DurableObjectStub<PlatformDO> {
  return env.PlatformDO.get(env.PlatformDO.idFromName(PLATFORM_DO_NAME));
}

export async function getPlatformSecret(env: Env, vendorId: string): Promise<string | null> {
  return getPlatformDO(env).getPlatformSecret(vendorId);
}
