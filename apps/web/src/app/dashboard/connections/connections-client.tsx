"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plug } from "lucide-react";
import { EndUserShell } from "@/components/app/end-user-shell";
import { EmptyState, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { Blobatar, agentSeed } from "@/components/ui/blobatar";
import { ConnectionRows } from "@/components/app/end-user-connections";
import { LinkButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  MY_AGENTS_QUERY_KEY,
  fetchMyAgents,
  fetchMyConnections,
  myConnectionsKey,
} from "@/lib/my-agents-client";
import { customerAgentHref } from "@/lib/customer-nav";

// EVERY ACCOUNT THIS PERSON HAS CONNECTED, ACROSS EVERY AGENT (15 Sep 2026).
//
// The single place a customer can answer "what does Stranded have access to,
// on my behalf?" - which is a question they are entitled to a complete answer
// to, and one that a per-agent page can never give. It is also where the
// agent Worker's OAuth callback lands them, because the redirect is configured
// inside a Durable Object that does not know the team's slug and so cannot
// build a per-agent URL.
//
// ONE QUERY PER AGENT, NOT ONE PER TEAM, and that cost is real: each one wakes
// that customer's own instance Durable Object to read its live MCP state. It
// is paid on this page only, never in the shell - which is exactly why the
// connections badge is passed *into* EndUserShell by the pages that already
// know it rather than fetched by the shell on every navigation.
//
// `useQueries` rather than a fan-out endpoint: the per-agent answer is already
// a route (the agent page uses it), the queries share their cache with that
// page by key, and a slow or failing agent degrades to one section saying so
// instead of blocking the whole list.

export default function ConnectionsClient() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const justConnected = searchParams.get("connected") === "1";

  const { data: teams, isPending } = useQuery({
    queryKey: MY_AGENTS_QUERY_KEY,
    queryFn: fetchMyAgents,
  });

  const pairs = (teams ?? []).flatMap((team) =>
    team.agents.map((agent) => ({ team, agent })),
  );

  const connectionQueries = useQueries({
    queries: pairs.map(({ team, agent }) => ({
      queryKey: myConnectionsKey(team.slug, agent.name),
      queryFn: () => fetchMyConnections(team.slug, agent.name),
    })),
  });

  // Coming back from a consent screen, the row that changed is stale by
  // definition - the connection was completed by the vendor redirecting the
  // browser, not by anything this page did.
  useEffect(() => {
    if (justConnected) void queryClient.invalidateQueries({ queryKey: ["my-connections"] });
  }, [justConnected, queryClient]);

  const mutation = useMutation({
    mutationFn: async (input: {
      team: string;
      agent: string;
      id: string;
      action: "connect" | "disconnect";
    }) => {
      const res = await fetch("/api/me/connections", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      const body = (await res.json()) as { error?: string; authUrl?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "That did not work.");
      return body;
    },
    onSuccess: (body) => {
      if (body.authUrl) {
        window.location.href = body.authUrl;
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["my-connections"] });
    },
  });

  const pending = connectionQueries.reduce((sum, q) => sum + (q.data?.pending ?? 0), 0);

  return (
    <EndUserShell pendingConnections={pending}>
      <PageHeader
        eyebrow="Your account"
        title="Connections"
        description="Every account you have connected so an agent can work on your behalf, and everything still waiting on you."
      />

      <PageBody>
        {justConnected && (
          <p
            role="status"
            className="mb-6 rounded-lg border border-ok-line bg-ok-soft px-4 py-3 text-[13px] leading-relaxed text-ok"
          >
            Connected. It may take a few seconds to show as live below.
          </p>
        )}

        {/* WHAT DISCONNECTING HERE ACTUALLY DOES (21 Sep 2026). The previous
            wording said the operator never sees these accounts and left it
            there, which is true of a token Stranded stored and NOT true of
            every way an agent reaches a service.

            An agent can also reach one through an MCP server, and that
            server's own sign-in happens between the server and the provider -
            Stranded never holds that token and has nothing to throw away.
            Where the operator runs that server themselves, they hold a live
            grant to this person's account that disconnecting here does not
            touch. Saying only the reassuring half made the page a promise the
            architecture cannot keep, so it now says both halves and points at
            the one revocation that always works. The matching paragraph on
            /privacy moves with it - neither is real alone. */}
        <p className="mb-8 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
          Accounts you connect here are stored encrypted and scoped to you: no other customer of
          the same agent can use them, and no other agent can either. Disconnect one and Stranded
          throws away the access it stored.
        </p>
        <p className="mb-8 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
          An agent can also reach a service through a connector its operator set up. There, you
          signed in to that connector rather than to Stranded, and Stranded never held the access
          — so there is nothing here to disconnect and this page cannot revoke it.{" "}
          <strong className="font-medium text-foreground">
            Only the service&rsquo;s own settings page revokes access everywhere
          </strong>{" "}
          — your Google account, say. It is worth doing whenever you are finished with an
          agent, whichever kind of connection it used.
        </p>

        {isPending && <Skeleton className="h-40 w-full" />}

        {teams && pairs.length === 0 && (
          <EmptyState
            title="Nothing connected"
            message="Once you use an agent that needs access to one of your accounts, it appears here — with a way to connect it and a way to take it back."
            icon={<Plug className="h-8 w-8" />}
            action={<LinkButton href="/dashboard">Your agents</LinkButton>}
          />
        )}

        <div className="space-y-10">
          {pairs.map(({ team, agent }, i) => {
            const query = connectionQueries[i];
            const rows = query?.data?.connections ?? [];
            // An agent that asks nothing of this person gets no section at
            // all. Printing "no connections" once per agent would turn a page
            // about what they have granted into a wall of nothing.
            if (query?.isPending) return <Skeleton key={`${team.slug}/${agent.name}`} className="h-28 w-full" />;
            if (rows.length === 0 && !query?.error) return null;
            return (
              <section key={`${team.slug}/${agent.name}`}>
                <SectionHeader
                  label={
                    <>
                      {/* The same face this agent wears on the roster and in
                          the sidebar. On a page that stacks one section per
                          agent, the heading is the only thing telling them
                          apart, and a name is slower to scan than a face. */}
                      <Blobatar seed={agentSeed(team.slug, agent.name)} size={24} />
                      {agent.displayName}
                      <span className="font-sans text-[11px] font-normal normal-case tracking-normal text-muted-foreground">
                        run by {team.name}
                      </span>
                    </>
                  }
                  action={
                    <LinkButton
                      href={customerAgentHref(team.slug, agent.name, "setup")}
                      variant="ghost"
                      size="sm"
                    >
                      Manage agent
                    </LinkButton>
                  }
                />
                {query?.error ? (
                  <p role="alert" className="text-[13px] leading-relaxed text-err">
                    {query.error instanceof Error
                      ? query.error.message
                      : "Could not load these connections."}
                  </p>
                ) : (
                  <ConnectionRows
                    connections={rows}
                    onAction={(id, action) =>
                      mutation.mutate({ team: team.slug, agent: agent.name, id, action })
                    }
                    busyId={mutation.isPending ? mutation.variables?.id : undefined}
                    error={
                      mutation.error instanceof Error &&
                      mutation.variables?.agent === agent.name &&
                      mutation.variables?.team === team.slug
                        ? mutation.error.message
                        : null
                    }
                  />
                )}
              </section>
            );
          })}
        </div>
      </PageBody>
    </EndUserShell>
  );
}
