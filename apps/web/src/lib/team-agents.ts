// GET /api/team/agents is read by four different client components
// (overview, agents list, an agent's own edit page, and chat's agent
// picker) - each used to define its own near-identical fetch function and
// row type, and only three of the four actually used the same react-query
// key ("team-agents"), so chat never benefited from a page it had just
// navigated away from having already loaded the list. One shared fetcher,
// type and key means all four now share one cached, in-flight request.
export type AgentRow = {
  name: string;
  displayName: string;
  isPrimary: boolean;
  status: "active" | "archived" | "destroying";
  taskCount: number;
  scheduleSummary: string | null;
  currentStage: string | null;
  /** What the builder said this agent is for. Null until a config is saved. */
  purpose: string | null;
  /** Runs in the last `USAGE_WINDOW_DAYS`, and the end users behind them.
   *  Zero for an agent nobody has used yet, which is not the same as absent -
   *  see the agent Worker's own note on the list route. */
  runCount: number;
  endUserCount: number;
  /** Epoch ms this agent is deleted at unless it goes live (TeamDO's
   *  go-live deadline). Null once it went live. */
  goLiveDueAt: number | null;
};

/** The window the counts on `AgentRow` cover. Set by the agent Worker; kept
 *  here as the label the UI prints beside them. */
export const USAGE_WINDOW_DAYS = 7;

export const TEAM_AGENTS_QUERY_KEY = ["team-agents"] as const;

// Stage visibility feature: a short poll rather than a push channel - see
// the fuller reasoning on the call sites that opt into it via
// `refetchInterval`. Not every consumer needs live `currentStage`, so this
// is exported rather than baked into the query itself.
export const AGENT_STAGE_POLL_MS = 5_000;

export async function fetchTeamAgents(): Promise<AgentRow[]> {
  const res = await fetch("/api/team/agents");
  const data = (await res.json()) as { error?: string; agents?: AgentRow[] };
  if (data.error) throw new Error(data.error);
  return data.agents ?? [];
}
