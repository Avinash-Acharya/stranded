"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { ActorLabel, useTeamMembers } from "@/components/app/actor-label";
import { AppShell, EmptyState, PageBody, PageHeader } from "@/components/app/app-shell";
import { Card } from "@/components/ui/card";
import { Button, LinkButton } from "@/components/ui/button";
import { SkeletonRows } from "@/components/ui/skeleton";
import { TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";
import { LLM_CONFIGS_QUERY_KEY, fetchLlmConfigsList } from "@/lib/llm-configs";

type KnowledgeRow = {
  key: string;
  content: string;
  superseded_value: string | null;
  written_by: string;
  agent_name: string;
  run_id: string;
  created_at: string;
};

async function fetchMemory(): Promise<KnowledgeRow[]> {
  const res = await fetch("/api/team/memory");
  const data = (await res.json()) as { error?: string; entries?: KnowledgeRow[] };
  if (data.error) throw new Error(data.error);
  return data.entries ?? [];
}

export default function MemoryPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const members = useTeamMembers(!!org);
  const queryClient = useQueryClient();

  const {
    data: entries,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["team-memory"],
    queryFn: fetchMemory,
    enabled: !!org,
  });
  // "No memory yet" used to always send someone to /onboarding to "Add your
  // keys" - wrong for a team that already has a key and just hasn't run an
  // agent yet (send them to create one instead), and wrong again for a team
  // that already has agents running and simply hasn't written a fact yet
  // (there's nothing to add - memory fills in on its own). Both queries are
  // already primed elsewhere (Connections, Overview, the agent list), so
  // this rarely costs a real request.
  const { data: llmConfigs } = useQuery({
    queryKey: LLM_CONFIGS_QUERY_KEY,
    queryFn: fetchLlmConfigsList,
    enabled: !!org,
  });
  const { data: agents } = useQuery({
    queryKey: TEAM_AGENTS_QUERY_KEY,
    queryFn: fetchTeamAgents,
    enabled: !!org,
  });
  const hasKeys = (llmConfigs?.length ?? 0) > 0;
  const hasAgents = (agents?.length ?? 0) > 0;

  // Memory build-out, delete UI task: mutations invalidate the same
  // ["team-memory"] key the query above reads, so a delete refreshes the
  // list without a full page reload - react-query's own cache, not a manual
  // refetch call.
  const deleteOne = useMutation({
    mutationFn: (key: string) =>
      fetch(`/api/team/memory/${encodeURIComponent(key)}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["team-memory"] }),
  });
  const deleteAll = useMutation({
    mutationFn: () => fetch("/api/team/memory", { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["team-memory"] }),
  });

  if (sessionPending || orgPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }
  if (!org) {
    router.push("/org");
    return null;
  }

  // Same owner/admin check chat-client.tsx uses for canClearChat - purely to
  // hide controls a member would just get a 403 from; the agent-side routes
  // are the real gate.
  const canManageMemory = org.members?.some(
    (m) => m.userId === session.user.id && (m.role === "owner" || m.role === "admin"),
  );

  function onDeleteOne(key: string) {
    if (!confirm(`Delete the fact "${key}"? This can't be undone.`)) return;
    deleteOne.mutate(key);
  }

  function onDeleteAll() {
    if (!confirm("Delete every memory fact for this team? This can't be undone.")) return;
    deleteAll.mutate();
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Workspace"
        title="Memory"
        description="What your agents picked up while working — facts, not transcripts, each carrying who decided it and when. Written automatically; this page is for checking and correcting it."
        action={
          canManageMemory && entries && entries.length > 0 ? (
            <Button
              variant="outline"
              size="sm"
              disabled={deleteAll.isPending}
              onClick={onDeleteAll}
            >
              {deleteAll.isPending ? "Deleting…" : "Delete all"}
            </Button>
          ) : undefined
        }
      />
      <PageBody>
      {/* Two things here are easy to confuse now that both exist, and the
          confusion is expensive in both directions: a builder who thinks this
          is where documents go will paste a handbook into a chat, and one who
          thinks the knowledge base learns will wonder why it never changes.
          Said once, here, where someone is already looking at the wrong one. */}
      <p className="mb-2 text-[13px] leading-relaxed text-muted-foreground">
        This is not the same as an agent&rsquo;s knowledge base. Memory is written by your
        agents as they work and is shared across all of them; a knowledge base is
        reference material you load yourself, per agent, and is what a published agent
        answers its own users from.
      </p>
      <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
        Facts are matched by exact key only — there is no similarity-based dedupe or
        usage-based decay yet.
      </p>

      {error && (
        <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
          {error instanceof Error ? error.message : "Something went wrong — try again."}
        </p>
      )}
      {isLoading && !error && <SkeletonRows count={4} />}
      {entries?.length === 0 && (
        <EmptyState
          title="Nothing remembered yet"
          message={
            hasKeys && hasAgents
              ? "Every agent you build reads and writes this — decisions, preferences, facts worth keeping. It fills itself in as agents run; you never have to write it by hand."
              : hasKeys
                ? "Your agents read and write this as they work. It stays empty until an agent exists to fill it."
                : "Your agents read and write this as they work. Add a model key and it starts filling itself in."
          }
          action={
            !hasKeys ? (
              <LinkButton href="/onboarding">Add your keys</LinkButton>
            ) : !hasAgents ? (
              <LinkButton href="/agents">+ New agent</LinkButton>
            ) : undefined
          }
        />
      )}

      {entries && entries.length > 0 && (
        <Card>
          <ul className="divide-y divide-border">
            {entries.map((e) => (
              <li key={e.key} className="flex items-start justify-between gap-4 px-6 py-4">
                <div className="min-w-0">
                  {/* The key is a slug and stays mono; the fact itself is a
                      sentence a person has to read, and was mono too. */}
                  <p className="text-[13px] leading-relaxed">
                    <span className="font-mono text-[12px] font-bold">{e.key}</span>: {e.content}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                    written by <ActorLabel actorId={e.written_by} members={members} /> ·{" "}
                    {e.agent_name} · run {e.run_id} · {e.created_at}
                  </p>
                  {e.superseded_value && (
                    <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground/70 line-through">
                      {e.superseded_value}
                    </p>
                  )}
                </div>
                {canManageMemory && (
                  <button
                    type="button"
                    disabled={deleteOne.isPending && deleteOne.variables === e.key}
                    onClick={() => onDeleteOne(e.key)}
                    className="shrink-0 font-mono text-[11px] uppercase tracking-widest text-err underline-offset-4 hover:underline disabled:opacity-50"
                  >
                    {deleteOne.isPending && deleteOne.variables === e.key ? "Deleting…" : "Delete"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      </PageBody>
    </AppShell>
  );
}
