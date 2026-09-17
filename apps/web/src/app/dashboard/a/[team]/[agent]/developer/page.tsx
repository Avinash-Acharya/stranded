"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Terminal } from "lucide-react";
import { CustomerAgentShell } from "@/components/app/customer-agent-shell";
import { EmptyState, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { CodingAgentSetup } from "@/components/app/coding-agents";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MY_AGENTS_QUERY_KEY, fetchMyAgents } from "@/lib/my-agents-client";
import { customerAgentHref } from "@/lib/customer-nav";
import { endUserMcpUrl } from "@/lib/mcp-end-user";

// THIS AGENT, FROM YOUR EDITOR (18 Sep 2026).
//
// Reported as: the Developer page hands out
// `claude mcp add stranded-test-team --transport http .../api/mcp/u/test-team`
// and "dont every agent has an unique mcp url?".
//
// THE ANSWER IS NO, AND THAT IS DELIBERATE - but the page that made it look
// like an oversight was the problem, so both halves belong here rather than
// only in a comment.
//
// WHY THE ENDPOINT IS PER OPERATOR. An MCP client completes an OAuth flow
// once and then holds a long-lived token; it is never told that anything on
// our side changed. A per-agent endpoint would therefore mean one consent
// screen, one token and one server entry PER AGENT - so somebody using four
// of one operator's agents would sign in four times to get four servers whose
// tool lists are identical apart from which single agent they can reach. The
// tools already take the agent as an argument, and `list_agents` is how the
// model learns the names, so the per-agent URL buys an editor nothing it does
// not already have and costs three more sign-ins. See `lib/mcp-end-user.ts`.
//
// WHAT WAS ACTUALLY WRONG was where the page lived. A customer standing
// inside one agent, asking "how do I use THIS from Claude Code", was sent to
// an account-level page about every operator they had ever used - which is
// the same scope mistake the old "All connections" and "All activity" rows
// were making one level up. So the page is per agent now: it says the thing
// the person standing here needs (is this agent reachable, what is the
// command, what is its name once it is added), and is honest in one sentence
// about the server reaching that operator's other agents too.
//
// AND IT ONLY EXISTS WHEN THE GRANT DOES. `end_user_mcp` is per agent and off
// by default, so the tab is drawn only when this agent is actually reachable
// (`customerAgentTabs`). The old page had to render "this operator does not
// offer editor access" as a card, because it was in the navigation
// unconditionally; a tab that is simply absent says the same thing without
// putting somebody else's product decision in front of a customer as a
// disappointment.

export default function CustomerAgentDeveloperPage() {
  const params = useParams<{ team: string; agent: string }>();
  const team = params.team;
  const agentName = params.agent;

  const { data: teams, isPending } = useQuery({
    queryKey: MY_AGENTS_QUERY_KEY,
    queryFn: fetchMyAgents,
  });

  const teamRow = teams?.find((t) => t.slug === team);
  const agent = teamRow?.agents.find((a) => a.name === agentName);
  // The operator's other agents that are also reachable - the honest footnote
  // under a command that is not really about one agent.
  const alsoReachable = (teamRow?.agents ?? []).filter(
    (a) => a.mcpEnabled && a.name !== agentName,
  );

  // The origin this page is being served from, which is also the host the
  // OAuth flow runs against. Read from the browser rather than plumbed
  // through an env var - it keeps the snippet correct under `next dev` and on
  // preview without a second variable to hold in step.
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const serverName = `stranded-${team}`;

  return (
    <CustomerAgentShell team={team} agent={agentName}>
      <PageHeader
        eyebrow="This agent"
        title="Use it from your editor"
        description={`Put ${agent?.displayName ?? agentName} inside Claude Code, Cursor, Codex or anything else that speaks MCP, and talk to it without leaving what you are doing.`}
      />

      <PageBody width="narrow">
        {isPending && <Skeleton className="h-64 w-full" />}

        {/* The tab is only drawn when the grant is on, so this is the race
            rather than the normal case: a grant revoked while somebody had
            the page open, or a deep link into it. Said plainly, with no
            reason attached - the operator's reason is never carried to their
            customer. */}
        {!isPending && agent && !agent.mcpEnabled && (
          <EmptyState
            title="Not offered from the editor"
            message={`${teamRow?.name ?? "This operator"} has not switched on editor access for this agent. Everything still works on the web.`}
            icon={<Terminal className="h-8 w-8" />}
            action={
              <LinkButton href={customerAgentHref(team, agentName, "chat")}>Open the chat</LinkButton>
            }
          />
        )}

        {!isPending && agent?.mcpEnabled && (
          <>
            <CodingAgentSetup url={endUserMcpUrl(origin, team)} serverName={serverName} />

            <Card className="mt-6 p-5">
              <SectionHeader label="What you get" />
              <dl className="space-y-2.5">
                <ToolRow name="ask_agent">
                  Send {agent.displayName} a message and get its reply. The <em>same</em> agent
                  you talk to on this dashboard — same memory, same connected accounts, same
                  history. Not a fresh session.
                </ToolRow>
                <ToolRow name="list_agents">
                  Which agents you can reach, and what each one is for. This is how your editor
                  learns to ask for{" "}
                  <code className="font-mono text-xs text-foreground">{agentName}</code> by name.
                </ToolRow>
                <ToolRow name="get_usage">
                  How much you have used one recently — runs, errors and token counts.
                </ToolRow>
              </dl>
            </Card>

            {/* THE SENTENCE THE OLD PAGE OWED EVERYBODY. One server reaches
                one OPERATOR, not one agent, and somebody who adds it from
                two of that operator's agents would run `claude mcp add`
                twice with the same name - which REPLACES rather than adds,
                so the second looks like it did nothing. */}
            <Card className="mt-6 p-5">
              <SectionHeader label="One server per operator" />
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                This command adds <code className="font-mono text-xs">{serverName}</code>, and it
                reaches everything of {teamRow?.name ?? team}&rsquo;s that you can use — not only
                this agent.{" "}
                {alsoReachable.length > 0 ? (
                  <>
                    Right now that is also {alsoReachable.map((a) => a.displayName).join(", ")}.
                    Adding it again from one of their pages would run the same command with the
                    same name, which replaces the entry rather than making a second one — so once
                    is enough.
                  </>
                ) : (
                  <>Today this agent is the only one of theirs offered that way.</>
                )}
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                Named after the operator so your editor can tell their agents from every other
                server you have connected, and so three operators do not arrive as three
                identical <code className="font-mono text-xs">ask_agent</code> tools. Rename it if
                you like — nothing on our side reads it.
              </p>
            </Card>

            <Card className="mt-6 p-5">
              <SectionHeader label="What it can and cannot reach" />
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Connecting signs your coding agent in as you, and it reaches exactly what you
                reach on this dashboard: your own instance of this agent. It cannot read the
                operator&rsquo;s own workspace, and it cannot see any other customer. Every
                message it sends runs on the operator&rsquo;s model key, the same as a message you
                type in the chat — so a runaway loop in your editor spends their budget, and both
                of you are protected by the same per-hour ceilings.
              </p>
            </Card>
          </>
        )}
      </PageBody>
    </CustomerAgentShell>
  );
}

function ToolRow({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <dt className="font-mono text-xs font-bold text-foreground">{name}</dt>
      <dd className="min-w-0 flex-1 text-[13px] leading-relaxed text-muted-foreground">
        {children}
      </dd>
    </div>
  );
}
