// The per-customer dashboard's shared fetcher, types and query key
// (15 Sep 2026) - the customer-side counterpart to `team-agents.ts`, and it
// exists for the same reason that file does.
//
// Five client components read `/api/me/agents` (the agents list, one agent's
// own page, connections, the developer page and account). Each defining its
// own near-identical fetcher and row type is how three of `team-agents.ts`'s
// four callers ended up on the same react-query key and the fourth did not,
// so a page that had just loaded the list re-fetched it on arrival. One
// fetcher, one type, one key means every dashboard page shares one cached,
// in-flight request.

/** One agent, as this customer sees it. Everything here is builder-authored
 *  and already public on the agent's own page, plus this person's own usage
 *  counts - nothing operational, and nothing about any other customer. */
export type MyAgent = {
  name: string;
  displayName: string;
  purpose: string | null;
  category: string | null;
  description: string | null;
  /** Free text the builder wrote about what they charge. Descriptive only:
   *  Stranded is not in the money flow (BYOP), so this enforces nothing and
   *  the dashboard must not render it as if it were a price. */
  pricingNote: string | null;
  /** The operator has switched this agent off. The reason is deliberately not
   *  carried - see the kill switch's own rule. */
  suspended: boolean;
  /** Whether this operator offers this agent over MCP - their grant, off by
   *  default (16 Sep 2026). Carried so the Developer page can say an operator
   *  does not offer editor access instead of handing out a snippet that
   *  connects to a server with nothing in it. */
  mcpEnabled: boolean;
  /** Does this agent charge (17 Sep 2026)? Carried on the roster read so the
   *  surfaces that draw a balance can decide whether to ask for one at all -
   *  on an agent that does not charge there is nothing to ask about, and the
   *  read would be two subrequests per page load for an answer that is
   *  always "not metered". */
  metered: boolean;
  /** May this person arm their own schedules on this agent (17 Sep 2026)?
   *  The operator's grant, off by default, and carried on the roster for the
   *  same reason `mcpEnabled` is: the surfaces that decide whether to OFFER a
   *  feature need the answer for every agent at once, and asking per agent
   *  would wake one Durable Object per row of this dashboard.
   *
   *  A HINT, NEVER A PERMISSION. The registry copy behind it can lag the
   *  grant on the agent's own profile, which `/api/me/schedules` re-reads at
   *  save time - so this decides whether a tab is drawn and nothing else. */
  schedulesEnabled: boolean;
  /** May this person attach an image to a message on this agent (18 Sep
   *  2026)? The operator's grant, off by default, and off for a reason the
   *  other two do not have: only the builder knows whether the model their
   *  key points at can see an image, and a text-only model handed one
   *  answers with a provider error.
   *
   *  A HINT, NEVER A PERMISSION, like its two siblings. It decides whether
   *  the composer draws a paperclip; `beforeTurn` re-reads the real grant and
   *  strips anything that arrives without it. */
  uploadsEnabled: boolean;
  /** May this person install this agent into their own Slack workspace
   *  (22 Sep 2026)? Two facts in one flag - the operator registered a Slack
   *  app AND switched on the customer install - because the question a
   *  customer is asking only has a yes when both hold.
   *
   *  A HINT, NEVER A PERMISSION, like its three siblings above. It decides
   *  whether the Triggers tab is drawn; the install callback re-reads the
   *  real grant, because a consent screen can be open while it is withdrawn. */
  installEnabled: boolean;
  /** May this person arm an inbound webhook on their own copy of this agent
   *  (22 Sep 2026)?
   *
   *  A HINT, NEVER A PERMISSION, like its siblings above. It decides whether
   *  the Triggers tab is drawn and whether the section inside it appears;
   *  `issueEndUserHookRoute` refuses to mint a URL without the real grant,
   *  and `handleWebhook` re-reads it before every delivery. */
  webhooksEnabled: boolean;
  /** All-time, for this person only. */
  runCount: number;
  errorCount: number;
  /** SQLite datetime string, UTC. */
  lastRunAt: string | null;
  /** Latest entitlement event for this pair: "granted" | "renewed" |
   *  "revoked" | "payment_failed" | "none". The RECORD of what happened to
   *  this customer's billing. What they have LEFT is a different question
   *  with a different answer - see `metered` above and /api/me/allowance,
   *  because only the agent Worker knows what has been spent. */
  entitlement: string;
};

/** One builder, and the agents of theirs this person uses. */
export type MyTeam = {
  slug: string;
  name: string;
  /** When this person first used anything from this builder. */
  since: string;
  agents: MyAgent[];
  /** One builder's Durable Object being unreachable must not blank the whole
   *  dashboard - this is the page somebody opens when something is already
   *  wrong. A failed team arrives with this set and no agents. */
  error: string | null;
};

