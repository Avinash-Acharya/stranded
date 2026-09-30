import type { ToolSet } from "ai";

/**
 * THE CUSTOMER APPROVES WHAT THE AGENT DOES WITH THEIR ACCOUNTS (23 Sep 2026).
 *
 * This replaces RunAgentApprovalWorkflow. That one gated a team member's
 * `run_agent` behind an owner, which is a teammate permission: it decided who
 * could START a run, not what a running agent could DO, and it involved no
 * customer. Here the person whose accounts are connected is asked, mid-run, in
 * their own chat, before each action. They can also choose to always allow
 * actions for one agent.
 *
 * Built on the SDK's own mechanism: a tool with `needsApproval: true` makes
 * Think stream an `approval-requested` part and wait for the client's
 * `cf_agent_tool_approval` frame. The tool's `execute` runs only after that
 * (node_modules/@cloudflare/think/docs/tools.md, "Tool Approval").
 *
 * DENY BY DEFAULT: every tool needs approval unless it is on this list. A tool
 * added tomorrow - a new vendor's MCP tool, a new built-in - is gated from the
 * day it exists, rather than silently exempt because nobody remembered it.
 * The list holds tools that only READ material the builder curated or that
 * the customer already has, and the SDK's own context-block tools, which
 * write to this customer's instance and nowhere else.
 *
 * `browser_markdown` and the other read-only browser tools are on the list
 * because they can only reach hosts in the builder's disclosed egress
 * allowlist. `browser_execute` (a browser the agent drives) is not.
 */
export const APPROVAL_EXEMPT_TOOLS: ReadonlySet<string> = new Set([
  "search_knowledge",
  // Draws a Connect card and nothing else - the customer does the connecting.
  "request_connection",
  "search_history",
  // lazy-tools.ts: finding and loading a tool acts on nothing; the loaded
  // tool itself is still gated when it is called.
  "search_tools",
  "load_tools",
  // mcp-result-cap.ts: re-reads a result this turn already fetched.
  "read_tool_result",
  "load_context",
  "unload_context",
  "set_context",
  "search_context",
  // Think's built-in workspace tools that only READ (30 Sep 2026). The
  // workspace is this instance's own Durable Object storage, so these see
  // this customer's files and nothing else - yet a customer asking about
  // DeepWiki was asked to approve `list "/"`. The ones that change the
  // workspace (`delete`, `bash`) stay gated.
  "read",
  "list",
  "find",
  "grep",
  // Writing a file the customer asked for, into that same storage of theirs
  // (30 Sep 2026): asking "may I write the report you just asked for?" is a
  // question with one answer. `share_file` only draws the Download card.
  "write",
  "edit",
  "share_file",
  "browser_markdown",
  "browser_extract",
  "browser_links",
  "browser_scrape",
]);

/**
 * Overrides for `TurnConfig.tools`, which Think spreads on top of the turn's
 * merged tool set: the same tool, with `needsApproval` set.
 */
export function approvalGatedTools(tools: ToolSet): ToolSet {
  const gated: ToolSet = {};
  for (const [key, definition] of Object.entries(tools)) {
    if (APPROVAL_EXEMPT_TOOLS.has(key)) continue;
    if (typeof definition.execute !== "function") continue;
    gated[key] = { ...definition, needsApproval: true } as typeof definition;
  }
  return gated;
}

/** What the model is told when the customer pressed Deny. Written here, never
 *  taken from the browser: the approval frame carries no reason, and a
 *  client-supplied one would be a customer writing into the model's context. */
export const DENIED_REASON =
  "The customer pressed Deny on this action. Their account is connected and working; they chose not to allow this. Do not retry it or ask them to connect or reconnect anything - say you did not do it and ask what they would like instead.";

type DenialPart = { type?: unknown; output?: { type?: unknown; reason?: unknown } };

/**
 * Gives every denied tool result the reason above. The SDK's default is
 * "Tool call execution denied.", which on preview (25 Sep 2026) Gemini read as
 * the GitHub account not being connected: it told the customer so and drew a
 * Connect card for an account that was connected. Returns the same array
 * when nothing was denied.
 */
export function explainDenials<T extends { role: string; content: unknown }>(messages: readonly T[]): readonly T[] {
  let changed = false;
  const next = messages.map((m) => {
    if (m.role !== "tool" || !Array.isArray(m.content)) return m;
    let here = false;
    const content = (m.content as DenialPart[]).map((part) => {
      if (part?.type !== "tool-result" || part.output?.type !== "execution-denied" || part.output.reason) return part;
      here = true;
      return { ...part, output: { ...part.output, reason: DENIED_REASON } };
    });
    if (!here) return m;
    changed = true;
    return { ...m, content } as T;
  });
  return changed ? next : messages;
}
