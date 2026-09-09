// Every agent's connections, in one read.
//
// The shared half of the fix for "an agent's connections don't show up until
// you open that agent". They never could: there is no team-level table of
// connections, because an agent's triggers are rows in its own Durable
// Object and its vendor connections are live MCP client state held inside
// that object. So the only honest answer is to ask every agent, which is
// what `/api/team/connections/overview` does (see the agent Worker's own
// route comment for why an index mirrored onto the Team DO would be worse -
// it would be a cache of live state, and a stale row would claim a
// connection that no longer works).
//
// Query key and fetcher live here rather than in a page so the three
// surfaces that need this - /connections, the fleet graph on /overview, and
// anything added later - share one cache entry instead of three fan-outs.
// Same reasoning lib/llm-configs.ts and lib/team-agents.ts already carry.

export type OverviewWebhook = {
  configured: boolean;
  enabled: boolean;
  lastFiredAt: string | null;
  tripped: boolean;
};

export type OverviewEmail = OverviewWebhook & {
  /** "" when the platform has no EMAIL_DOMAIN configured. */
  address: string;
  available: boolean;
};

export type OverviewSlack = {
  connected: boolean;
  enabled: boolean;
  workspaceName: string | null;
  available: boolean;
  lastFiredAt: string | null;
  tripped: boolean;
};

export type OverviewVendor = {
  id: string;
  label: string;
  /** The connection is live but the OAuth grant behind it is dead. Kept
   *  separate from "connected" on purpose - see the agent Worker's note. */
  broken: boolean;
};

export type AgentConnections = {
  name: string;
  displayName: string;
  isPrimary: boolean;
  webhook: OverviewWebhook;
  email: OverviewEmail;
  slack: OverviewSlack;
  tools: string[];
  vendors: OverviewVendor[];
};

export const CONNECTIONS_OVERVIEW_QUERY_KEY = ["team-connections-overview"] as const;

export async function fetchConnectionsOverview(): Promise<AgentConnections[]> {
  const res = await fetch("/api/team/connections/overview", { cache: "no-store" });
  const data = (await res.json()) as { agents?: AgentConnections[]; error?: string };
  if (data.error) throw new Error(data.error);
  return data.agents ?? [];
}

/** One inbound channel, flattened for display. */
export type TriggerKind = "webhook" | "email" | "slack";

export type AgentTrigger = {
  kind: TriggerKind;
  label: string;
  /** What is actually useful to see at a glance: the address, the workspace,
   *  or nothing at all for a webhook (its URL is a secret-bearing link and
   *  belongs on the agent's own page, not on a team-wide overview). */
  detail: string | null;
  /** Configured but switched off, or tripped by its own fire breaker. Both
   *  mean "this exists and will not fire", which is the state worth showing
   *  loudly - a trigger someone believes is live and is not is the whole
   *  reason this overview exists. */
  live: boolean;
  tripped: boolean;
  lastFiredAt: string | null;
};

/**
 * The inbound channels this agent actually has, in a fixed order.
 *
 * Only channels that have been *set up on this agent* are returned. Chat, a
 * schedule and an MCP `run_agent` call can reach every agent and so say
 * nothing about this one; listing them would turn a list of what someone
 * configured into a list of what the product supports.
 */
export function agentTriggers(agent: AgentConnections): AgentTrigger[] {
  const out: AgentTrigger[] = [];
  if (agent.webhook.configured) {
    out.push({
      kind: "webhook",
      label: "Webhook",
      detail: null,
      live: agent.webhook.enabled && !agent.webhook.tripped,
      tripped: agent.webhook.tripped,
      lastFiredAt: agent.webhook.lastFiredAt,
    });
  }
  if (agent.email.configured) {
    out.push({
      kind: "email",
      label: "Email",
      detail: agent.email.address || null,
      live: agent.email.enabled && !agent.email.tripped,
      tripped: agent.email.tripped,
      lastFiredAt: agent.email.lastFiredAt,
    });
  }
  if (agent.slack.connected) {
    out.push({
      kind: "slack",
      label: "Slack",
      detail: agent.slack.workspaceName,
      live: agent.slack.enabled && !agent.slack.tripped,
      tripped: agent.slack.tripped,
      lastFiredAt: agent.slack.lastFiredAt,
    });
  }
  return out;
}
