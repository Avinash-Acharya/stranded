"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/app/local-time";

// "THE OPERATOR CHANGED THIS AGENT" (22 Sep 2026).
//
// WHY A CUSTOMER IS TOLD AT ALL, which is the whole design and is written out
// agent-side in `definition-changes.ts`: they connected their own mailbox to
// somebody else's agent on the strength of what it said it did, and the
// person who wrote those instructions can rewrite them at any time. The grant
// they gave still stands; what it is being used for may not be what they
// agreed to. `/privacy` already promises them the log of what the agent DID -
// this is the log of what it was ALLOWED to do, and when that moved.
//
// TWO SOURCES FOR ONE LIST, the same shape the balance strip uses and for the
// same reason:
//
//   - The QUERY answers "what changed while I was away", which is the case
//     this exists for. Somebody who has not opened the tab for a week is
//     exactly who needs telling.
//   - The FRAME (`stranded_agent_changed`, plumbed through `AgentChat`)
//     answers "it just changed, while I am sitting here", with no polling.
//
// The frame carries no words. It only invalidates this query, so what a
// customer reads is always the stored notice - one wording, written once, in
// the Worker that detected the change.
//
// DISMISSING DOES NOT DELETE. `seen` is a flag, and the About tab renders the
// same rows with it ignored: a customer who clicked the X in a hurry must
// still be able to answer "when did this agent change?" later.

export type AgentChange = {
  id: number;
  kinds: ("instructions" | "connections")[];
  summary: string;
  noticedAt: string;
  seen: boolean;
};

export function agentChangesKey(team: string, agent: string) {
  return ["my-agent-changes", team, agent] as const;
}

export async function fetchAgentChanges(team: string, agent: string): Promise<AgentChange[]> {
  const res = await fetch(
    `/api/me/changes?team=${encodeURIComponent(team)}&agent=${encodeURIComponent(agent)}`,
  );
  const body = (await res.json().catch(() => ({}))) as { changes?: AgentChange[]; error?: string };
  if (!res.ok || body.error) throw new Error(body.error ?? "Could not read recent changes.");
  return body.changes ?? [];
}

/** The strip above the conversation. Renders nothing at all when there is
 *  nothing unread - a notice bar that is always present is a notice bar
 *  nobody reads. */
export function AgentChangeStrip({ team, agent }: { team: string; agent: string }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: agentChangesKey(team, agent),
    queryFn: () => fetchAgentChanges(team, agent),
  });

  const dismiss = useMutation({
    mutationFn: async (throughId: number) => {
      await fetch("/api/me/changes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ team, agent, throughId }),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: agentChangesKey(team, agent) });
    },
  });

  const unseen = (query.data ?? []).filter((change) => !change.seen);
  if (unseen.length === 0) return null;

  // Newest first from the agent, so this is the most recent change and the
  // id every older one sits below - which is what makes one dismissal cover
  // the batch without covering anything that arrives after it.
  const newest = unseen[0];

  return (
    <div
      role="status"
      className="mb-6 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-warn-line bg-warn-soft px-4 py-3"
    >
      <p className="flex min-w-0 items-start gap-2 text-[13px] leading-relaxed text-warn">
        <History className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          {newest.summary}{" "}
          {unseen.length > 1 && `(${unseen.length} changes since you last looked.) `}
          Check what it can reach before you give it more to do.
        </span>
      </p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={dismiss.isPending}
        onClick={() => dismiss.mutate(newest.id)}
      >
        <X className="h-3.5 w-3.5" />
        Dismiss
      </Button>
    </div>
  );
}

/** The same rows, permanently, on the agent's About tab - `seen` ignored.
 *  This is where "has this agent changed since I signed up?" gets answered
 *  after the strip has been dismissed. */
export function AgentChangeHistory({ team, agent }: { team: string; agent: string }) {
  const query = useQuery({
    queryKey: agentChangesKey(team, agent),
    queryFn: () => fetchAgentChanges(team, agent),
  });

  const changes = query.data ?? [];
  if (query.isPending) return null;

  return (
    <div>
      <h2 className="text-[15px] font-medium text-foreground">Changes by the operator</h2>
      {changes.length === 0 ? (
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
          Nothing has changed since you started using this agent. If its instructions or the
          services it may reach are ever edited, it is recorded here.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {changes.map((change) => (
            <li
              key={change.id}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[13px] leading-relaxed text-muted-foreground"
            >
              <LocalTime value={change.noticedAt} style="date" className="font-mono text-[12px]" />
              <span className="text-foreground">{change.summary}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
