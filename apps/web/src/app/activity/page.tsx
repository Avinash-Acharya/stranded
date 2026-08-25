"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { ActorLabel, useTeamMembers } from "@/components/app/actor-label";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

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

function statusTone(status: string): "ok" | "wait" | "err" | "neutral" {
  const s = status.toLowerCase();
  if (s.includes("error") || s.includes("fail") || s.includes("reject")) return "err";
  if (s.includes("pending") || s.includes("wait")) return "wait";
  if (s.includes("done") || s.includes("success") || s.includes("ok") || s.includes("approve"))
    return "ok";
  return "neutral";
}

export default function ActivityPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const [entries, setEntries] = useState<ActivityRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const members = useTeamMembers(!!org);

  function load() {
    fetch("/api/team/activity")
      .then((res) => res.json() as Promise<{ error?: string; entries?: ActivityRow[] }>)
      .then((data) => {
        if (data.error) setError(data.error);
        else setEntries(data.entries ?? []);
      })
      .catch(() => setError("Something went wrong — try again."));
  }

  useEffect(() => {
    if (org) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      <PageHeader
        eyebrow="Log"
        title="Activity"
        action={
          <Button variant="outline" size="sm" onClick={load}>
            Refresh
          </Button>
        }
      />

      {error && (
        <p role="alert" className="font-mono text-xs text-red-700">
          {error}
        </p>
      )}
      {!entries && !error && <p className="font-mono text-sm text-gray-500">Loading…</p>}
      {entries?.length === 0 && (
        <Card className="p-8 text-center">
          <p className="mb-4 font-mono text-sm text-gray-500">No agent runs yet.</p>
          <LinkButton href="/onboarding">Add your keys</LinkButton>
        </Card>
      )}

      <div className="space-y-3">
        {entries?.map((e) => (
          <Card key={e.id} className="border-l-4 border-l-black p-4">
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <Badge tone={statusTone(e.status)}>{e.status}</Badge>
              <span className="flex flex-wrap items-center gap-1 font-mono text-[11px] uppercase tracking-widest text-gray-500">
                [{e.kind}
                {e.task_name ? `:${e.task_name}` : ""}] {e.agent_name} triggered by{" "}
                <ActorLabel actorId={e.triggered_by} members={members} /> at {e.created_at}
              </span>
            </div>
            <p className="font-mono text-xs text-gray-700">
              <span className="font-bold uppercase tracking-widest text-gray-500">user </span>
              {e.user_text}
            </p>
            <p className="mt-1 font-mono text-xs text-gray-700">
              <span className="font-bold uppercase tracking-widest text-gray-500">
                assistant{" "}
              </span>
              {e.assistant_text}
            </p>
          </Card>
        ))}
      </div>
    </AppShell>
  );
}
