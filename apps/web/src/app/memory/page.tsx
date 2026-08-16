"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { TeamNav } from "../team-nav";

type KnowledgeRow = {
  key: string;
  content: string;
  superseded_value: string | null;
  written_by: string;
  agent_name: string;
  run_id: string;
  created_at: string;
};

export default function MemoryPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [entries, setEntries] = useState<KnowledgeRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    fetch("/api/team/memory")
      .then((res) => res.json() as Promise<{ error?: string; entries?: KnowledgeRow[] }>)
      .then((data) => {
        if (data.error) setError(data.error);
        else setEntries(data.entries ?? []);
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
      <h1>Memory</h1>
      <p>
        Facts are matched by exact key only — there is no similarity-based dedupe or
        usage-based decay yet.
      </p>
      {error && <p role="alert">{error}</p>}
      {!entries && !error && <p>Loading…</p>}
      {entries?.length === 0 && (
        <p>
          No memory yet — <a href="/onboarding">add your keys</a> to get started.
        </p>
      )}
      <ul>
        {entries?.map((e) => (
          <li key={e.key}>
            <strong>{e.key}</strong>: {e.content}
            <br />
            written by {e.written_by} · {e.agent_name} · run {e.run_id} · {e.created_at}
            {e.superseded_value && (
              <>
                <br />
                superseded: {e.superseded_value}
              </>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
