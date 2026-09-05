"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { AppShell, EmptyState, PageBody, PageHeader } from "@/components/app/app-shell";
import { FleetGraph } from "@/components/app/fleet-graph";
import { Button, LinkButton } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Bot, CalendarClock, Zap, type LucideIcon } from "lucide-react";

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

  const activeCount = sorted?.filter((a) => a.status === "active").length ?? 0;
  const taskCount = sorted?.reduce((sum, a) => sum + a.taskCount, 0) ?? 0;
  const runningCount = sorted?.filter((a) => a.currentStage).length ?? 0;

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

      {/* Full width, not the usual max-w-6xl: this page exists to show one
          wide diagram, and the cap was narrower than the diagram. */}
      <PageBody width="full">
        {error && (
          <p role="alert" className="mb-4 rounded-lg border border-err-line bg-err-soft px-3 py-2 font-mono text-xs text-err">
            {error}
          </p>
        )}
        {!sorted && !error && <p className="font-mono text-sm text-muted-foreground">Loading…</p>}
        {sorted?.length === 0 && (
          <EmptyState
            message="No agents yet."
            action={<LinkButton href="/onboarding">Add your keys</LinkButton>}
          />
        )}

        {/* A stat rail gives this page a focal point of its own instead of
            a header sitting directly on top of the graph - three numbers
            that only ever need data this page already fetched, no extra
            round trip. */}
        {sorted && sorted.length > 0 && (
          <>
            {/* Still one bordered strip cut into thirds. What each cell
                gains is a glyph, so the three numbers are told apart by
                shape rather than only by reading their labels. */}
            <div className="mb-8 grid grid-cols-1 divide-y divide-border border-2 border-foreground sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:border">
              <StatTile label="Agents" value={activeCount} icon={Bot} />
              <StatTile label="Scheduled tasks" value={taskCount} icon={CalendarClock} />
              <StatTile label="Running now" value={runningCount} icon={Zap} live={runningCount > 0} />
            </div>

            {/* Creating an agent is /agents' job, not this page's - the
                graph's own "add agent" node just sends you there rather than
                duplicating that form inline. */}
            <FleetGraph agents={sorted} orgName={org.name} onAddAgent={() => router.push("/agents")} />
          </>
        )}
      </PageBody>
    </AppShell>
  );
}

function StatTile({
  label,
  value,
  icon: Icon,
  // The only tile that is ever allowed to be coloured, and only when the
  // number is not zero: "something is running right now" is a live state,
  // which is what the status colours are for.
  live = false,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  live?: boolean;
}) {
  return (
    <div className="flex items-center gap-4 bg-card px-6 py-5">
      <Icon
        className={cn("h-5 w-5 shrink-0", live ? "text-ok" : "text-muted-foreground")}
        aria-hidden
      />
      <div className="min-w-0">
        <p className="mb-1 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
          {label}
        </p>
        <p className={cn("font-sans text-3xl font-bold tabular-nums leading-none", live && "text-ok")}>
          {value}
        </p>
      </div>
    </div>
  );
}
