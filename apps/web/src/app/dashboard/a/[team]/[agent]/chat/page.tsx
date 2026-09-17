"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Plug } from "lucide-react";
import { CustomerAgentShell } from "@/components/app/customer-agent-shell";
import { AgentChat } from "@/components/app/agent-chat";
import { PageBody } from "@/components/app/app-shell";
import { LinkButton } from "@/components/ui/button";
import {
  MY_AGENTS_QUERY_KEY,
  fetchMyAgents,
  fetchMyConnections,
  myConnectionsKey,
} from "@/lib/my-agents-client";
import { customerAgentHref } from "@/lib/customer-nav";

// THE CONVERSATION, WHICH IS THE PRODUCT (17 Sep 2026).
//
// It used to live on the public `/<team>/<agent>` URL, which is now that
// agent's listing - the page a stranger reads before deciding to use it. This
// is where somebody who has already decided goes, and it is the landing tab of
// their dashboard for that agent, because everything else here exists to serve
// it.
//
// DELIBERATELY WITHOUT A PageHeader. The sidebar already carries the agent's
// name and its operator on every tab; repeating them above the transcript
// would spend the top fifth of the screen restating what is two inches to the
// left, on the one page in the product that wants vertical room more than any
// other.
//
// The connections read is the same cached query the Setup tab uses, so landing
// here and going there costs one request between them. It is what lets this
// page say "connect your accounts first" at the moment it is true rather than
// leaving somebody to discover it from an agent that answers every question
// with an apology.

export default function CustomerAgentChatPage() {
  const params = useParams<{ team: string; agent: string }>();
  const team = params.team;
  const agentName = params.agent;

  const { data: teams } = useQuery({ queryKey: MY_AGENTS_QUERY_KEY, queryFn: fetchMyAgents });
  const agent = teams?.find((t) => t.slug === team)?.agents.find((a) => a.name === agentName);

  const connectionsQuery = useQuery({
    queryKey: myConnectionsKey(team, agentName),
    queryFn: () => fetchMyConnections(team, agentName),
  });
  const pending = connectionsQuery.data?.pending ?? 0;

  return (
    <CustomerAgentShell team={team} agent={agentName} pendingConnections={pending}>
      <PageBody width="narrow">
        {agent?.suspended && (
          <p
            role="alert"
            className="mb-6 flex items-start gap-2 rounded-lg border border-err-line bg-err-soft px-4 py-3 text-[13px] leading-relaxed text-err"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              This agent has been suspended and is not currently available. Its operator can tell
              you more — Stranded does not pass on the reason.
            </span>
          </p>
        )}

        {/* Said here, once, and only while it is true. An agent missing the
            accounts it was built around does not fail loudly - it answers
            politely and does half the job, which is the hardest kind of broken
            to diagnose from the outside. */}
        {pending > 0 && !agent?.suspended && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warn-line bg-warn-soft px-4 py-3">
            <p className="flex items-start gap-2 text-[13px] leading-relaxed text-warn">
              <Plug className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                {pending === 1
                  ? "There is one account this agent still needs from you."
                  : `There are ${pending} accounts this agent still needs from you.`}{" "}
                It will work without them, but not on your own data.
              </span>
            </p>
            <LinkButton href={customerAgentHref(team, agentName, "setup")} size="sm">
              Finish setup
            </LinkButton>
          </div>
        )}

        <AgentChat
          teamSlug={team}
          agentName={agentName}
          title={agent?.displayName ?? agentName}
        />
      </PageBody>
    </CustomerAgentShell>
  );
}
