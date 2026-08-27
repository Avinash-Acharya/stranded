"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { FleetGraph } from "@/components/app/fleet-graph";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Button, LinkButton } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

// Task 6 of the onboarding redesign: the real per-agent registry shape from
// the now-real GET /api/team/agents (apps/agent's server.ts, step 2 of the
// brief) - replaces the old hardcoded single-entry `AgentEntry` shape this
// page used to render. `currentStage` (stage visibility feature) is the
// live "what is this agent doing right now" label pushed onto the registry
// by the agent's own DO - null means idle/unknown.
type AgentRow = {
  name: string;
  displayName: string;
  isPrimary: boolean;
  status: "active" | "archived" | "destroying";
  taskCount: number;
  scheduleSummary: string | null;
  currentStage: string | null;
};

// Stage visibility feature: this page holds no WebSocket (that's only
// chat-client.tsx), so "live" here means a short-interval react-query poll
// instead of a push - matches the scope agreed for the agent pages ("at
// least for now").
const STAGE_POLL_MS = 5_000;

async function fetchAgents(): Promise<AgentRow[]> {
  const res = await fetch("/api/team/agents");
  const data = (await res.json()) as { error?: string; agents?: AgentRow[] };
  if (data.error) throw new Error(data.error);
  return data.agents ?? [];
}

export default function AgentsPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const queryClient = useQueryClient();
  const {
    data: agents,
    error: queryError,
    refetch,
  } = useQuery({
    queryKey: ["team-agents"],
    queryFn: fetchAgents,
    enabled: !!org,
    refetchInterval: STAGE_POLL_MS,
  });
  const error = queryError instanceof Error ? queryError.message : null;
  // Task 6 step 6: tracks which "Retry cleanup" button is mid-flight, so a
  // double-click can't fire the retry-destroy RPC twice for the same row.
  const [retrying, setRetrying] = useState<string | null>(null);

  // Task 9 of the onboarding redesign: the "+ New agent" card's own state -
  // separate from the load/error state above so a failed creation doesn't
  // clobber the card list's own error banner.
  // Fleet overview graph (n8n/Cloudflare-Workers-overview-influenced node
  // diagram, KB §14d styling) is the new default view; the pre-existing
  // card grid stays reachable as "List" for anyone who prefers it or is on
  // a viewport too narrow for the graph to be useful.
  const [view, setView] = useState<"graph" | "list">("graph");

  const [showNewAgent, setShowNewAgent] = useState(false);
  const [newAgentName, setNewAgentName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  // Distinct from the query's own `error` above (that one reflects the last
  // GET /api/team/agents itself) - this is for the retry-destroy action's
  // own outcome, so a failed retry doesn't get silently overwritten the next
  // time the poll above refetches successfully.
  const [actionError, setActionError] = useState<string | null>(null);

  function retryCleanup(name: string) {
    setRetrying(name);
    fetch(`/api/team/agent/${encodeURIComponent(name)}/retry-destroy`, { method: "POST" })
      .then((res) => res.json() as Promise<{ error?: string }>)
      .then((data) => {
        if (data.error) setActionError(data.error);
        return queryClient.invalidateQueries({ queryKey: ["team-agents"] });
      })
      .catch(() => setActionError("Something went wrong — try again."))
      .finally(() => setRetrying(null));
  }

  // Task 9 brief item 1: "+ New agent" card -> POST /api/team/agent (Task 3)
  // -> straight into /agents/:name for the freshly-registered, empty agent.
  // A rejection at the team's plan agent-cap surfaces the exact blocked
  // message Task 3's route already returns, rather than a generic failure -
  // no separate pre-check is needed since that message is already the right
  // one to show.
  async function createAgent(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    const res = await fetch("/api/team/agent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ displayName: newAgentName }),
    });
    const data = (await res.json()) as { name?: string; error?: string };
    setCreating(false);
    if (!res.ok || data.error || !data.name) {
      setCreateError(data.error ?? "Something went wrong — try again.");
      return;
    }
    router.push(`/agents/${encodeURIComponent(data.name)}`);
  }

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
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex border-2 border-black font-mono text-[11px] uppercase tracking-widest">
              <button
                onClick={() => setView("graph")}
                className={
                  view === "graph"
                    ? "bg-black px-3 py-1.5 text-white"
                    : "px-3 py-1.5 text-black hover:bg-black/5"
                }
              >
                Graph
              </button>
              <button
                onClick={() => setView("list")}
                className={
                  view === "list"
                    ? "border-l-2 border-black bg-black px-3 py-1.5 text-white"
                    : "border-l-2 border-black px-3 py-1.5 text-black hover:bg-black/5"
                }
              >
                List
              </button>
            </div>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Refresh
            </Button>
            <Button size="sm" onClick={() => setShowNewAgent((v) => !v)}>
              {showNewAgent ? "Cancel" : "+ New agent"}
            </Button>
          </div>
        }
      />

      {showNewAgent && (
        <Card className="mb-6 max-w-md p-5">
          <form onSubmit={createAgent} className="space-y-4">
            <Field label="Name">
              <Input
                value={newAgentName}
                onChange={(e) => setNewAgentName(e.target.value)}
                placeholder="e.g. Invoice Watcher"
                required
              />
            </Field>
            {createError && (
              <p role="alert" className="font-mono text-xs text-red-700">
                {createError}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="sm" disabled={creating}>
                {creating ? "Creating…" : "Create"}
              </Button>
            </div>
          </form>
          <p className="mt-4 font-mono text-[11px] leading-relaxed text-gray-500">
            Prefer to talk it through instead? Start a new conversation in{" "}
            <button
              type="button"
              onClick={() => router.push("/chat")}
              className="text-black underline-offset-4 hover:underline"
            >
              Chat
            </button>{" "}
            and describe the job — it can propose its own name and config and create a brand
            new agent for you.
          </p>
        </Card>
      )}

      {(error || actionError) && (
        <p role="alert" className="mb-4 font-mono text-xs text-red-700">
          {actionError ?? error}
        </p>
      )}
      {!sorted && !error && <p className="font-mono text-sm text-gray-500">Loading…</p>}
      {sorted?.length === 0 && (
        <Card className="p-8 text-center">
          <p className="mb-4 font-mono text-sm text-gray-500">No agents yet.</p>
          <LinkButton href="/onboarding">Add your keys</LinkButton>
        </Card>
      )}

      {sorted && sorted.length > 0 && view === "graph" && (
        <FleetGraph agents={sorted} orgName={org.name} onAddAgent={() => setShowNewAgent(true)} />
      )}

      {sorted && sorted.length > 0 && view === "list" && (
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
              {/* Chat entry point moved to /chat itself (its own agent-picker
                  cards, same shape as this one) - this card's only action is
                  now editing the agent's config, not also starting a chat. */}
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
                {a.currentStage && (
                  <Badge tone="wait" className="mt-3">
                    {a.currentStage}
                  </Badge>
                )}
              </button>
            </Card>
          );
        })}
      </div>
      )}
    </AppShell>
  );
}
