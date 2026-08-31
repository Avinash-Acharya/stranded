import { describe, expect, it } from "vitest";
import { MCP_SERVER_NAME, envelopeEvent } from "./mcp-analytics";

describe("envelopeEvent", () => {
  it("maps initialize to $mcp_initialize with the client identity", () => {
    expect(
      envelopeEvent({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          clientInfo: { name: "claude-code", version: "2.1.0" },
        },
      }),
    ).toEqual({
      event: "$mcp_initialize",
      properties: {
        $mcp_server_name: MCP_SERVER_NAME,
        $mcp_server_version: "1.0.0",
        $mcp_client_name: "claude-code",
        $mcp_client_version: "2.1.0",
        $mcp_protocol_version: "2025-06-18",
      },
    });
  });

  it("leaves a missing clientInfo undefined rather than inventing 'unknown'", () => {
    const result = envelopeEvent({ method: "initialize", params: {} });
    expect(result?.properties.$mcp_client_name).toBeUndefined();
    expect(result?.properties.$mcp_client_version).toBeUndefined();
  });

  it("ignores a non-string clientInfo name", () => {
    const result = envelopeEvent({
      method: "initialize",
      params: { clientInfo: { name: { evil: true }, version: 3 } },
    });
    expect(result?.properties.$mcp_client_name).toBeUndefined();
    expect(result?.properties.$mcp_client_version).toBeUndefined();
  });

  it("maps the three list methods", () => {
    expect(envelopeEvent({ method: "tools/list" })?.event).toBe("$mcp_tools_list");
    expect(envelopeEvent({ method: "resources/list" })?.event).toBe("$mcp_resources_list");
    expect(envelopeEvent({ method: "prompts/list" })?.event).toBe("$mcp_prompts_list");
  });

  it("returns null for tools/call, which the per-handler wrapper already reports", () => {
    // Double-counting here would report every call as instantaneous and
    // successful, because the envelope is read before the handler runs.
    expect(envelopeEvent({ method: "tools/call", params: { name: "recall" } })).toBeNull();
  });

  it("returns null for anything that is not a JSON-RPC request object", () => {
    expect(envelopeEvent(null)).toBeNull();
    expect(envelopeEvent("initialize")).toBeNull();
    expect(envelopeEvent([{ method: "initialize" }])).toBeNull();
    expect(envelopeEvent({})).toBeNull();
    expect(envelopeEvent({ method: 42 })).toBeNull();
    expect(envelopeEvent({ method: "notifications/initialized" })).toBeNull();
  });
});
