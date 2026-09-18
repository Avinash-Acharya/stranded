"use client";

import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";

// Build order item 4's per-agent analytics panel - the thing worth
// borrowing from Pickaxe (pivot doc §4: "a simple per-agent analytics panel
// - cost, users, runs, last 7 days"). Reads apps/agent's usage read
// endpoint, the same data source a builder's own script would read once a
// server-to-server auth scheme exists for it (not built this pass - see
// that route's own comment in server.ts).
//
// "Tokens", not "cost": BYOK means five providers plus arbitrary custom
// endpoints, each with their own (and frequently changing) per-token
// pricing. Token counts are the honest, durable number; a dollar figure
// needs a maintained price table this pass deliberately doesn't invent
// (run-outcomes.ts's header has the full reasoning).

type UsageSummary = {
  runCount: number;
  completedCount: number;
  errorCount: number;
  abortedCount: number;
  distinctEndUsers: number;
  totalTokens: number;
  avgDurationMs: number | null;
  /** How many of these runs anybody rated at all (18 Sep 2026). The
   *  denominator, and it is shown rather than hidden behind the ratio for
   *  the reason written on the Stat below. */
  ratedCount: number;
  positiveCount: number;
  error?: string;
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className="font-mono text-2xl font-bold text-foreground">{value}</p>
    </div>
  );
}

function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;
}

export function AgentAnalytics({ agentName }: { agentName: string }) {
  const { data, isPending, error } = useQuery({
    queryKey: ["agent-usage", agentName],
    queryFn: async () => {
      const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/usage?days=7`);
      const body = (await res.json()) as UsageSummary;
      if (!res.ok || body.error) throw new Error(body.error ?? "Could not load usage.");
      return body;
    },
  });

  if (isPending) {
    return (
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i}>
            <Skeleton className="mb-2 h-2 w-16" />
            <Skeleton className="h-7 w-12" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <p role="alert" className="text-[13px] leading-relaxed text-err">
        {error instanceof Error ? error.message : "Could not load usage."}
      </p>
    );
  }

  return (
    <div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <Stat label="Runs" value={String(data.runCount)} />
        <Stat label="Errors" value={String(data.errorCount)} />
        <Stat label="End users" value={String(data.distinctEndUsers)} />
        <Stat label="Tokens" value={data.totalTokens.toLocaleString()} />
        {/* RATED, NOT "RATING", AND THE COUNT IS PART OF THE VALUE.
            "100% useful" over two runs is not a fact about an agent, and a
            tile showing a bare percentage is a tile that claims it is. So
            the denominator is in the number itself and the panel says
            nothing at all until somebody has actually rated something -
            an empty ratio would read as a bad score rather than as no
            score. Everything else here is measured; this is the only
            figure that is somebody's opinion. */}
        <Stat
          label="Rated useful"
          value={
            (data.ratedCount ?? 0) === 0
              ? "—"
              : `${data.positiveCount}/${data.ratedCount}`
          }
        />
      </div>
      <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
        Last 7 days. Avg turn time {formatDuration(data.avgDurationMs)}. Token counts, not a
        dollar cost — this agent runs on your own key, and pricing varies by provider and model.
      </p>
      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
        {(data.ratedCount ?? 0) === 0
          ? "Nobody has rated a run yet. Customers can mark a run useful or not from their own history — it is the only measure here of whether the answers were any good, rather than whether they arrived."
          : "Ratings come from the customers who ran them, and arrive as totals only — never which run, never whose, never what was asked."}
      </p>
    </div>
  );
}
