// AES-GCM helpers over Web Crypto for the credential vault (KB §8.8).
// `importVaultKey`/`encryptSecret`/`decryptSecret` are key-shape-agnostic -
// they're used both to import the root Worker secret and to use a team's
// unwrapped DEK. See the envelope-encryption helpers below for how the two
// relate.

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

export async function importVaultKey(secret: string): Promise<CryptoKey> {
  const raw = fromBase64(secret);
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(
  key: CryptoKey,
  plaintext: string,
): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const buffer = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  return { ciphertext: toBase64(new Uint8Array(buffer)), iv: toBase64(iv) };
}

export async function decryptSecret(
  key: CryptoKey,
  ciphertext: string,
  iv: string,
): Promise<string> {
  const buffer = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(iv) },
    key,
    fromBase64(ciphertext),
  );
  return new TextDecoder().decode(buffer);
}

// Envelope encryption (KB §8.8): each team gets its own random DEK, which is
// what actually encrypts that team's credentials. The DEK itself is "wrapped"
// (encrypted) under the root key above before being stored. Compromising one
// team's wrapped DEK doesn't expose any other team's; compromising the root
// key still does - that's a future KMS problem, not this one.

export async function generateDek(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
}

export async function wrapDek(
  rootKey: CryptoKey,
  dek: CryptoKey,
): Promise<{ wrapped: string; iv: string }> {
  const raw = await crypto.subtle.exportKey("raw", dek);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const buffer = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, rootKey, raw);
  return { wrapped: toBase64(new Uint8Array(buffer)), iv: toBase64(iv) };
}

export async function unwrapDek(
  rootKey: CryptoKey,
  wrapped: string,
  iv: string,
): Promise<CryptoKey> {
  const raw = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(iv) },
    rootKey,
    fromBase64(wrapped),
  );
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
