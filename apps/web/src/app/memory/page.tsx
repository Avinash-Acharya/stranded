"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { ActorLabel, useTeamMembers } from "@/components/app/actor-label";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";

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
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const [entries, setEntries] = useState<KnowledgeRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const members = useTeamMembers(!!org);

  useEffect(() => {
    if (!org) return;
    fetch("/api/team/memory")
      .then((res) => res.json() as Promise<{ error?: string; entries?: KnowledgeRow[] }>)
      .then((data) => {
        if (data.error) setError(data.error);
        else setEntries(data.entries ?? []);
      })
      .catch(() => setError("Something went wrong — try again."));
  }, [org]);

  if (sessionPending || orgPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }
  if (!org) {
    router.push("/org");
    return null;
  }

  return (
    <AppShell>
      <PageHeader eyebrow="Team memory" title="Memory" />
      <p className="mb-6 font-mono text-xs text-gray-500">
        Facts are matched by exact key only — there is no similarity-based dedupe or
        usage-based decay yet.
      </p>

      {error && (
        <p role="alert" className="font-mono text-xs text-red-700">
          {error}
        </p>
      )}
      {!entries && !error && <p className="font-mono text-sm text-gray-500">Loading…</p>}
      {entries?.length === 0 && (
        <Card className="p-8 text-center">
          <p className="mb-4 font-mono text-sm text-gray-500">No memory yet.</p>
          <LinkButton href="/onboarding">Add your keys</LinkButton>
        </Card>
      )}

      {entries && entries.length > 0 && (
        <Card>
          <ul className="divide-y divide-black/10">
            {entries.map((e) => (
              <li key={e.key} className="px-5 py-4">
                <p className="font-mono text-sm">
                  <span className="font-bold">{e.key}</span>: {e.content}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-1 font-mono text-[10px] uppercase tracking-widest text-gray-500">
                  written by <ActorLabel actorId={e.written_by} members={members} /> ·{" "}
                  {e.agent_name} · run {e.run_id} · {e.created_at}
                </p>
                {e.superseded_value && (
                  <p className="mt-1 font-mono text-xs text-gray-400 line-through">
                    {e.superseded_value}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </AppShell>
  );
}
