"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { FleetGraph } from "@/components/app/fleet-graph";
import { Card } from "@/components/ui/card";
import { Button, LinkButton } from "@/components/ui/button";

// Split out of /agents (Aug 2026): the graph used to live behind a toggle on
// the agents list page - this is that same fleet graph promoted to its own
// sidebar destination, so it reads as "what's my fleet doing" rather than
// competing with /agents' actual job (manage the list: create, edit,
// cleanup). Data fetching is a deliberate near-duplicate of agents/page.tsx's
// (same query key, so both pages share react-query's cache) rather than a
// shared hook - the two pages' state needs have already diverged (this one
// has no create-agent form, no retry-cleanup, no list view) and forcing them
// through one hook would just reintroduce the coupling this split was for.
type AgentRow = {
  name: string;
  displayName: string;
  isPrimary: boolean;
  status: "active" | "archived" | "destroying";
  taskCount: number;
  scheduleSummary: string | null;
  currentStage: string | null;
};

const STAGE_POLL_MS = 5_000;

async function fetchAgents(): Promise<AgentRow[]> {
  const res = await fetch("/api/team/agents");
  const data = (await res.json()) as { error?: string; agents?: AgentRow[] };
  if (data.error) throw new Error(data.error);
  return data.agents ?? [];
}

export default function OverviewPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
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

  if (sessionPending || orgPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }
  if (!org) {
    router.push("/org");
    return null;
  }

  // Task 6 step 3's ordering, unchanged: primary pinned first.
  const sorted = agents
    ? [...agents].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
    : null;

  return (
    <AppShell>
      <PageHeader
        eyebrow="Fleet"
        title="Overview"
        action={
          <Button variant="outline" size="sm" onClick={() => refetch()}>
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

      {/* Creating an agent is /agents' job, not this page's - the graph's own
          "add agent" node just sends you there rather than duplicating that
          form inline. */}
      {sorted && sorted.length > 0 && (
        <FleetGraph agents={sorted} orgName={org.name} onAddAgent={() => router.push("/agents")} />
      )}
    </AppShell>
  );
}
