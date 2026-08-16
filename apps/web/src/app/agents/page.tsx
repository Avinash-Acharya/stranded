"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { TeamNav } from "../team-nav";

type ScheduledTask = { id: string; schedule: string; timezone: string };
type AgentEntry = { id: string; name: string; model: string; scheduledTasks: ScheduledTask[] };

export default function AgentsPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [agents, setAgents] = useState<AgentEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    fetch("/api/team/agents")
      .then((res) => res.json() as Promise<{ error?: string; agents?: AgentEntry[] }>)
      .then((data) => {
        if (data.error) setError(data.error);
        else setAgents(data.agents ?? []);
      });
  }, [session]);

  if (isPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }

  return (
    <main>
      <TeamNav />
      <h1>Agents</h1>
      {error && <p role="alert">{error}</p>}
      {!agents && !error && <p>Loading…</p>}
      {agents?.length === 0 && (
        <p>
          No agents yet — <a href="/onboarding">add your keys</a> to get started.
        </p>
      )}
      <ul>
        {agents?.map((a) => (
          <li key={a.id}>
            <strong>{a.name}</strong> ({a.id}) — {a.model}
            <ul>
              {a.scheduledTasks.map((t) => (
                <li key={t.id}>
                  {t.id}: {t.schedule} ({t.timezone})
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </main>
  );
}
