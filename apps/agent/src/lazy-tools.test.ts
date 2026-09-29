import { describe, expect, it } from "vitest";
import { lazyActiveKeys, lazyToolTools, mcpToolKey, searchCatalog } from "./lazy-tools";

const catalog = [
  { serverId: "a-b", name: "create_invoice", description: "Create a new invoice for a customer" },
  { serverId: "a-b", name: "list_invoices", description: "List invoices" },
  { serverId: "c", name: "send_email", description: "Send an email" },
];

describe("lazy tools", () => {
  it("keys match the SDK's getAITools naming", () => {
    expect(mcpToolKey("a-b", "x")).toBe("tool_ab_x");
  });

  it("ranks by word overlap and drops non-matches", () => {
    const hits = searchCatalog(catalog, "create invoice");
    expect(hits[0].name).toBe("tool_ab_create_invoice");
    expect(hits.map((h) => h.name)).not.toContain("tool_c_send_email");
  });

  it("load_tools only loads names that exist, and only loaded MCP tools stay active", async () => {
    const loaded = new Set<string>();
    const tools = lazyToolTools(() => catalog, loaded);
    const exec = tools.load_tools.execute as (i: { names: string[] }, o: unknown) => Promise<unknown>;
    const out = await exec({ names: ["tool_c_send_email", "tool_nope"] }, {});
    expect(out).toEqual({ loaded: ["tool_c_send_email"], unknown: ["tool_nope"] });
    expect(lazyActiveKeys(["search_tools", "tool_ab_list_invoices", "tool_c_send_email"], loaded)).toEqual([
      "search_tools",
      "tool_c_send_email",
    ]);
  });
});
