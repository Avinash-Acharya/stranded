"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, ExternalLink, Receipt, Terminal } from "lucide-react";
import { CustomerAgentShell } from "@/components/app/customer-agent-shell";
import { AgentChangeHistory } from "@/components/app/agent-change-notice";
import { PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MY_AGENTS_QUERY_KEY, fetchMyAgents } from "@/lib/my-agents-client";
import { agentListingHref, customerAgentHref } from "@/lib/customer-nav";

// WHO YOU ARE BUYING FROM, AND WHAT THEY SAID IT WOULD DO.
//
// Every word on this page is the operator's own listing copy - the same
// sentences a stranger reads on the public page before deciding to try it.
// That is the point of having it here: the promise you signed up on should
// still be readable from inside the thing, months later, without going back
// out to a marketing page and hoping it has not quietly changed.
//
// It is also where the honest caveats live, because they are about the
// RELATIONSHIP rather than about any one screen: the operator - not Stranded -
// is who you go to when the agent is wrong, and it is their payment provider,
// not ours, that takes the money.
//
// THE MONEY MOVED OUT (17 Sep 2026). This page used to carry the balance, the
// tiers and the Pay button as well, which made three unrelated jobs out of
// one tab: what this agent is, what it costs, and how much of it you have
// left. Somebody opening About to re-read a promise met a progress bar first,
// and the balance - the one number here that changes daily - had no address
// of its own to link to. It is the Billing tab now, and what is left here is
// one line pointing at it rather than a second copy of a live number.

