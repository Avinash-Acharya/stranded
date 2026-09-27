import { describe, expect, it } from "vitest";
import { isTrackablePublicPath } from "./public-paths";

describe("isTrackablePublicPath", () => {
  it("tracks the marketing pages and listings", () => {
    for (const p of ["/", "/blog", "/blog/how-to-monetize-ai-agents", "/faq", "/docs", "/directory", "/acme/triage"]) {
      expect(isTrackablePublicPath(p), p).toBe(true);
    }
  });
  it("never tracks the app, the dashboard or a credential-bearing page", () => {
    for (const p of ["/agents", "/agents/x/chat", "/dashboard", "/dashboard/a/acme/triage/chat", "/api/me", "/login", "/oauth/consent", "/reset-password"]) {
      expect(isTrackablePublicPath(p), p).toBe(false);
    }
  });
  it("matches whole segments, not string prefixes", () => {
    expect(isTrackablePublicPath("/organic/agent")).toBe(true);
  });
});
