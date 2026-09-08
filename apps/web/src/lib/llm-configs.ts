// GET /api/team/llm-configs used to be fetched only by the Connections page,
// with its own local type/fetcher - the same near-duplication team-agents.ts
// was written to close for GET /api/team/agents. Now also read by the
// "no keys yet" empty-state check (memory/overview/agents/activity pages -
// each used to point unconditionally at /onboarding even when the team
// already had a key, just no agents/memory/runs yet) and the "+ New agent"
// card's own key-or-existing-key step.
export type LlmConfigEntry = {
  id: string;
  name: string;
  provider: string;
  model: string;
  baseURL?: string;
  /** Absent means "provider default" - see apps/agent/src/llm-effort.ts. */
  effort?: string;
};

export const LLM_CONFIGS_QUERY_KEY = ["team-llm-configs"] as const;

export async function fetchLlmConfigsList(): Promise<LlmConfigEntry[]> {
  const res = await fetch("/api/team/llm-configs");
  const data = (await res.json()) as { configs?: LlmConfigEntry[]; error?: string };
  if (data.error) throw new Error(data.error);
  return data.configs ?? [];
}
