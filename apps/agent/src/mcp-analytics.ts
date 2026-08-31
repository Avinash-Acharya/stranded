// Protocol-level analytics for the *inbound* MCP server (the one this
// product exposes to a team's own Claude Code / Cursor / Codex), as distinct
// from the per-tool events mcp-server.ts emits around each handler.
//
// Pure and synchronous so it can be tested without a Workers runtime - the
// same reason agent-stage.ts and chat-retention.ts live outside server.ts.
//
// WHY PARSE THE JSON-RPC ENVELOPE AT ALL. `initialize` and `tools/list` are
// handled inside the SDK's own dispatcher; there is no hook to attach to and
// no object to wrap (this route builds a stateless handler per request, not
// the deprecated McpAgent). But they are the two most valuable events for a
// product distributed *as* an MCP endpoint:
//
//   - `initialize` is the only place the client's identity appears. It
//     answers "which harness are people actually connecting from", which
//     nothing else in this codebase can answer - the capability token says
//     who the human is, never what they connected with.
//   - `tools/list` is the discovery signal: advertised-versus-called is how
//     you find a tool nobody can find, which for a product whose entire
//     distribution is one MCP endpoint is the difference between "unused"
//     and "undiscoverable".
//
// So the envelope is read from a *clone* of the request, and the real body is
// left untouched for the handler.

/** Advertised in the handshake and stamped on every `$mcp_*` event, so a
 *  future second server in the same PostHog project stays separable
 *  (PostHog's own `$mcp_server_name` breakdown depends on it). */
export const MCP_SERVER_NAME = "stranded";
export const MCP_SERVER_VERSION = "1.0.0";

export type McpEnvelopeEvent = {
  /** PostHog's canonical event name for this JSON-RPC method. */
  event: string;
  properties: Record<string, unknown>;
};

/**
 * Map a JSON-RPC request envelope to the PostHog event it should produce, or
 * `null` for a method with no protocol-level event of its own.
 *
 * `tools/call` returns null on purpose: mcp-server.ts already emits
 * `$mcp_tool_call` around the handler, where the duration and the outcome are
 * actually known. Emitting here too would double every call and report every
 * one of them as instantaneous and successful.
 *
 * Takes already-parsed JSON rather than a string so the caller owns the
 * failure mode of a malformed body (there, it means "not our problem, pass it
 * through"); this stays total and never throws.
 */
export function envelopeEvent(parsed: unknown): McpEnvelopeEvent | null {
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const body = parsed as { method?: unknown; params?: unknown };
  if (typeof body.method !== "string") return null;

  const base = {
    $mcp_server_name: MCP_SERVER_NAME,
    $mcp_server_version: MCP_SERVER_VERSION,
  };

  if (body.method === "initialize") {
    const params = (body.params ?? {}) as {
      protocolVersion?: unknown;
      clientInfo?: { name?: unknown; version?: unknown };
    };
    return {
      event: "$mcp_initialize",
      properties: {
        ...base,
        // Left undefined rather than defaulted to "unknown" when a client
        // omits them: sanitizeProperties drops undefined, and an absent
        // property is honest where a fabricated "unknown" would show up in a
        // breakdown as if it were a real client.
        $mcp_client_name:
          typeof params.clientInfo?.name === "string" ? params.clientInfo.name : undefined,
        $mcp_client_version:
          typeof params.clientInfo?.version === "string" ? params.clientInfo.version : undefined,
        $mcp_protocol_version:
          typeof params.protocolVersion === "string" ? params.protocolVersion : undefined,
      },
    };
  }

  if (body.method === "tools/list") {
    return { event: "$mcp_tools_list", properties: { ...base } };
  }
  if (body.method === "resources/list") {
    return { event: "$mcp_resources_list", properties: { ...base } };
  }
  if (body.method === "prompts/list") {
    return { event: "$mcp_prompts_list", properties: { ...base } };
  }

  return null;
}
