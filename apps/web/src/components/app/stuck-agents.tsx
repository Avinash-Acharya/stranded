"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AGENT_STAGE_POLL_MS, TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";

// Agents whose teardown did not finish, and the button that retries it.
//
// LIFTED OUT OF `/agents` WHEN THAT PAGE WAS RETIRED (15 Sep 2026). It would
// have been easy to let this go with the page - it renders nothing almost
// always, and it is the only part of that list the agent picker in the
// sidebar does not replace. But an agent stuck in `destroying` is a Durable
// Object that still exists, still holds data, still occupies a plan slot, and
// is the one state the picker deliberately hides (agentNamesForFanout
// excludes it, because addressing a destroying DO RESURRECTS it). Dropping
// this would have left the only recovery path unreachable and the symptom -
// "I deleted an agent and my plan still says I am at the limit" - with no
// explanation anywhere in the product.
//
// So it lives on Overview, which is where org-wide state belongs, and renders
// nothing at all when there is nothing wrong.
export function StuckAgents() {
  const queryClient = useQueryClient();
  const [retrying, setRetrying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Shares the key every other agent-aware screen uses, so this costs nothing
  // on a page that has already loaded the list.
  const { data: agents } = useQuery({
    queryKey: TEAM_AGENTS_QUERY_KEY,
    queryFn: fetchTeamAgents,
    refetchInterval: AGENT_STAGE_POLL_MS,
  });

  const stuck = agents?.filter((a) => a.status === "destroying") ?? [];
  if (stuck.length === 0) return null;

  function retry(name: string) {
    setRetrying(name);
    setError(null);
    fetch(`/api/team/agent/${encodeURIComponent(name)}/retry-destroy`, { method: "POST" })
      .then((res) => res.json() as Promise<{ error?: string }>)
      .then((data) => {
        if (data.error) setError(data.error);
        return queryClient.invalidateQueries({ queryKey: TEAM_AGENTS_QUERY_KEY });
      })
      .catch(() => setError("Something went wrong — try again."))
      .finally(() => setRetrying(null));
  }

  return (
    <div className="mb-8 space-y-3">
      {error && (
        <p
          role="alert"
          className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
        >
          {error}
        </p>
      )}
      {stuck.map((a) => (
        <Card key={a.name} className="border-warn-line p-5">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <p className="font-sans text-base font-bold">{a.displayName}</p>
            <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
              {a.name}
            </span>
            <Badge tone="wait">Cleanup stuck</Badge>
          </div>
          <p className="mb-4 text-[13px] leading-relaxed text-foreground/70">
            This agent didn&apos;t finish being torn down. Its record is safe and nothing of yours
            was lost, but until the teardown completes it still holds a slot in your plan.
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={retrying === a.name}
            onClick={() => retry(a.name)}
          >
            {retrying === a.name ? "Retrying…" : "Retry cleanup"}
          </Button>
        </Card>
      ))}
    </div>
  );
}
