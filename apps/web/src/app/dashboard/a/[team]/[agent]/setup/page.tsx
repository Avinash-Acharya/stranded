"use client";

import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plug } from "lucide-react";
import { CustomerAgentShell } from "@/components/app/customer-agent-shell";
import { EmptyState, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { ConnectionRows } from "@/components/app/end-user-connections";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchMyConnections, myConnectionsKey } from "@/lib/my-agents-client";

// THE ACCOUNTS THIS AGENT NEEDS FROM YOU.
//
// Split out of the single scrolling `/dashboard/a/<team>/<agent>` page
// (17 Sep 2026) that used to stack connections, schedules and history under
// the conversation's absence.
//
// SCHEDULES LEFT THIS PAGE LATER THE SAME DAY, and the reason is worth
// keeping. They were put here on the argument that a schedule is worth
// nothing until the accounts it runs on are connected - which is true, and is
// still why the Schedule tab sits next to this one. What the argument missed
// is that the section rendered nothing when the operator had not granted it
// and rendered a form below an unbounded connections list when they had, so
// the whole feature was invisible from every surface a customer or a builder
// would think to look at. A grant that changes nothing anybody can see is a
// grant nobody knows they made.
//
// The tab it moved to is drawn only when the grant exists, which keeps the
// original rule intact: never a control that leads to "your operator does
// not offer this".
//
// SLACK LEFT ON 22 SEP 2026, to the tab schedules went to - which is now
// called Triggers and holds both. It had been sitting at the foot of this
// page, under a connections list of unbounded length, which is the exact
// placement the paragraph above says was wrong for schedules. It was put
// here on a real argument - a workspace you connect does look like an
// account you connect - but the two are opposite directions: every row above
// is somewhere this agent signs in AS YOU, and Slack is somewhere it can be
// reached FROM. This page is now one thing only.

export default function CustomerAgentSetupPage() {
  const params = useParams<{ team: string; agent: string }>();
  const team = params.team;
  const agentName = params.agent;
  const queryClient = useQueryClient();

  const connectionsQuery = useQuery({
    queryKey: myConnectionsKey(team, agentName),
    queryFn: () => fetchMyConnections(team, agentName),
  });

  const mutation = useMutation({
    mutationFn: async (input: { id: string; action: "connect" | "disconnect" }) => {
      const res = await fetch("/api/me/connections", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ team, agent: agentName, ...input }),
      });
      const body = (await res.json()) as { error?: string; authUrl?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "That did not work.");
      return body;
    },
    onSuccess: (body) => {
      // An OAuth vendor answers with a consent URL rather than a finished
      // connection. Sending the browser there is the whole flow - the agent
      // Worker's own callback route brings them back to
      // /dashboard/connections, because the team SLUG is not knowable from
      // inside the Durable Object that configures that redirect.
      if (body.authUrl) {
        window.location.href = body.authUrl;
        return;
      }
      void queryClient.invalidateQueries({ queryKey: myConnectionsKey(team, agentName) });
    },
  });

  const pending = connectionsQuery.data?.pending ?? 0;

  return (
    <CustomerAgentShell team={team} agent={agentName} pendingConnections={pending}>
      {/* "Connections", not "Setup" (18 Sep 2026). The page has only ever
          been the accounts this agent signs in as you on - "Setup" named the
          job it did on day one, when schedules and history were stacked on
          it too, and stopped naming the thing when they left. The route
          segment stays `setup`: it is in every link already handed out. */}
      <PageHeader
        eyebrow="This agent"
        title="Connections"
        description="What this agent reaches, and any account it signs in as on your behalf."
      />

      <PageBody>
        <section className="mb-10">
          <SectionHeader
            label="What this agent connects to"
            count={connectionsQuery.data?.connections.length}
            action={
              pending > 0 ? (
                <Badge tone="wait">{pending} to connect</Badge>
              ) : connectionsQuery.data ? (
                <Badge tone="ok" dot>
                  All set
                </Badge>
              ) : null
            }
          />
          {/* Said only when a row is really an account of theirs: a server
              that needs no sign-in was counted under "Accounts you have
              connected" (26 Sep 2026). */}
          {connectionsQuery.data?.connections.some((c) => c.kind === "yours") && (
            <p className="mb-4 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
              This agent works on your behalf, so it signs in as you. Your accounts are stored
              encrypted and are never shared with the operator or with any other customer —
              disconnect one here and Stranded throws its stored access away.
            </p>
          )}

          {connectionsQuery.isPending && <Skeleton className="h-28 w-full" />}
          {connectionsQuery.error && (
            <p role="alert" className="text-[13px] leading-relaxed text-err">
              {connectionsQuery.error instanceof Error
                ? connectionsQuery.error.message
                : "Could not load your connections."}
            </p>
          )}
          {connectionsQuery.data && connectionsQuery.data.connections.length === 0 && (
            <EmptyState
              title="Nothing to connect"
              message="This agent does not ask for access to any of your accounts. It runs entirely on what its operator set up."
              icon={<Plug className="h-8 w-8" />}
            />
          )}
          {connectionsQuery.data && connectionsQuery.data.connections.length > 0 && (
            <ConnectionRows
              connections={connectionsQuery.data.connections}
              onAction={(id, action) => mutation.mutate({ id, action })}
              busyId={mutation.isPending ? mutation.variables?.id : undefined}
              error={mutation.error instanceof Error ? mutation.error.message : null}
            />
          )}
        </section>
      </PageBody>
    </CustomerAgentShell>
  );
}
