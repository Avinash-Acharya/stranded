/**
 * EVERY MODEL CALL GOES THROUGH CLOUDFLARE AI GATEWAY (23 Sep 2026), when this
 * deployment names one.
 *
 * The gateway is a proxy in front of the BUILDER'S OWN KEY: the key still
 * travels in the provider's own header, and nothing is billed to us. What it
 * adds is one place to see every call - latency, errors, tokens and cost per
 * team and per agent - plus retries and a spend view. That is the debugger
 * and per-agent analytics this product did not have.
 *
 * PAYLOADS ARE NOT LOGGED. `cf-aig-collect-log-payload: false` keeps the
 * metrics and drops the prompt and the reply. A customer's conversation with
 * somebody else's agent must not sit in our gateway logs; /privacy promises
 * as much.
 *
 * METADATA NAMES THE TEAM AND THE AGENT, NEVER THE CUSTOMER. `customer` is
 * "1" or "0", so the gateway can split builder testing from real traffic
 * without ever holding an end-user id.
 *
 * A "custom" base URL is never routed: the gateway only proxies providers it
 * knows, and a builder's own endpoint is not one of them.
 */
export interface GatewayConfig {
  accountId: string;
  gatewayId: string;
}

export type GatewayProvider = "anthropic" | "openai" | "openrouter" | "groq";

/** The gateway's base URL for a provider, in the shape each AI SDK provider
 *  expects (Anthropic's SDK appends `/messages`, so it needs the `/v1`). */
export function gatewayBaseUrl(provider: GatewayProvider, gateway: GatewayConfig): string {
  const root = `https://gateway.ai.cloudflare.com/v1/${gateway.accountId}/${gateway.gatewayId}`;
  return provider === "anthropic" ? `${root}/anthropic/v1` : `${root}/${provider}`;
}

export function gatewayHeaders(tags: {
  teamId: string;
  agentName: string;
  customer: boolean;
}): Record<string, string> {
  return {
    "cf-aig-collect-log-payload": "false",
    "cf-aig-metadata": JSON.stringify({
      team: tags.teamId,
      agent: tags.agentName,
      customer: tags.customer ? "1" : "0",
    }),
  };
}

export function gatewayFromEnv(env: {
  AI_GATEWAY_ACCOUNT_ID?: string;
  AI_GATEWAY_ID?: string;
}): GatewayConfig | null {
  return env.AI_GATEWAY_ACCOUNT_ID && env.AI_GATEWAY_ID
    ? { accountId: env.AI_GATEWAY_ACCOUNT_ID, gatewayId: env.AI_GATEWAY_ID }
    : null;
}
