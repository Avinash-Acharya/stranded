import { describe, expect, it } from "vitest";
import { gatewayBaseUrl, gatewayHeaders } from "./ai-gateway";

const gw = { accountId: "acc", gatewayId: "stranded" };

describe("ai gateway", () => {
  it("builds each provider's base url in the shape its SDK expects", () => {
    expect(gatewayBaseUrl("anthropic", gw)).toBe("https://gateway.ai.cloudflare.com/v1/acc/stranded/anthropic/v1");
    expect(gatewayBaseUrl("openai", gw)).toBe("https://gateway.ai.cloudflare.com/v1/acc/stranded/openai");
    expect(gatewayBaseUrl("groq", gw)).toBe("https://gateway.ai.cloudflare.com/v1/acc/stranded/groq");
    expect(gatewayBaseUrl("google", gw)).toBe("https://gateway.ai.cloudflare.com/v1/acc/stranded/google-ai-studio/v1beta");
  });
  it("never logs payloads and never names the customer", () => {
    const h = gatewayHeaders({ teamId: "t1", agentName: "triage", customer: true });
    expect(h["cf-aig-collect-log-payload"]).toBe("false");
    expect(JSON.parse(h["cf-aig-metadata"])).toEqual({ team: "t1", agent: "triage", customer: "1" });
    expect(h["cf-aig-authorization"]).toBeUndefined();
  });
  it("authenticates to the gateway only when a token is configured", () => {
    const h = gatewayHeaders({ teamId: "t1", agentName: "triage", customer: false }, "tok");
    expect(h["cf-aig-authorization"]).toBe("Bearer tok");
  });
});
