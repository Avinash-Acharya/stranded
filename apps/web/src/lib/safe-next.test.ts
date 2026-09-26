import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

// `next` is attacker-controllable (it comes off the URL) and decides where a
// successful login sends the browser. better-auth validates callbackURL
// server-side too, so this is the first line rather than the only one - but
// a first line that disagrees with the server just turns a clean fallback
// into an opaque FORBIDDEN, so these cases track better-auth's own rule.
describe("safeNext", () => {
  it("passes through an ordinary same-origin path", () => {
    expect(safeNext("/org")).toBe("/org");
    expect(safeNext("/accept-invite?id=abc-123")).toBe("/accept-invite?id=abc-123");
    expect(safeNext("/agents/agent_default")).toBe("/agents/agent_default");
    // The listing's "Choose a tier" goes through sign-in and back to this.
    const checkout = "/api/me/checkout?team=general&agent=github-monitor&plan=4f1c2b9e-0a7d-4c3e-9b1a-2d5e6f7a8b9c";
    expect(safeNext(checkout)).toBe(checkout);
  });

  it("rejects an absolute URL", () => {
    expect(safeNext("https://evil.example/steal")).toBeNull();
    expect(safeNext("http://evil.example")).toBeNull();
  });

  it("rejects protocol-relative URLs", () => {
    expect(safeNext("//evil.example")).toBeNull();
  });

  it("REGRESSION: rejects the backslash variants the old check let through", () => {
    // The previous rule was startsWith("/") && !startsWith("//"), which these
    // all pass. Browsers normalise backslashes to forward slashes in URLs, so
    // each of these leaves the origin.
    // Built with fromCharCode rather than a source-level escape: writing
    // these as string escapes is exactly how the implementation's own
    // backslash got silently eaten and the rule stopped working.
    const BS = String.fromCharCode(92);
    for (const raw of [
      `/${BS}evil.example`,
      `/${BS}/evil.example`,
      "/%2fevil.example",
      "/%5cevil.example",
    ]) {
      expect(safeNext(raw)).toBeNull();
    }
  });

  it("rejects empty and missing values", () => {
    expect(safeNext(null)).toBeNull();
    expect(safeNext("")).toBeNull();
  });

  it("rejects a path with characters outside the allowed set", () => {
    expect(safeNext("/org#fragment")).toBeNull();
    expect(safeNext("/org<script>")).toBeNull();
  });
});
