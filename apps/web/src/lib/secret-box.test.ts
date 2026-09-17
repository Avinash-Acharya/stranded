import { describe, expect, it } from "vitest";
import { hashToken, openSecret, randomToken, sealSecret, timingSafeEqual } from "./secret-box";

const KEY = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i * 7)));

describe("sealing a secret", () => {
  it("round-trips", async () => {
    const sealed = await sealSecret(KEY, "whsec_abc123");
    expect(await openSecret(KEY, sealed.ciphertext, sealed.iv)).toBe("whsec_abc123");
  });

  // AES-GCM fails catastrophically rather than gracefully when an IV repeats
  // under one key, so a fresh one per encryption is not a nicety.
  it("uses a new iv every time", async () => {
    const a = await sealSecret(KEY, "same");
    const b = await sealSecret(KEY, "same");
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it("will not open with a different key", async () => {
    const sealed = await sealSecret(KEY, "whsec_abc123");
    const other = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
    await expect(openSecret(other, sealed.ciphertext, sealed.iv)).rejects.toThrow();
  });

  // A missing key must be a loud failure on the route that needs it, never a
  // silent downgrade to storing secrets in the clear.
  it("throws rather than falling back when the key is missing", async () => {
    await expect(sealSecret(undefined, "x")).rejects.toThrow(/WEBHOOK_KEY/);
  });

  it("refuses a key that is the wrong length", async () => {
    await expect(sealSecret(btoa("short"), "x")).rejects.toThrow(/32 bytes/);
  });
});

describe("timingSafeEqual", () => {
  it("matches identical strings and nothing else", () => {
    expect(timingSafeEqual("abc", "abc")).toBe(true);
    expect(timingSafeEqual("abc", "abd")).toBe(false);
    expect(timingSafeEqual("abc", "ab")).toBe(false);
    expect(timingSafeEqual("", "")).toBe(true);
  });
});

describe("tokens", () => {
  it("hashes to stable hex", async () => {
    const a = await hashToken("hello");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashToken("hello")).toBe(a);
    expect(await hashToken("hellp")).not.toBe(a);
  });

  // The path secret lands in a URL, so anything needing escaping there would
  // be a URL that stops working once pasted into a dashboard.
  it("produces url-safe tokens with no padding", () => {
    for (let i = 0; i < 20; i++) {
      expect(randomToken()).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });

  it("does not repeat", () => {
    const seen = new Set(Array.from({ length: 50 }, () => randomToken()));
    expect(seen.size).toBe(50);
  });
});
