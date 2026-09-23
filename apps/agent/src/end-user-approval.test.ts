import { describe, expect, it } from "vitest";
import { approvalGatedTools } from "./end-user-approval";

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