export default function CustomerAgentAboutPage() {
  const params = useParams<{ team: string; agent: string }>();
  const team = params.team;
  const agentName = params.agent;

  const { data: teams, isPending } = useQuery({
    queryKey: MY_AGENTS_QUERY_KEY,
    queryFn: fetchMyAgents,
  });
  const teamRow = teams?.find((t) => t.slug === team);
  const agent = teamRow?.agents.find((a) => a.name === agentName);

  return (
    <CustomerAgentShell team={team} agent={agentName}>
      <PageHeader
        eyebrow={teamRow ? `Run by ${teamRow.name}` : "This agent"}
        title="About"
        description="What this agent is for, who runs it, and what they say it costs."
        action={
          <LinkButton href={agentListingHref(team, agentName)} variant="outline" size="sm">
            <ExternalLink className="h-3.5 w-3.5" />
            Public page
          </LinkButton>
        }
      />

      <PageBody width="narrow">
        {isPending && <Skeleton className="h-48 w-full" />}

        {!isPending && !agent && (
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            This agent is no longer available from this operator.
          </p>
        )}

        {agent && (
          <div className="space-y-6">
            <Card className="space-y-4 p-6">
              <SectionHeader
                label="What it does"
                action={agent.category ? <Badge tone="neutral">{agent.category}</Badge> : null}
              />
              <p className="text-sm leading-relaxed text-foreground/80">
                {agent.description ?? agent.purpose ?? "Its operator has not described it yet."}
              </p>
              {agent.description && agent.purpose && (
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  {agent.purpose}
                </p>
              )}
            </Card>

            {/* THE COST, IN ONE LINE AND A LINK. What the operator says is
                still here - it is listing copy, and this is the page that
                holds their words. The live numbers are not: a balance and a
                price rendered in two places is a price that goes stale in
                one of them, and this is the copy that would lose. */}
            <Card className="space-y-3 p-6">
              <SectionHeader
                label="What it costs"
                action={
                  <Badge tone={agent.metered ? "info" : "neutral"}>
                    {agent.metered ? "Charges" : "Free"}
                  </Badge>
                }
              />
              <p className="text-sm leading-relaxed text-foreground/80">
                {agent.pricingNote ??
                  (agent.metered
                    ? "Its operator has listed their tiers on the Billing tab."
                    : "Its operator does not charge for this agent.")}
              </p>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                You pay {teamRow?.name ?? "its operator"} through their own payment provider.
                Stranded never sees your card, takes no cut, and cannot refund you — that is
                theirs to do.
              </p>
              {agent.metered && (
                <div>
                  <LinkButton
                    href={customerAgentHref(team, agentName, "billing")}
                    variant="outline"
                    size="sm"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    Your balance and tiers
                  </LinkButton>
                </div>
              )}
            </Card>

            <Card className="space-y-3 p-6">
              <SectionHeader
                label="From your editor"
                action={
                  <Badge tone={agent.mcpEnabled ? "ok" : "neutral"} dot={agent.mcpEnabled}>
                    {agent.mcpEnabled ? "Offered" : "Not offered"}
                  </Badge>
                }
              />
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                {agent.mcpEnabled
                  ? "This operator offers this agent over MCP, so your coding agent can ask it things directly. The endpoint and the snippet are on your Developer page."
                  : "This operator has not switched on editor access for this agent. It is theirs to enable — every run from an editor spends their model credits."}
              </p>
              {agent.mcpEnabled && (
                <div>
                  <LinkButton href="/dashboard/developer" variant="outline" size="sm">
                    <Terminal className="h-3.5 w-3.5" />
                    Developer page
                  </LinkButton>
                </div>
              )}
            </Card>

            {/* WHAT THIS OPERATOR OFFERS, STATED EITHER WAY (17 Sep 2026).
                The sidebar deliberately does not draw a row for a feature an
                operator has not granted - a nav row leading to "not offered"
                is an upsell aimed at somebody who cannot act on it. But a
                page that explains the relationship is a different place from
                a navigation rail, and "this operator does not offer customer
                schedules" is a fact about the arrangement rather than a
                control begging to be clicked. So it is said here, once,
                where somebody is already reading about who they are buying
                from - and the row above says the same for editor access. */}
            <Card className="space-y-3 p-6">
              <SectionHeader
                label="Schedules of your own"
                action={
                  <Badge tone={agent.schedulesEnabled ? "ok" : "neutral"} dot={agent.schedulesEnabled}>
                    {agent.schedulesEnabled ? "Offered" : "Not offered"}
                  </Badge>
                }
              />
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                {agent.schedulesEnabled
                  ? "This operator lets you give this agent standing work — a message it sends itself every morning, on your copy, with the accounts you connected. Nobody else sees it, not even them."
                  : "This operator has not switched on customer schedules for this agent. It is theirs to enable — every unattended run spends their model credits."}
              </p>
              {agent.schedulesEnabled && (
                <div>
                  <LinkButton
                    href={customerAgentHref(team, agentName, "schedule")}
                    variant="outline"
                    size="sm"
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    Your schedules
                  </LinkButton>
                </div>
              )}
            </Card>

            {/* Both halves said here for the same reason the card above says
                them: this page explains the arrangement, and a paperclip
                that is simply absent from the composer leaves somebody
                wondering whether they are missing a button. No link - unlike
                schedules there is nowhere to go, the control is the
                composer. */}
            <Card className="space-y-3 p-6">
              <SectionHeader
                label="Sending pictures"
                action={
                  <Badge tone={agent.uploadsEnabled ? "ok" : "neutral"} dot={agent.uploadsEnabled}>
                    {agent.uploadsEnabled ? "Offered" : "Not offered"}
                  </Badge>
                }
              />
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                {agent.uploadsEnabled
                  ? "You can attach an image to a message — a screenshot, a photo of a document, a chart. Pictures are shrunk in your own browser before they are sent, and they live in this conversation only."
                  : "This agent takes words, not pictures. Whether it can read an image depends on the model its operator chose, so it is theirs to switch on."}
              </p>
            </Card>

            {/* The permanent record behind the dismissible strip on the
                conversation. Same rows, `seen` ignored - "has this agent
                changed since I signed up?" has to stay answerable after
                somebody has clicked the X. */}
            <Card className="space-y-3 p-6">
              <AgentChangeHistory team={team} agent={agentName} />
            </Card>

            <Card className="space-y-3 p-6">
              <SectionHeader label="Who runs it" />
              <p className="text-sm leading-relaxed text-foreground/80">
                {teamRow?.name ?? team}
              </p>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                This agent is run by its own operator, not by Stranded. We host it, hold your
                sign-in and your connected accounts, and keep them out of the operator&rsquo;s
                reach — but what the agent does, and what it says, is theirs. They are who to ask
                when it is wrong.
              </p>
            </Card>
          </div>
        )}
      </PageBody>
    </CustomerAgentShell>
  );
}