export const MY_AGENTS_QUERY_KEY = ["my-agents"] as const;

export async function fetchMyAgents(): Promise<MyTeam[]> {
  const res = await fetch("/api/me/agents");
  const data = (await res.json()) as { error?: string; teams?: MyTeam[] };
  if (data.error) throw new Error(data.error);
  return data.teams ?? [];
}

/** The connections view for one agent, as `/api/me/connections` returns it. */
export type MyConnection = {
  id: string;
  label: string;
  logoUrlDark: string | null;
  logoUrlLight: string | null;
  /** "yours" - you sign in; "builder" - the operator supplies the account;
   *  "open" - nothing to connect. Only "yours" is actionable, and the agent
   *  Worker refuses a write on anything else rather than trusting this. */
  kind: "yours" | "builder" | "open";
  connected: boolean;
  state: string | null;
  authUrl: string | null;
  error: string | null;
  /** Connected, but the grant behind it is dead - needs redoing. */
  broken: boolean;
};

export type MyConnections = {
  agentName: string;
  connections: MyConnection[];
  /** How many accounts this person still has to connect before the agent can
   *  do everything it was built to do. */
  pending: number;
};

export function myConnectionsKey(team: string, agent: string) {
  return ["my-connections", team, agent] as const;
}

export async function fetchMyConnections(team: string, agent: string): Promise<MyConnections> {
  const res = await fetch(
    `/api/me/connections?team=${encodeURIComponent(team)}&agent=${encodeURIComponent(agent)}`,
  );
  const data = (await res.json()) as MyConnections & { error?: string };
  if (!res.ok || data.error) throw new Error(data.error ?? "Could not load connections.");
  return data;
}

export type MyRun = {
  /** Opaque, and scoped on the server: the rating write matches on
   *  (run_id, end_user_id), so holding an id that is not yours gets the
   *  same answer as holding one that does not exist. */
  runId: string;
  agentName: string;
  kind: string;
  status: string;
  durationMs: number | null;
  totalTokens: number | null;
  /** 1 good, -1 bad, null unrated - which is what almost every run is. */
  rating: number | null;
  createdAt: string;
};

/**
 * Rate one of your own runs, or clear a rating by passing null.
 *
 * WHY A CUSTOMER AND NOT A BUILDER. This is the only signal in the product
 * that cannot be measured - whether the answer was worth having - and the
 * builder is not in a position to know. A builder rating their own agent is
 * a marketing claim, not an outcome. What reaches them is an aggregate over
 * the whole agent, never a thumb beside a person.
 */
export async function rateMyRun(
  team: string,
  runId: string,
  rating: 1 | -1 | null,
): Promise<void> {
  const res = await fetch("/api/me/runs", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ team, runId, rating }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok || data.error) throw new Error(data.error ?? "Could not save that.");
}

/** One tool call an agent made while working for this person. Carries the
 *  tool's NAME and nothing it was given or got back - see the route. */
export type MyToolCall = {
  id: string;
  agentName: string;
  toolName: string;
  ok: boolean;
  at: string;
};

export async function fetchMyToolCalls(team: string, agent?: string): Promise<MyToolCall[]> {
  const params = new URLSearchParams({ team });
  if (agent) params.set("agent", agent);
  const res = await fetch(`/api/me/tool-calls?${params}`);
  const data = (await res.json()) as { calls?: MyToolCall[]; error?: string };
  if (!res.ok || data.error) throw new Error(data.error ?? "Could not load what your agents did.");
  return data.calls ?? [];
}

export async function fetchMyRuns(team: string, agent?: string): Promise<MyRun[]> {
  const params = new URLSearchParams({ team });
  if (agent) params.set("agent", agent);
  const res = await fetch(`/api/me/runs?${params}`);
  const data = (await res.json()) as { runs?: MyRun[]; error?: string };
  if (!res.ok || data.error) throw new Error(data.error ?? "Could not load your runs.");
  return data.runs ?? [];
}

// `relativeTime` MOVED to `lib/time.ts` (18 Sep 2026) and is re-exported here
// so the dozen callers that import it from this module keep working.
//
// It was the only correct timestamp parser in the app and it was private to
// the customer dashboard: it knew that a SQLite datetime is UTC with no
// marker and spelled that out for `Date`, while the builder's Activity page
// printed the raw string and three trigger cards handed `Date` whatever they
// had. One parser, in one place, is the fix - see time.ts's header for the
// two string shapes and why guessing between them fails silently.
export { relativeTime } from "@/lib/time";
