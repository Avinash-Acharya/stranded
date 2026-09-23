import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../platform", () => ({ getPlatformDO: () => null }));
import { dynamicVendors, offeredVendors } from "./mcp-servers";



describe("offeredVendors", () => {
  afterEach(() => {
    dynamicVendors.length = 0;
  });

  it("hides the whole one-click catalog unless a vendor is already connected", () => {
    dynamicVendors.push(
      { id: "github", label: "GitHub", url: "https://x", auth: { type: "oauth-registered", secretSource: "platform" } },
      { id: "notion", label: "Notion", url: "https://y", auth: { type: "dcr" } },
    );
    expect(offeredVendors().map((v) => v.id)).toEqual([]);
    expect(offeredVendors({ github: {} }).map((v) => v.id)).toEqual(["github"]);
  });
});
