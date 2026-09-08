"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { ActorLabel, useTeamMembers } from "@/components/app/actor-label";
import { AppShell, EmptyState, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SkeletonEntries } from "@/components/ui/skeleton";

type ApprovalRow = {
  workflow_id: string;
  status: string;
  input_json: string;
  requested_by: string;
  decided_by: string | null;
  reason: string | null;
  reply: string | null;
  created_at: string;
  // Task 5 of the onboarding redesign: which agent DO this approval came
  // from - tagged server-side by /api/team/approvals' fan-out across every
  // agent in the team, not just the primary. Sent back on decide() so the
  // route knows which agent DO to target.
  agent_name: string;
};

// KB §13's memory-write-path directive, task 4: "raise a conflict on the
// approvals surface." Mirrors memory_conflicts (apps/agent/src/team.ts) -
// this is the read side of the same table, not a separate concept.
type MemoryConflictRow = {
  id: string;
  subject_key: string;
  existing_content: string;
  existing_written_by: string;
  proposed_content: string;
  proposed_written_by: string;
  proposed_agent_name: string;
  proposed_run_id: string;
  status: string;
  created_at: string;
};

const APPROVALS_QUERY_KEY = ["team-approvals"] as const;

type ApprovalsResponse = {
  approvals: ApprovalRow[];
  memoryConflicts: MemoryConflictRow[];
};

async function fetchApprovals(): Promise<ApprovalsResponse> {
  const res = await fetch("/api/team/approvals");
  const data = (await res.json()) as {
    error?: string;
    approvals?: ApprovalRow[];
    memoryConflicts?: MemoryConflictRow[];
  };
  if (data.error) throw new Error(data.error);
  return { approvals: data.approvals ?? [], memoryConflicts: data.memoryConflicts ?? [] };
}

export default function ApprovalsPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const members = useTeamMembers(!!org);
  const queryClient = useQueryClient();

  // Cached rather than a plain fetch-on-mount: this page is checked
  // repeatedly (it's where approvals wait for a human), and the list rarely
  // changes between one visit and the next - see query-provider.tsx's
  // comment on why a stale cache beats refetching-and-flashing-Loading on
  // every navigation.
  const approvalsQuery = useQuery({
    queryKey: APPROVALS_QUERY_KEY,
    queryFn: fetchApprovals,
    enabled: !!org,
  });
  const approvals = approvalsQuery.data?.approvals ?? null;
  const memoryConflicts = approvalsQuery.data?.memoryConflicts ?? null;

  const decideMutation = useMutation({
    mutationFn: async ({
      workflowId,
      agentName,
      decision,
    }: {
      workflowId: string;
      agentName: string;
      decision: "approved" | "rejected";
    }) => {
      const res = await fetch(`/api/team/approvals/${workflowId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, agentName }),
      });
      const data = (await res.json()) as { error?: string };
      if (data.error) throw new Error(data.error);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: APPROVALS_QUERY_KEY }),
  });

  const decideConflictMutation = useMutation({
    mutationFn: async ({
      conflictId,
      decision,
    }: {
      conflictId: string;
      decision: "keep" | "overwrite";
    }) => {
      const res = await fetch(`/api/team/memory-conflicts/${encodeURIComponent(conflictId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const data = (await res.json()) as { error?: string };
      if (data.error) throw new Error(data.error);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: APPROVALS_QUERY_KEY }),
  });

  function decide(workflowId: string, agentName: string, decision: "approved" | "rejected") {
    decideMutation.mutate({ workflowId, agentName, decision });
  }

  function decideMemoryConflict(conflictId: string, decision: "keep" | "overwrite") {
    decideConflictMutation.mutate({ conflictId, decision });
  }

  const error =
    [approvalsQuery.error, decideMutation.error, decideConflictMutation.error]
      .find((e) => e instanceof Error)
      ?.message ?? null;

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
        eyebrow="Human in the loop"
        title="Approvals"
        description="Where an agent stops and asks before doing something with consequences. A parked run waits for days and costs nothing."
        action={
          <Button variant="outline" size="sm" onClick={() => approvalsQuery.refetch()}>
            Refresh
          </Button>
        }
      />

      <PageBody>
      {error && (
        <p role="alert" className="mb-4 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
          {error}
        </p>
      )}
      {!approvals && !error && <SkeletonEntries count={2} />}

      {approvals && (
        <section className="mb-10">
          <SectionHeader label="Run requests" count={approvals.length} />
          {approvals.length === 0 && (
            <EmptyState
              title="Nothing waiting on you"
              message="When an agent stops short of something with consequences, it parks the run and asks here. A parked run costs nothing and will wait for days."
            />
          )}
          <div className="space-y-4">
            {approvals.map((a) => {
              const input = JSON.parse(a.input_json) as { text: string };
              return (
                <Card key={a.workflow_id} hover className="p-6">
                  <p className="mb-3 flex flex-wrap items-center gap-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                    {a.agent_name} · requested by{" "}
                    <ActorLabel actorId={a.requested_by} members={members} /> at {a.created_at}
                  </p>
                  <blockquote className="mb-4 border-l-2 border-foreground bg-foreground/[0.03] px-4 py-3 font-serif italic leading-snug">
                    &ldquo;{input.text}&rdquo;
                  </blockquote>
                  <div className="flex gap-3">
                    <Button onClick={() => decide(a.workflow_id, a.agent_name, "approved")}>
                      Approve
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => decide(a.workflow_id, a.agent_name, "rejected")}
                    >
                      Reject
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* KB §13's memory-write-path directive, task 4: "raise a conflict on
          the approvals surface." A pending row here means a scheduled/
          unattended run tried to change a subject a human already wrote -
          the human decides whether the new value replaces theirs or gets
          dropped, same as memory_conflicts' own comment (team.ts). */}
      {memoryConflicts && (
        <section>
          <SectionHeader label="Memory conflicts" count={memoryConflicts.length} />
          {memoryConflicts.length === 0 && (
            <EmptyState
              title="No conflicts"
              message="If an unattended run tries to overwrite something a person wrote into memory, it stops and asks here instead of quietly winning."
            />
          )}
          <div className="space-y-4">
            {memoryConflicts.map((c) => (
              <Card key={c.id} hover className="p-6">
                <p className="mb-3 flex flex-wrap items-center gap-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                  <span className="font-bold text-foreground">{c.subject_key}</span> · an unattended
                  run wants to change a fact you wrote at {c.created_at}
                </p>
                <div className="mb-4 grid gap-3 sm:grid-cols-2">
                  <div className="border-l-2 border-foreground bg-foreground/[0.03] px-4 py-3">
                    <p className="mb-1 flex flex-wrap items-center gap-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                      Currently — written by{" "}
                      <ActorLabel actorId={c.existing_written_by} members={members} />
                    </p>
                    <p className="font-serif italic leading-snug">{c.existing_content}</p>
                  </div>
                  <div className="border-l-2 border-warn-line bg-warn-soft px-4 py-3">
                    <p className="mb-1 flex flex-wrap items-center gap-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                      Proposed — {c.proposed_agent_name} ·{" "}
                      <ActorLabel actorId={c.proposed_written_by} members={members} />
                    </p>
                    <p className="font-serif italic leading-snug">{c.proposed_content}</p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <Button onClick={() => decideMemoryConflict(c.id, "keep")}>
                    Keep existing
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => decideMemoryConflict(c.id, "overwrite")}
                  >
                    Accept new
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}
      </PageBody>
    </AppShell>
  );
}
