import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { approvalGatedTools, DENIED_REASON, explainDenials } from "./end-user-approval";

const run = async () => "ok";

describe("approvalGatedTools", () => {
  it("gates every tool that can act, and leaves reads alone", () => {
    const gated = approvalGatedTools({
      tool_gmail_send_email: { execute: run, inputSchema: {} },
      imap: { execute: run, inputSchema: {} },
      browser_execute: { execute: run, inputSchema: {} },
      search_knowledge: { execute: run, inputSchema: {} },
      browser_markdown: { execute: run, inputSchema: {} },
    } as never);
    expect(Object.keys(gated).sort()).toEqual(["browser_execute", "imap", "tool_gmail_send_email"]);
    for (const tool of Object.values(gated)) expect((tool as { needsApproval?: boolean }).needsApproval).toBe(true);
  });

  it("lets the agent read, write and share workspace files without asking, but not delete or run bash", () => {
    const names = ["read", "list", "find", "grep", "write", "edit", "share_file", "delete", "bash"];
    const gated = approvalGatedTools(
      Object.fromEntries(names.map((n) => [n, { execute: run, inputSchema: {} }])) as never,
    );
    expect(Object.keys(gated).sort()).toEqual(["bash", "delete"]);
  });
});

describe("explainDenials", () => {
  const denied = {
    role: "tool",
    content: [{ type: "tool-result", toolCallId: "c1", toolName: "github_get_me", output: { type: "execution-denied" } }],
  };

  it("tells the model the customer pressed Deny", () => {
    const out = explainDenials([{ role: "user", content: "hi" }, denied]);
    expect((out[1]!.content as unknown as Array<{ output: { reason: string } }>)[0]!.output.reason).toBe(DENIED_REASON);
  });

  it("returns the same array when nothing was denied", () => {
    const messages = [{ role: "user", content: "hi" }];
    expect(explainDenials(messages)).toBe(messages);
  });

  it("keeps a reason that is already there", () => {
    const own = { role: "tool", content: [{ type: "tool-result", output: { type: "execution-denied", reason: "x" } }] };
    const messages = [own];
    expect(explainDenials(messages)).toBe(messages);
  });
});

// Answering an approval card makes Think run beforeTurn again, as a
// continuation of the same turn. Billing it again cost a customer two runs
// for one message (preview, 26 Sep 2026). admitTurn is a Durable Object
// method, so this reads the source the way mcp-server.test.ts does.
describe("an approval continuation is not billed twice", () => {
  const server = readFileSync(new URL("./server.ts", import.meta.url), "utf8");
  const team = readFileSync(new URL("./team.ts", import.meta.url), "utf8");

  it("beforeTurn tells admitTurn it is a continuation", () => {
    expect(server).toMatch(/team\.admitTurn\(\{[^}]*continuation: ctx\.continuation/);
  });

  it("admitTurn returns before it counts a run", () => {
    const skip = team.indexOf("if (input.continuation) return { ok: true, consumed: null };");
    expect(skip).toBeGreaterThan(-1);
    expect(skip).toBeLessThan(team.indexOf("consumeRunRow(sql,"));
    expect(skip).toBeLessThan(team.indexOf("recordBillableRun(sql,"));
    expect(skip).toBeGreaterThan(team.indexOf('reason: "suspended"'));
  });
});
