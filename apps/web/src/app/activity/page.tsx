"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { TeamNav } from "../team-nav";

type ActivityRow = {
  id: string;
  kind: string;
  task_name: string | null;
  agent_name: string;
  run_id: string;
  triggered_by: string;
  user_text: string;
  assistant_text: string;
  status: string;
  created_at: string;
};

export default function ActivityPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [entries, setEntries] = useState<ActivityRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  function load() {
    fetch("/api/team/activity")
      .then((res) => res.json() as Promise<{ error?: string; entries?: ActivityRow[] }>)
      .then((data) => {
        if (data.error) setError(data.error);
        else setEntries(data.entries ?? []);
      });
  }

  useEffect(() => {
    if (session) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  if (isPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }

  return (
    <main>
      <TeamNav />
      <h1>Activity</h1>
      <button onClick={load}>Refresh</button>
      {error && <p role="alert">{error}</p>}
      {!entries && !error && <p>Loading…</p>}
      {entries?.length === 0 && (
        <p>
          No agent runs yet — <a href="/onboarding">add your keys</a> to get started.
        </p>
      )}
      <ul>
        {entries?.map((e) => (
          <li key={e.id}>
            [{e.kind}
            {e.task_name ? `:${e.task_name}` : ""}] {e.status} — {e.agent_name} triggered by{" "}
            {e.triggered_by} at {e.created_at}
            <br />
            user: {e.user_text}
            <br />
            assistant: {e.assistant_text}
          </li>
        ))}
      </ul>
    </main>
  );
}
