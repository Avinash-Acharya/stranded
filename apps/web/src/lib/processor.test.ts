import { describe, expect, it } from "vitest";
import { MAX_PORTAL_URL, normalisePortalUrl } from "./processor";

// THE ONE BRANCH ON THIS PATH WORTH A TEST. The portal link is the only
// builder-supplied string in the product that becomes an `href` on a page
// somebody else's customer reads, so what it refuses matters more than what
// it accepts.

describe("normalisePortalUrl", () => {
  it("keeps a real Stripe portal link", () => {
    expect(normalisePortalUrl("https://billing.stripe.com/p/login/test_abc")).toBe(
      "https://billing.stripe.com/p/login/test_abc",
    );
  });

  it("clears on empty or whitespace, rather than refusing", () => {
    // A builder taking the link back down must not have to delete their whole
    // endpoint to do it.
    expect(normalisePortalUrl("")).toBeNull();
    expect(normalisePortalUrl("   ")).toBeNull();
  });

  it("trims before it parses", () => {
    expect(normalisePortalUrl("  https://billing.stripe.com/x  ")).toBe(
      "https://billing.stripe.com/x",
    );
  });

  it("refuses every scheme that is not https", () => {
    // The whole reason this function exists: each of these renders as an
    // href and two of them execute.
    expect(normalisePortalUrl("javascript:alert(1)")).toBe(false);
    expect(normalisePortalUrl("JavaScript:alert(1)")).toBe(false);
    expect(normalisePortalUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(normalisePortalUrl("http://billing.stripe.com/x")).toBe(false);
  });

  it("refuses something that is not a URL at all", () => {
    expect(normalisePortalUrl("billing.stripe.com/p/login")).toBe(false);
    expect(normalisePortalUrl("ask my support team")).toBe(false);
  });

  it("refuses a value past the column's cap", () => {
    expect(normalisePortalUrl(`https://x.example/${"a".repeat(MAX_PORTAL_URL)}`)).toBe(false);
  });
});
