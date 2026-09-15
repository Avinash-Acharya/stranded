"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageBody } from "@/components/app/app-shell";
import { SkeletonEntries } from "@/components/ui/skeleton";
import { agentTabHref } from "@/lib/agent-nav";
import { TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";

// TEAM MEMORY LEFT THE NAVIGATION (15 Sep 2026); KNOWLEDGE TOOK ITS PLACE.
//
// They are NOT the same store and must not become one - that is a CLAUDE.md
// non-negotiable, enforced in three places (a different physical store, a
// different retrieval tool, and `isDurableFactCandidate`'s `retrievedText`
// gate). Nothing here merges them. What changed is which one deserves a row
// in a builder's sidebar.
//
// `/memory` was facts an agent learned about the PEOPLE IT WORKED WITH - the
// product this used to be, where a team shared a fleet of internal workers. A
// builder shipping an agent to customers has no team for it to remember, and
// per-customer memory deliberately does not exist (it would live on the
// customer's own instance, not in the operator's team store - see the
// end-user branch in `onChatResponse`).
//
// The write path, the four rules, the conflict queue and the API routes are
// all untouched and still run. This route redirects rather than 404s because
// it was a top-level nav destination for months, and it lands on the thing
// that actually replaced it in a builder's day: the selected agent's
// Knowledge tab.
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
