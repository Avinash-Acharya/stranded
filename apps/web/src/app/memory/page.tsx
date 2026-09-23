"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageBody } from "@/components/app/app-shell";
import { SkeletonEntries } from "@/components/ui/skeleton";
import { agentTabHref } from "@/lib/agent-nav";
import { TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";

// TEAM MEMORY IS GONE (removed 23 Sep 2026; it left the navigation on 15 Sep).
// Stranded moved away from "agents for a team", and the team-wide fact store
// was leaking a builder's private notes into every customer's chat. This URL
// was a nav destination for months, so it redirects to the thing that replaced
// it in a builder's day: the selected agent's Knowledge tab.
export default function MemoryPage() {
  const router = useRouter();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const { data: agents, isPending } = useQuery({
    queryKey: TEAM_AGENTS_QUERY_KEY,
    queryFn: fetchTeamAgents,
    enabled: !!org,
  });

  useEffect(() => {
    if (orgPending || isPending || !agents) return;
    const live = agents.filter((a) => a.status !== "destroying");
    const target = live.find((a) => a.isPrimary) ?? live[0];
    router.replace(target ? agentTabHref(target.name, "knowledge") : "/overview");
  }, [agents, isPending, orgPending, router]);

  return (
    <AppShell>
      <PageBody width="narrow">
        <div role="status" aria-label="Loading">
          <SkeletonEntries count={3} />
        </div>
      </PageBody>
    </AppShell>
  );
}
