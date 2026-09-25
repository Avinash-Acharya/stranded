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
