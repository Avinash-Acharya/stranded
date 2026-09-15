"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageBody } from "@/components/app/app-shell";
import { SkeletonCardGrid } from "@/components/ui/skeleton";
import { agentTabHref } from "@/lib/agent-nav";
import { TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";

// THE AGENT LIST IS GONE (15 Sep 2026). Its whole job was "choose an agent",
// and that is a picker in the sidebar now - a page for it meant a click in
// front of every navigation between two agents, and pushed the thing the
// builder came to do one level further down.
//
// This route survives as a router rather than a 404 because it is what a
// bookmark, an old link and the address bar of anybody who types `/agents`
// all point at. It sends them to an agent instead of to nothing.
//
// A CLIENT REDIRECT, unlike `/agents/<name>`'s server one, because the
// destination depends on which agents this session's active organization has
// - which is a `/api/team/*` read against the session, not something a server
// component here can answer without duplicating the whole auth path.
//
// Empty teams fall through to `/overview`: a team with no agents is on its way
// to `/onboarding` through AppShell's own setup gate, and sending them there
// from here would race that redirect for no benefit.
export default function AgentsIndexPage() {
  const router = useRouter();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const { data: agents, isPending } = useQuery({
    queryKey: TEAM_AGENTS_QUERY_KEY,
    queryFn: fetchTeamAgents,
    enabled: !!org,
  });

  useEffect(() => {
    if (orgPending || isPending || !agents) return;
    // Primary first, then whatever exists. `destroying` rows are excluded for
    // the reason they are excluded everywhere: addressing that Durable Object
    // recreates it.
    const live = agents.filter((a) => a.status !== "destroying");
    const target = live.find((a) => a.isPrimary) ?? live[0];
    router.replace(target ? agentTabHref(target.name) : "/overview");
  }, [agents, isPending, orgPending, router]);

  // The shell, so the redirect looks like a page settling rather than a blank
  // frame - this is on the path of anyone who bookmarked the old list.
  return (
    <AppShell>
      <PageBody>
        <div role="status" aria-label="Loading">
          <SkeletonCardGrid />
        </div>
      </PageBody>
    </AppShell>
  );
}
