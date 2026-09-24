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
 * knows, and a builder's own endpoint is not one of them. It still works - it
 * is called directly, it just has no gateway log.
 *
 * AUTHENTICATED GATEWAY. With `AI_GATEWAY_TOKEN` set (a Cloudflare API token
 * with AI Gateway Run, stored as a Worker secret) every call carries
 * `cf-aig-authorization`, so the gateway can have authentication ON and a
 * stranger who learns its URL cannot fill our logs with their traffic.
 */
export interface GatewayConfig {
  accountId: string;
  gatewayId: string;
  token?: string;
}

export type GatewayProvider = "anthropic" | "openai" | "openrouter" | "groq" | "google";

/** The gateway's base URL for a provider, in the shape each AI SDK provider
 *  expects (Anthropic's SDK appends `/messages`, so it needs the `/v1`). */
export function gatewayBaseUrl(provider: GatewayProvider, gateway: GatewayConfig): string {
  const root = `https://gateway.ai.cloudflare.com/v1/${gateway.accountId}/${gateway.gatewayId}`;
  if (provider === "anthropic") return `${root}/anthropic/v1`;
  // The gateway calls Gemini "google-ai-studio"; the SDK appends `/models/...`.
  if (provider === "google") return `${root}/google-ai-studio/v1beta`;
  return `${root}/${provider}`;
}

export function gatewayHeaders(
  tags: {
    teamId: string;
    agentName: string;
    customer: boolean;
  },
  token?: string,
): Record<string, string> {
  return {
    ...(token ? { "cf-aig-authorization": `Bearer ${token}` } : {}),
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
  AI_GATEWAY_TOKEN?: string;
}): GatewayConfig | null {
  return env.AI_GATEWAY_ACCOUNT_ID && env.AI_GATEWAY_ID
    ? {
        accountId: env.AI_GATEWAY_ACCOUNT_ID,
        gatewayId: env.AI_GATEWAY_ID,
        ...(env.AI_GATEWAY_TOKEN ? { token: env.AI_GATEWAY_TOKEN } : {}),
      }
    : null;
}
