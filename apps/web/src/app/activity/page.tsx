"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { actorDisplayName, ActorLabel, useTeamMembers } from "@/components/app/actor-label";
import { AppShell, EmptyState, PageBody, PageHeader } from "@/components/app/app-shell";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Select } from "@/components/ui/input";
import { SkeletonEntries } from "@/components/ui/skeleton";
import { TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";
import { LLM_CONFIGS_QUERY_KEY, fetchLlmConfigsList } from "@/lib/llm-configs";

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

type ActivityCursor = { createdAt: string; id: string };

type ActivityPageResponse = {
  entries: ActivityRow[];
  nextCursor: ActivityCursor | null;
  error?: string;
};

type ActivityFacets = {
  agents: string[];
  actors: string[];
  retentionDays: number;
  error?: string;
};

type Filters = {
  kind: "" | "chat" | "scheduled" | "system" | "config" | "webhook" | "email" | "slack";
  status: "" | "completed" | "error";
  agent: string;
  actor: string;
  q: string;
  since: string;
  until: string;
};

const EMPTY_FILTERS: Filters = {
  kind: "",
  status: "",
  agent: "",
  actor: "",
  q: "",
  since: "",
  until: "",
};

const PAGE_SIZE = 30;
// Keystrokes shouldn't each fire a request - this only affects the free-text
// field; every other filter is a discrete select/date change and applies
// immediately.
const SEARCH_DEBOUNCE_MS = 350;

function statusTone(status: string): "ok" | "wait" | "err" | "neutral" {
  const s = status.toLowerCase();
  if (s.includes("error") || s.includes("fail") || s.includes("reject")) return "err";
  if (s.includes("pending") || s.includes("wait")) return "wait";
  if (s.includes("done") || s.includes("success") || s.includes("ok") || s.includes("approve"))
    return "ok";
  return "neutral";
}

function toDateInputValue(d: Date): string {
  return d.toISOString().slice(0, 10);
}

async function fetchActivityPage(
  filters: Filters,
  cursor: ActivityCursor | null,
): Promise<ActivityPageResponse> {
  const params = new URLSearchParams();
  if (filters.kind) params.set("kind", filters.kind);
  if (filters.status) params.set("status", filters.status);
  if (filters.agent) params.set("agent", filters.agent);
  if (filters.actor) params.set("actor", filters.actor);
  if (filters.q) params.set("q", filters.q);
  if (filters.since) params.set("since", filters.since);
  if (filters.until) params.set("until", filters.until);
  if (cursor) {
    params.set("cursorCreatedAt", cursor.createdAt);
    params.set("cursorId", cursor.id);
  }
  params.set("limit", String(PAGE_SIZE));

  const res = await fetch(`/api/team/activity?${params.toString()}`);
  const data = (await res.json()) as ActivityPageResponse;
  if (!res.ok) throw new Error(data.error ?? "Something went wrong — try again.");
  return data;
}

async function fetchActivityFacets(): Promise<ActivityFacets> {
  const res = await fetch("/api/team/activity/facets");
  const data = (await res.json()) as ActivityFacets;
  if (!res.ok) throw new Error(data.error ?? "Something went wrong — try again.");
  return data;
}

export default function ActivityPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const members = useTeamMembers(!!org);
  // Same "Add your keys" bug as memory/overview/agents: this empty state
  // used to point at /onboarding unconditionally, even for a team that
  // already has a key and just hasn't run an agent (or hasn't had a run at
  // all) yet. Both queries are already primed elsewhere.
  const { data: llmConfigs } = useQuery({
    queryKey: LLM_CONFIGS_QUERY_KEY,
    queryFn: fetchLlmConfigsList,
    enabled: !!org,
  });
  const { data: agentsForEmptyState } = useQuery({
    queryKey: TEAM_AGENTS_QUERY_KEY,
    queryFn: fetchTeamAgents,
    enabled: !!org,
  });
  const hasKeys = (llmConfigs?.length ?? 0) > 0;
  const hasAgents = (agentsForEmptyState?.length ?? 0) > 0;

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [searchInput, setSearchInput] = useState("");

  // Debounce only the free-text box into `filters.q` - every other field
  // sets `filters` directly on change.
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((f) => (f.q === searchInput ? f : { ...f, q: searchInput }));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchInput]);

  const facetsQuery = useQuery({
    queryKey: ["activity-facets", org?.id],
    queryFn: fetchActivityFacets,
    enabled: !!org,
    staleTime: 60_000,
  });
  const facets = facetsQuery.data;

  const activityQuery = useInfiniteQuery({
    queryKey: ["activity", org?.id, filters],
    queryFn: ({ pageParam }) => fetchActivityPage(filters, pageParam as ActivityCursor | null),
    initialPageParam: null as ActivityCursor | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled: !!org,
  });

  const entries = useMemo(
    () => activityQuery.data?.pages.flatMap((p) => p.entries) ?? [],
    [activityQuery.data],
  );

  // "Load new content when scrolled" - a sentinel just above the bottom of
  // the list triggers the next page as it enters the viewport, instead of a
  // manual pager. rootMargin fires the fetch a bit before the sentinel is
  // actually on-screen so the next page is usually ready before the user
  // reaches the end of the current one.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (observerEntries) => {
        if (
          observerEntries[0]?.isIntersecting &&
          activityQuery.hasNextPage &&
          !activityQuery.isFetchingNextPage
        ) {
          activityQuery.fetchNextPage();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activityQuery.hasNextPage, activityQuery.isFetchingNextPage, activityQuery.fetchNextPage]);

  const actorOptions = useMemo(() => {
    return (facets?.actors ?? []).map((id) => ({
      id,
      label: id === "scheduler" ? "Scheduled runs" : (actorDisplayName(id, members) ?? id),
    }));
  }, [facets, members]);

  const today = useMemo(() => new Date(), []);
  const maxDate = toDateInputValue(today);
  const minDate = facets
    ? toDateInputValue(new Date(today.getTime() - facets.retentionDays * 86_400_000))
    : undefined;

  const hasActiveFilters =
    filters.kind || filters.status || filters.agent || filters.actor || filters.q || filters.since || filters.until;

  function clearFilters() {
    setFilters(EMPTY_FILTERS);
    setSearchInput("");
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

  return (
    <AppShell>
      <PageHeader
        eyebrow="Log"
        title="Activity"
        description="Every run, every tool call, every failure — including the quiet ones. The first place to look when something did not happen."
        action={
          <Button variant="outline" size="sm" onClick={() => activityQuery.refetch()}>
            Refresh
          </Button>
        }
      />

      <PageBody>
      <Card className="mb-6 p-6">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          <Field label="Search" className="col-span-2 lg:col-span-2">
            <Input
              type="search"
              placeholder="Search activity…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </Field>

          <Field label="Type">
            <Select
              value={filters.kind}
              onChange={(e) => setFilters((f) => ({ ...f, kind: e.target.value as Filters["kind"] }))}
            >
              <option value="">All types</option>
              <option value="chat">Chat</option>
              <option value="scheduled">Scheduled</option>
              <option value="webhook">Webhook</option>
              <option value="email">Email</option>
              <option value="slack">Slack</option>
              <option value="config">Config change</option>
              <option value="system">System</option>
            </Select>
          </Field>

          <Field label="Result">
            <Select
              value={filters.status}
              onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value as Filters["status"] }))}
            >
              <option value="">All results</option>
              <option value="completed">Success</option>
              <option value="error">Error</option>
            </Select>
          </Field>

          <Field label="Agent">
            <Select
              value={filters.agent}
              onChange={(e) => setFilters((f) => ({ ...f, agent: e.target.value }))}
            >
              <option value="">All agents</option>
              {(facets?.agents ?? []).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Initiated by">
            <Select
              value={filters.actor}
              onChange={(e) => setFilters((f) => ({ ...f, actor: e.target.value }))}
            >
              <option value="">Everyone</option>
              {actorOptions.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="From">
            <Input
              type="date"
              value={filters.since}
              min={minDate}
              max={filters.until || maxDate}
              onChange={(e) => setFilters((f) => ({ ...f, since: e.target.value }))}
            />
          </Field>

          <Field label="To">
            <Input
              type="date"
              value={filters.until}
              min={filters.since || minDate}
              max={maxDate}
              onChange={(e) => setFilters((f) => ({ ...f, until: e.target.value }))}
            />
          </Field>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
            {facets ? `Kept for ${facets.retentionDays} days, then deleted automatically.` : ""}
          </p>
          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>
      </Card>

      {activityQuery.isError && (
        <p role="alert" className="mb-4 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
          {(activityQuery.error as Error).message}
        </p>
      )}
      {activityQuery.isPending && <SkeletonEntries count={4} />}
      {!activityQuery.isPending && entries.length === 0 && (
        <EmptyState
          title={hasActiveFilters ? "Nothing matches these filters" : "No runs yet"}
          message={
            hasActiveFilters
              ? "Try widening the date range or clearing the type filter."
              : "Every run lands here — what woke the agent, which tools it called, and what failed. It is the first place to look when something did not happen."
          }
          action={
            hasActiveFilters ? (
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : !hasKeys ? (
              <LinkButton href="/onboarding">Add your keys</LinkButton>
            ) : !hasAgents ? (
              <LinkButton href="/agents">+ New agent</LinkButton>
            ) : undefined
          }
        />
      )}

      <div className="space-y-3">
        {entries.map((e) => (
          <Card key={e.id} className="border-l-4 border-l-foreground p-5">
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <Badge tone={statusTone(e.status)}>{e.status}</Badge>
              <span className="flex flex-wrap items-center gap-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                [{e.kind}
                {e.task_name ? `:${e.task_name}` : ""}] {e.agent_name} triggered by{" "}
                <ActorLabel actorId={e.triggered_by} members={members} /> at {e.created_at}
              </span>
            </div>
            {/* The speaker label is a token and stays mono; what was said is
                prose and is not. These were both mono at 12px, which is the
                single hardest thing on this page to read and the only thing
                anyone opens it for. */}
            <p className="text-[13px] leading-relaxed text-foreground/80">
              <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                user{" "}
              </span>
              {e.user_text}
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-foreground/80">
              <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                assistant{" "}
              </span>
              {e.assistant_text}
            </p>
          </Card>
        ))}
      </div>

      {entries.length > 0 && (
        <div ref={sentinelRef} className="flex justify-center py-6">
          {activityQuery.isFetchingNextPage && (
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
              Loading more…
            </p>
          )}
          {!activityQuery.hasNextPage && !activityQuery.isFetchingNextPage && (
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground/70">
              End of activity
            </p>
          )}
        </div>
      )}
      </PageBody>
    </AppShell>
  );
}
