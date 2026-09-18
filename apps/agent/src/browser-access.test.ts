import { describe, expect, it, vi } from "vitest";
import type { ToolSet } from "ai";
import {
  BROWSER_ACCESS_LEVELS,
  BROWSER_DRIVES_PER_DAY,
  BROWSER_READS_PER_DAY,
  browserAccessAtLeast,
  browserAccessFromRow,
  browserDailyCeiling,
  withBrowserCeiling,
} from "./browser-access";

describe("browserAccessFromRow", () => {
  it("defaults closed for a row that predates the column", () => {
    // The agent that existed before browsing did must not acquire the open
    // internet by being redeployed.
    expect(browserAccessFromRow(null)).toBe("off");
    expect(browserAccessFromRow({})).toBe("off");
    expect(browserAccessFromRow({ browser_access: null })).toBe("off");
  });

  it("reads each rung back", () => {
    expect(browserAccessFromRow({ browser_access: "off" })).toBe("off");
    expect(browserAccessFromRow({ browser_access: "read" })).toBe("read");
    expect(browserAccessFromRow({ browser_access: "drive" })).toBe("drive");
  });

  it("degrades an unknown rung to off, not to the strongest one it knows", () => {
    // THE POINT OF THE COLUMN BEING TEXT. A row written by a future version
    // that adds a fourth rung has to land as "no browser" on an older
    // deploy. Anything else means a deploy rollback silently grants more
    // reach than the value asked for.
    expect(browserAccessFromRow({ browser_access: "full" })).toBe("off");
    expect(browserAccessFromRow({ browser_access: "DRIVE" })).toBe("off");
    expect(browserAccessFromRow({ browser_access: "" })).toBe("off");
  });
});

describe("browserAccessAtLeast", () => {
  it("treats the rungs as a ladder, so drive includes read", () => {
    expect(browserAccessAtLeast("drive", "read")).toBe(true);
    expect(browserAccessAtLeast("read", "read")).toBe(true);
    expect(browserAccessAtLeast("read", "drive")).toBe(false);
    expect(browserAccessAtLeast("off", "read")).toBe(false);
  });
});

describe("the ceilings", () => {
  it("bounds driving far more tightly than reading", () => {
    // Not a style preference. A page read spends browser-hours, which are
    // cheap; a driven session holds one of the ten concurrent browsers the
    // whole ACCOUNT gets, which is what runs out first.
    expect(browserDailyCeiling("drive")).toBeLessThan(browserDailyCeiling("read"));
    expect(browserDailyCeiling("read")).toBe(BROWSER_READS_PER_DAY);
    expect(browserDailyCeiling("drive")).toBe(BROWSER_DRIVES_PER_DAY);
  });

  it("lists the rungs in ladder order, which the ladder itself relies on", () => {
    expect([...BROWSER_ACCESS_LEVELS]).toEqual(["off", "read", "drive"]);
  });
});

function fakeTools(execute: (input: unknown) => Promise<unknown>): ToolSet {
  return {
    browser_markdown: {
      description: "read a page",
      inputSchema: { type: "object" },
      execute,
    },
  } as unknown as ToolSet;
}

async function call(tools: ToolSet, input: unknown = { url: "https://example.com" }) {
  const execute = tools.browser_markdown?.execute;
  if (typeof execute !== "function") throw new Error("tool has no execute");
  return (execute as (i: unknown, o: unknown) => Promise<unknown>)(input, {});
}

describe("withBrowserCeiling", () => {
  it("passes the call through, and its arguments, while there is budget", async () => {
    const inner = vi.fn(async () => ({ markdown: "# hello" }));
    const tools = withBrowserCeiling(fakeTools(inner), "read", async () => true);

    await expect(call(tools)).resolves.toEqual({ markdown: "# hello" });
    expect(inner).toHaveBeenCalledWith({ url: "https://example.com" }, {});
  });

  it("refuses as a tool RESULT rather than by throwing", async () => {
    // A throw ends the step, and on a scheduled run the whole run, for a
    // limit that is ours rather than anything the builder did wrong. The
    // model should be able to say "I could not open anything" and carry on
    // answering from what it has.
    const inner = vi.fn(async () => ({ markdown: "should not happen" }));
    const tools = withBrowserCeiling(fakeTools(inner), "read", async () => false);

    const result = (await call(tools)) as { error: string; message: string };
    expect(result.error).toBe("browser_limit_reached");
    expect(result.message).toContain(String(BROWSER_READS_PER_DAY));
    expect(inner).not.toHaveBeenCalled();
  });

  it("says which rung ran out, because they are different conversations", async () => {
    const tools = withBrowserCeiling(fakeTools(async () => ({})), "drive", async () => false);
    const result = (await call(tools)) as { message: string };
    expect(result.message).toContain(String(BROWSER_DRIVES_PER_DAY));
    expect(result.message).toContain("browser sessions");
  });

  it("takes budget BEFORE the call, so a hanging page still counts", async () => {
    // A browser hour is spent by starting. A ceiling that only counted
    // completed calls would be one a timing-out page walks straight through,
    // which is exactly the call that costs the most.
    const order: string[] = [];
    const tools = withBrowserCeiling(
      fakeTools(async () => {
        order.push("called");
        throw new Error("page timed out");
      }),
      "read",
      async () => {
        order.push("counted");
        return true;
      },
    );

    await expect(call(tools)).rejects.toThrow("page timed out");
    expect(order).toEqual(["counted", "called"]);
  });

  it("counts every call, not just the first", async () => {
    const take = vi.fn(async () => true);
    const tools = withBrowserCeiling(fakeTools(async () => ({})), "read", take);
    await call(tools);
    await call(tools);
    await call(tools);
    expect(take).toHaveBeenCalledTimes(3);
  });

  it("leaves a tool with no execute alone rather than dropping it", async () => {
    // A provider-executed tool has no `execute` of ours to wrap. Skipping it
    // is right; silently removing it from the set would be a capability
    // disappearing for a reason nobody could find.
    const tools = withBrowserCeiling(
      { browser_markdown: { description: "x", inputSchema: {} } } as unknown as ToolSet,
      "read",
      async () => false,
    );
    expect(Object.keys(tools)).toEqual(["browser_markdown"]);
  });
});
