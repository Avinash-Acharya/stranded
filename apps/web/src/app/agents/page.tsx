"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Button, LinkButton } from "@/components/ui/button";

// Task 6 of the onboarding redesign: the real per-agent registry shape from
// the now-real GET /api/team/agents (apps/agent's server.ts, step 2 of the
// brief) - replaces the old hardcoded single-entry `AgentEntry` shape this
// page used to render.
type AgentRow = {
  name: string;
  displayName: string;
  isPrimary: boolean;
  status: "active" | "archived" | "destroying";
  taskCount: number;
  scheduleSummary: string | null;
};

export default function AgentsPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const [agents, setAgents] = useState<AgentRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Task 6 step 6: tracks which "Retry cleanup" button is mid-flight, so a
  // double-click can't fire the retry-destroy RPC twice for the same row.
  const [retrying, setRetrying] = useState<string | null>(null);

  function load() {
    fetch("/api/team/agents")
      .then((res) => res.json() as Promise<{ error?: string; agents?: AgentRow[] }>)
      .then((data) => {
        if (data.error) setError(data.error);
        else setAgents(data.agents ?? []);
      })
      .catch(() => setError("Something went wrong — try again."));
  }

  function retryCleanup(name: string) {
    setRetrying(name);
    fetch(`/api/team/agent/${encodeURIComponent(name)}/retry-destroy`, { method: "POST" })
      .then((res) => res.json() as Promise<{ error?: string }>)
      .then((data) => {
        if (data.error) setError(data.error);
        load();
      })
      .catch(() => setError("Something went wrong — try again."))
      .finally(() => setRetrying(null));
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

  // Task 6 step 3: primary pinned first, everything else in whatever order
  // the registry already returns (created_at ASC, per team-agents.ts).
  const sorted = agents
    ? [...agents].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
    : null;

  return (
    <AppShell>
      <PageHeader
        eyebrow="Fleet"
        title="Agents"
        action={
          <Button variant="outline" size="sm" onClick={load}>
            Refresh
          </Button>
        }
      />

      {error && (
        <p role="alert" className="mb-4 font-mono text-xs text-red-700">
          {error}
        </p>
      )}
      {!sorted && !error && <p className="font-mono text-sm text-gray-500">Loading…</p>}
      {sorted?.length === 0 && (
        <Card className="p-8 text-center">
          <p className="mb-4 font-mono text-sm text-gray-500">No agents yet.</p>
          <LinkButton href="/onboarding">Add your keys</LinkButton>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {sorted?.map((a) => {
          // Task 6 step 6: a row mid-teardown gets a "Retry cleanup" action
          // instead of its normal card body - it isn't safe to link into
          // /agents/:name for a row this state (its DO may not exist).
          if (a.status === "destroying") {
            return (
              <Card key={a.name} className="border-amber-600 p-5">
                <p className="font-sans text-lg font-bold">{a.displayName}</p>
                <p className="mb-3 font-mono text-[11px] uppercase tracking-widest text-gray-500">
                  {a.name}
                </p>
                <Badge tone="wait" className="mb-4">
                  Cleanup stuck
                </Badge>
                <p className="mb-4 font-mono text-xs leading-relaxed text-gray-600">
                  This agent didn&apos;t finish being archived. Its record is safe, but the
                  teardown needs to be retried.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={retrying === a.name}
                  onClick={() => retryCleanup(a.name)}
                >
                  {retrying === a.name ? "Retrying…" : "Retry cleanup"}
                </Button>
              </Card>
            );
          }

          return (
            <Card key={a.name} hover className="p-5">
              <button
                onClick={() => router.push(`/agents/${encodeURIComponent(a.name)}`)}
                className="w-full text-left"
              >
                <div className="mb-1 flex items-center gap-2">
                  <p className="font-sans text-lg font-bold">{a.displayName}</p>
                  {a.isPrimary && <Badge tone="neutral">Primary</Badge>}
                </div>
                <p className="mb-3 font-mono text-[11px] uppercase tracking-widest text-gray-500">
                  {a.name}
                </p>
                <p className="font-mono text-xs text-gray-600">
                  {a.taskCount} {a.taskCount === 1 ? "task" : "tasks"}
                  {a.scheduleSummary ? ` · ${a.scheduleSummary}` : ""}
                </p>
              </button>
            </Card>
          );
        })}
      </div>
    </AppShell>
  );
}
