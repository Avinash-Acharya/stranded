"use client";

import type { ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageBody, PageHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { agentSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { thinking } from "blobatar/expression";
import { Button, LinkButton } from "@/components/ui/button";
import { Skeleton, SkeletonEntries } from "@/components/ui/skeleton";
import {
  agentConfigQueryKey,
  fetchAgentConfig,
  type AgentConfigResponse,
} from "@/lib/agent-config";
import { agentChatHref } from "@/lib/agent-nav";
import { AGENT_STAGE_POLL_MS, TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";

// EVERY TAB OF ONE AGENT, SET UP THE SAME WAY (15 Sep 2026).
//
// The page this replaced did all of this once for eleven stacked cards. Split
// into seven routes, the same twenty lines - session guard, org guard, role
// lookup, config fetch, loading skeleton, error banner, header - would have
// been written seven times and would have drifted by the second bug fix. So
// they live here, and a tab is only its own content.
//
// A RENDER PROP, not a React context, deliberately: every tab needs `config`
// and would have to handle `undefined` from a context anyway, and the render
// prop is what lets this component own the loading and error states so that
// `ctx.config` is non-null by the time a tab sees it. That is the whole
// difference between a tab file that starts with its own job and one that
// starts with four guard clauses.

export type AgentTabContext = {
  /** The agent's registry name - the URL segment, the DO id, permanent. */
  name: string;
  displayName: string;
  isPrimary: boolean;
  currentStage: string | null;
  /** Owner/admin. Everything these pages write is owner/admin gated server
   *  side already; this stops a member being shown controls that can only
   *  403. */
  canManage: boolean;
  config: AgentConfigResponse;
  /** Re-read this agent's config after a write that changed it. */
  invalidate: () => void;
};

export function AgentTabShell({
  tab,
  /** A line under the title saying what this tab is for. Optional - tabs
   *  whose content explains itself do not need one. */
  description,
  width = "narrow",
  children,
}: {
  tab: string;
  description?: ReactNode;
  width?: "narrow" | "wide" | "full";
  children: (ctx: AgentTabContext) => ReactNode;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useParams<{ name: string }>();
  const name = params.name;

  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();

  const { data: agentSummaries } = useQuery({
    queryKey: TEAM_AGENTS_QUERY_KEY,
    queryFn: fetchTeamAgents,
    enabled: !!org,
    refetchInterval: AGENT_STAGE_POLL_MS,
  });

  const configQuery = useQuery({
    queryKey: agentConfigQueryKey(name),
    queryFn: () => fetchAgentConfig(name),
    enabled: !!org && !!name,
  });

  const summary = agentSummaries?.find((a) => a.name === name);
  const displayName = summary?.displayName ?? name;
  const role = org?.members?.find((m) => m.userId === session?.user?.id)?.role;
  const canManage = role === "owner" || role === "admin";

  if (sessionPending || orgPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }
  if (!org) {
    router.push("/org");
    return null;
  }

  const loadError = configQuery.error instanceof Error ? configQuery.error.message : null;

  return (
    <AppShell>
      <PageHeader
        // The agent is the subject of every one of these pages, so it is the
        // eyebrow; the tab is the title. The reverse ("Triage / Settings")
        // reads as a breadcrumb of one, and the sidebar already says which
        // agent is selected.
        eyebrow={displayName}
        title={tab}
        description={description}
        action={
          <div className="flex items-center gap-3">
            {/* The agent this page is about, wearing what it is doing: the
                stage badge beside it says WHICH tool, the face says that
                something is running at all - which is the half a builder
                catches out of the corner of their eye while editing a
                setting on one of these tabs. */}
            <LiveBlobatar
              seed={agentSeed(org.slug, name)}
              size={40}
              pinned={summary?.currentStage ? thinking : undefined}
            />
            {summary?.isPrimary && <Badge tone="neutral">Primary</Badge>}
            {summary?.currentStage && <Badge tone="wait">{summary.currentStage}</Badge>}
            <LinkButton href={agentChatHref(name)} variant="outline" size="sm">
              Open chat
            </LinkButton>
          </div>
        }
      />

      <PageBody width={width}>
        {configQuery.isPending && (
          <div className="space-y-6" role="status" aria-label="Loading">
            <div className="rounded-lg space-y-5 border border-border bg-card p-6">
              <div>
                <Skeleton className="mb-2 h-2.5 w-24" />
                <Skeleton className="h-9 w-full" />
              </div>
              <div>
                <Skeleton className="mb-2 h-2.5 w-28" />
                <Skeleton className="h-24 w-full" />
              </div>
            </div>
            <SkeletonEntries count={2} />
          </div>
        )}

        {loadError && (
          <p
            role="alert"
            className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
          >
            {loadError}
          </p>
        )}

        {!canManage && configQuery.data && (
          <p className="mb-6 rounded-lg border border-border bg-foreground/[0.03] px-4 py-3 text-[13px] leading-relaxed text-foreground/70">
            You can see how this agent is set up. Changing its configuration, model, or
            connections is owner/admin only.
          </p>
        )}

        {configQuery.data &&
          children({
            name,
            displayName,
            isPrimary: Boolean(summary?.isPrimary),
            currentStage: summary?.currentStage ?? null,
            canManage,
            config: configQuery.data,
            invalidate: () => {
              void queryClient.invalidateQueries({ queryKey: agentConfigQueryKey(name) });
              void queryClient.invalidateQueries({ queryKey: TEAM_AGENTS_QUERY_KEY });
            },
          })}
      </PageBody>
    </AppShell>
  );
}

/**
 * The save row every editable tab ends with: the button, the error, the
 * confirmation.
 *
 * Its own component because "Saved." disappearing, an error rendering as a
 * red banner and the button being hidden from a member are three decisions
 * that were made once on the old page and would otherwise be made seven times
 * slightly differently.
 */
export function AgentSaveBar({
  canManage,
  saving,
  saved,
  error,
  label = "Save changes",
}: {
  canManage: boolean;
  saving: boolean;
  saved: boolean;
  error: string | null;
  label?: string;
}) {
  return (
    <>
      {error && (
        <p
          role="alert"
          className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
        >
          {error}
        </p>
      )}
      {saved && <p className="text-[13px] text-ok">Saved.</p>}
      {canManage && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : label}
          </Button>
        </div>
      )}
    </>
  );
}
