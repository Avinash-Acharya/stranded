"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";

type ScheduledTask = { id: string; schedule: string; timezone: string };
type AgentEntry = { id: string; name: string; model: string; scheduledTasks: ScheduledTask[] };

export default function AgentsPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const [agents, setAgents] = useState<AgentEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!org) return;
    fetch("/api/team/agents")
      .then((res) => res.json() as Promise<{ error?: string; agents?: AgentEntry[] }>)
      .then((data) => {
        if (data.error) setError(data.error);
        else setAgents(data.agents ?? []);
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
      <PageHeader eyebrow="Fleet" title="Agents" />

      {error && (
        <p role="alert" className="font-mono text-xs text-red-700">
          {error}
        </p>
      )}
      {!agents && !error && <p className="font-mono text-sm text-gray-500">Loading…</p>}
      {agents?.length === 0 && (
        <Card className="p-8 text-center">
          <p className="mb-4 font-mono text-sm text-gray-500">No agents yet.</p>
          <LinkButton href="/onboarding">Add your keys</LinkButton>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {agents?.map((a) => (
          <Card key={a.id} hover className="p-5">
            <p className="font-sans text-lg font-bold">{a.name}</p>
            <p className="mb-3 font-mono text-[11px] uppercase tracking-widest text-gray-500">
              {a.id} · {a.model}
            </p>
            {a.scheduledTasks.length > 0 && (
              <ul className="space-y-1 border-t border-black/10 pt-3">
                {a.scheduledTasks.map((t) => (
                  <li key={t.id} className="font-mono text-xs text-gray-600">
                    {t.id}: {t.schedule} ({t.timezone})
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ))}
      </div>
    </AppShell>
  );
}
