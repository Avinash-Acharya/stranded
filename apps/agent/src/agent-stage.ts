// Stage visibility feature: the framework's own "memory" context block
// (configureSession, server.ts) auto-registers a `set_context` tool the
// model can call mid-turn to jot a short-term note - that's a genuine extra
// tool-call/tool-result/generate round-trip versus a plain text reply, and
// with nothing on screen for it the chat looked stalled (live-verified: "way
// slower than usual... I don't see thinking, only briefly"). This maps a
// tool name to a human label for the stage broadcast server.ts's
// beforeToolCall/afterToolCall hooks send. Pure and synchronous, extracted
// to its own module rather than left inline in server.ts, so it's
// unit-testable without a Workers runtime - server.ts itself imports
// `cloudflare:sockets` at the top, which no test file in this repo can
// resolve under plain Node vitest (confirmed: nothing imports "./server"
// today) - same reasoning agent-profile.ts/knowledge-decay.ts/team-agents.ts
// already document for why their own pure logic lives outside server.ts.
//
// Deliberately a small named-case map, not a generic "humanize this
// identifier" transform - a wrong or vague label here is a UX regression
// (KB's "no flexible abstraction" instinct applies to display strings too),
// and every current tool name is known ahead of time (tools/registry.ts's
// catalog plus the framework's own set_context/load_context).
export function stageLabelForTool(toolName: string): string {
  switch (toolName) {
    case "set_context":
      return "Updating memory…";
    case "load_context":
      return "Loading a skill…";
    case "search_context":
      // Not "team knowledge": team memory is gone (23 Sep 2026); this is the
      // conversation's own memory block.
      return "Searching memory…";
    case "search_knowledge":
      return "Searching knowledge…";
    case "propose_config":
      return "Proposing a configuration change…";
    default:
      // MCP tools arrive as `tool_<vendor>_<name>`; the prefix is ours, not
      // the tool's, and read "Calling tool_github_get_me…" (25 Sep 2026).
      return `Calling ${toolName.replace(/^tool_/, "")}…`;
  }
}
