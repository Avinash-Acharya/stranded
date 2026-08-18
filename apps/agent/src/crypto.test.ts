import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  generateDek,
  importVaultKey,
  unwrapDek,
  wrapDek,
} from "./crypto";

function base64Key(fill: number): string {
  const bytes = new Uint8Array(32).fill(fill);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

const ROOT_SECRET = base64Key(1);
const OTHER_ROOT_SECRET = base64Key(2);

describe("DEK wrapping (envelope encryption)", () => {
  it("wraps and unwraps a DEK back into a working key", async () => {
    const rootKey = await importVaultKey(ROOT_SECRET);
    const dek = await generateDek();
    const { wrapped, iv } = await wrapDek(rootKey, dek);
    const unwrapped = await unwrapDek(rootKey, wrapped, iv);

    const { ciphertext, iv: secretIv } = await encryptSecret(dek, "sk-original");
    const plaintext = await decryptSecret(unwrapped, ciphertext, secretIv);
    expect(plaintext).toBe("sk-original");
  });

  it("rejects unwrapping with the wrong root key", async () => {
    const rootKey = await importVaultKey(ROOT_SECRET);
    const wrongRootKey = await importVaultKey(OTHER_ROOT_SECRET);
    const dek = await generateDek();
    const { wrapped, iv } = await wrapDek(rootKey, dek);

    await expect(unwrapDek(wrongRootKey, wrapped, iv)).rejects.toThrow();
  });
});

describe("encryptSecret", () => {
  it("produces different ciphertext for the same plaintext on repeated calls", async () => {
    const rootKey = await importVaultKey(ROOT_SECRET);
    const dek = await generateDek();
    const first = await encryptSecret(dek, "same-plaintext");
    const second = await encryptSecret(dek, "same-plaintext");

    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });
});
