import { describe, expect, it } from "vitest";
import { capMcpResult, ToolResultStore } from "./mcp-result-cap";

describe("capMcpResult", () => {
  it("passes a result under the cap through untouched", () => {
    const result = { content: [{ type: "text", text: "ok" }], structuredContent: { a: 1 } };
    expect(capMcpResult(result, 1000)).toBe(result);
  });

  it("cuts an oversized result to one text part within the cap, dropping structuredContent", () => {
    const result = {
      content: [{ type: "text", text: "x".repeat(5000) }],
      structuredContent: { rows: Array.from({ length: 500 }, (_, i) => i) },
    };
    const capped = capMcpResult(result, 1000);
    expect(capped.structuredContent).toBeUndefined();
    expect(capped.content).toHaveLength(1);
    const text = capped.content![0].text!;
    expect(text.length).toBeLessThanOrEqual(1000);
    expect(text).toMatch(/^x+/);
    expect(text).toContain("Truncated by Stranded");
  });

  it("falls back to the JSON when the server returned no text", () => {
    const result = { content: [] as { type: string; text?: string }[], structuredContent: { rows: "y".repeat(3000) } };
    const text = capMcpResult(result, 500).content![0].text!;
    expect(text.startsWith('{"rows":"yyy')).toBe(true);
    expect(text.length).toBeLessThanOrEqual(500);
  });
});

describe("ToolResultStore", () => {
  it("keeps a cut result so the model can page through the rest", () => {
    const store = new ToolResultStore();
    const body = "a".repeat(1500) + "b".repeat(1500);
    const capped = capMcpResult({ content: [{ type: "text", text: body }] }, 1000, store);
    const shown = capped.content![0].text!;
    expect(shown).toContain('read_tool_result with id "r1" and offset 600');
    const page = store.read("r1", 600, 2000);
    expect(page).toMatchObject({ offset: 600, total: 3000, nextOffset: 2600 });
    expect(store.read("r1", 2600, 2000)).not.toHaveProperty("nextOffset");
    store.clear();
    expect(store.read("r1", 0)).toHaveProperty("error");
  });
});
