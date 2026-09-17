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
  agentName: string;
  kind: string;
  status: string;
  durationMs: number | null;
  totalTokens: number | null;
  createdAt: string;
};

export async function fetchMyRuns(team: string, agent?: string): Promise<MyRun[]> {
  const params = new URLSearchParams({ team });
  if (agent) params.set("agent", agent);
  const res = await fetch(`/api/me/runs?${params}`);
  const data = (await res.json()) as { runs?: MyRun[]; error?: string };
  if (!res.ok || data.error) throw new Error(data.error ?? "Could not load your runs.");
  return data.runs ?? [];
}

/** "2 days ago" from a SQLite `YYYY-MM-DD HH:MM:SS` string, which is UTC but
 *  carries no timezone marker - so it is spelled out for `Date`, which would
 *  otherwise read it as local time and be wrong by the viewer's offset. */
export function relativeTime(sqliteUtc: string | null): string {
  if (!sqliteUtc) return "never";
  const at = new Date(sqliteUtc.replace(" ", "T") + "Z").getTime();
  if (Number.isNaN(at)) return "unknown";
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(at).toLocaleDateString();
}
