// The shape of GET /api/team/agent/:name/config, shared by every tab of the
// builder's agent pages.
//
// ONE TYPE AND ONE QUERY KEY, because the eleven-card page this replaced had
// one fetch and the seven pages that replaced it must not become seven. They
// all read the same endpoint; sharing the key means navigating between tabs
// re-renders from cache instead of re-fetching, which is what makes tabs feel
// like tabs rather than like seven pages.

export type AgentTaskRow = {
  id: string;
  name: string;
  schedule: string;
  timezone: string;
  prompt: string;
  enabled: number; // SQLite boolean: 0 or 1, matches apps/agent's AgentTaskRow
};

/** One of the team's stored LLM credentials this agent could run on - the
 *  always-present default (id "llm") or a named one. Each is a full
 *  {provider, key, model} bundle, so picking one already picks both which key
 *  and which model. */
export type LlmConfigEntry = {
  id: string;
  name: string;
  provider: string;
  model: string;
  baseURL?: string;
  /** Absent means "provider default" - see apps/agent/src/llm-effort.ts.
   *  Shown in the option label because a team running the same model at two
   *  effort levels has two configs whose names are the only other thing
   *  telling them apart. */
  effort?: string;
};

export type AgentConfigResponse = {
  instructions: string;
  tools: string[];
  tasks: AgentTaskRow[];
  llmConfigs: LlmConfigEntry[];
  llmCredentialId: string;
  chatRetentionDays: number;
  /** Whether this agent's CUSTOMERS may manage schedules on their own
   *  instances. A capability the builder grants - see `end_user_schedules` in
   *  the agent Worker. */
  endUserSchedules: boolean;
  /** Whether this agent's CUSTOMERS may arm an inbound webhook on their own
   *  instance (22 Sep 2026). The sharpest of these grants: its subject is an
   *  unauthenticated URL held by a machine that is not the builder's - see
   *  `end_user_webhooks` in the agent Worker. */
  endUserWebhooks: boolean;
  /** Whether this agent's CUSTOMERS may reach it from their editor over the
   *  inbound MCP endpoint. The builder's other capability grant, off by
   *  default - see `end_user_mcp` on the team registry. */
  endUserMcp: boolean;
  /** Whether this agent's CUSTOMERS may attach an image to a message (18 Sep
   *  2026). The builder's third capability grant, off by default - see
   *  `end_user_uploads` in the agent Worker, and note that the honest reason
   *  it is a grant is not only spend: only the builder knows whether the
   *  model their key points at can see an image at all. */
  endUserUploads: boolean;
  /** Must customers approve each action this agent takes with their
   *  accounts (23 Sep 2026)? On by default. */
  endUserApproval: boolean;
  /** How far into the open web this agent may reach: "off" | "read" |
   *  "drive" (18 Sep 2026). The builder's fourth capability grant, and the
   *  first that widens what the AGENT may do rather than what its customers
   *  may do - see `browser_access` in the agent Worker.
   *
   *  Typed as the union rather than `string` so a new rung cannot be
   *  rendered without the UI being updated to say what it costs. Read
   *  defensively anyway: an older Worker answers without the field. */
  browserAccess: "off" | "read" | "drive";
  /** Hosts this agent may open on the `read` rung. Empty means anywhere. */
  egressHosts: string[];
  /** Has the builder switched code execution on for this agent (18 Sep
   *  2026)? Half a grant on its own - see `sandboxAddon`. */
  sandboxAccess: boolean;
  /** The builder's limits (23 Sep 2026): tokens one message may spend and
   *  runs one customer may make per hour, both on the builder's own key.
   *  Optional because an older agent Worker answers without them. */
  turnTokenBudget?: number;
  customerRunsPerHour?: number;
  /** The in-chat setup (23 Sep 2026): which steps the builder finished or
   *  skipped, and whether setup is still going. Null on an agent that never
   *  had one; absent from an older agent Worker. */
  setupJourney?: SetupJourney | null;
  /** Does this agent's TEAM hold the sandbox add-on? An operator switch,
   *  not a plan tier and not anything a builder can set.
   *
   *  Sent so the Connections tab knows whether to OFFER the code-execution
   *  toggle at all. A switch drawn for a team without the add-on would be
   *  the disabled-control-as-upsell this product refuses to draw, and
   *  would leave a granted agent carrying a tool that always refuses. */
  sandboxAddon: boolean;
  /** Listing metadata. Lives on the team registry rather than this agent's own
   *  DO, but bundled into this same GET so no tab needs a second round-trip. */
  category: string | null;
  description: string | null;
  pricingNote: string | null;
  error?: string;
};

export const SETUP_STEPS = [
  "name",
  "brain",
  "job",
  "tools",
  "customers",
  "listing",
  "test",
  "pricing",
  "payment",
  "live",
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
export type SetupJourney = {
  active: boolean;
  progress: Partial<Record<SetupStep, "done" | "skipped">>;
};

export function agentConfigQueryKey(name: string) {
  return ["agent-config", name] as const;
}

export async function fetchAgentConfig(name: string): Promise<AgentConfigResponse> {
  const res = await fetch(`/api/team/agent/${encodeURIComponent(name)}/config`);
  const data = (await res.json()) as AgentConfigResponse;
  if (data.error) throw new Error(data.error);
  return data;
}

/**
 * PATCH the config, returning the server's error text rather than throwing.
 *
 * Every tab writes through this one function so that "what a save does"
 * (which caches to invalidate, how an error is surfaced) is decided once. The
 * body is deliberately a partial: a tab sends ONLY the fields it owns.
 *
 * That last point is load-bearing and was already a live bug on the page this
 * replaces - it omitted `tools` from its save specifically because the
 * mailbox toggle wrote that field directly, and sending a copy loaded when
 * the form mounted would undo a toggle made since. With seven tabs open on
 * the same config, that stops being a special case and becomes the rule.
 */
export async function patchAgentConfig(
  name: string,
  body: Record<string, unknown>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await fetch(`/api/team/agent/${encodeURIComponent(name)}/config`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok || data.error) {
    return { ok: false, error: data.error ?? "Something went wrong — try again." };
  }
  return { ok: true };
}
