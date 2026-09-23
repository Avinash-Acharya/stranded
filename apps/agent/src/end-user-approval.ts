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
  "load_context",
  "unload_context",
  "set_context",
  "search_context",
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
