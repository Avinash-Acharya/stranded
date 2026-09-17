// ENCRYPTING ONE SMALL SECRET AT REST, in `web`.
//
// The one thing this holds is a payment processor's WEBHOOK SIGNING SECRET -
// see `processor_endpoint` in schema.ts for why holding one does not make
// Stranded a party to anybody's money. It is encrypted rather than hashed
// because HMAC verification needs the real bytes back, and it is encrypted
// rather than stored plainly because a D1 read should not be enough to forge
// somebody's payment events.
//
// WHY NOT THE AGENT'S VAULT. `apps/agent/src/crypto.ts` already does this,
// with envelope encryption and a per-team key, and reusing it was the first
// idea. Three things killed it. The vault is keyed per INSTANCE
// (`/a/<agent>/u/<endUser>`) because it holds one customer's connected
// account; a team-level platform secret does not have that shape, and bending
// it to fit weakens the rule that a scope is derived from its name rather than
// passed as a flag - the rule that stops an end-user scope quietly borrowing
// the builder's credentials. It lives on the agent Worker, so verification
// would fail whenever that Worker was unreachable, and a webhook that cannot
// be verified during an unrelated outage is a payment silently lost. And it
// would make the hot path two Workers deep to check one HMAC.
//
// So: one key, held as a Worker secret, used directly. No envelope, because
// envelope encryption buys per-tenant blast radius, and with one secret per
// team of a kind that cannot spend anything, the extra moving part costs more
// than it protects. Rotating it means re-pasting the signing secrets, which is
// a page in the product rather than a migration.

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** The root key, from the WEBHOOK_KEY Worker secret (32 random bytes, base64).
 *  Throws rather than falling back to anything: a missing key must be a loud
 *  failure on the one route that needs it, never a silent downgrade to storing
 *  secrets in the clear. */
async function rootKey(secret: string | undefined): Promise<CryptoKey> {
  if (!secret) throw new Error("WEBHOOK_KEY is not set");
  const raw = fromBase64(secret);
  if (raw.length !== 32) throw new Error("WEBHOOK_KEY must be 32 bytes, base64 encoded");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealSecret(
  key: string | undefined,
  plaintext: string,
): Promise<{ ciphertext: string; iv: string }> {
  const cryptoKey = await rootKey(key);
  // A fresh 96-bit IV per encryption. Reusing one under the same key is the
  // way AES-GCM fails catastrophically rather than gracefully.
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const buffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    cryptoKey,
    new TextEncoder().encode(plaintext),
  );
  return { ciphertext: toBase64(new Uint8Array(buffer)), iv: toBase64(iv) };
}

export async function openSecret(
  key: string | undefined,
  ciphertext: string,
  iv: string,
): Promise<string> {
  const cryptoKey = await rootKey(key);
  const buffer = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(iv) },
    cryptoKey,
    fromBase64(ciphertext),
  );
  return new TextDecoder().decode(buffer);
}

/** SHA-256, hex. For the URL's path secret, which never needs reading back. */
export async function hashToken(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Compare two strings without leaking, through how long it takes, how much of
 * them matched.
 *
 * The length check short-circuits and that is fine: the length of a signature
 * is public knowledge. What must not leak is WHERE two same-length values
 * first differ, because an attacker who learns that can find a valid signature
 * one character at a time instead of all at once.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** A URL-safe random token, for the path secret and the endpoint id. */
export function randomToken(bytes = 24): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  return toBase64(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
