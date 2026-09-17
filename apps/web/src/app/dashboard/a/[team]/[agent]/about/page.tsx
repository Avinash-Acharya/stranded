"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Terminal } from "lucide-react";
import { CustomerAgentShell } from "@/components/app/customer-agent-shell";
import { PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MY_AGENTS_QUERY_KEY, fetchMyAgents } from "@/lib/my-agents-client";
import { agentListingHref } from "@/lib/customer-nav";
import { planAllowanceLabel, planPriceLabel, type AgentPlan } from "@/lib/plans";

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
// THE PRICE IS THE ONE THING READ LIVE. Everything else on this page comes
// from the operator's listing, which is a snapshot on purpose. A price is not
// copy - a stale one is a number somebody acts on - so the tiers are fetched
// fresh, and the link that buys one is built on the server so that the
// reference identifying this customer never has to be handed to the browser
// on its own.

/** A tier as this customer sees it: the operator's declaration, plus the link
 *  that buys it, already carrying the reference that says who is paying. */
type PurchasablePlan = AgentPlan & { checkoutHref: string | null };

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

  const { data: plans } = useQuery({
    queryKey: ["my-agent-plans", team, agentName],
    queryFn: async () => {
      const res = await fetch(
        `/api/me/plans?team=${encodeURIComponent(team)}&agent=${encodeURIComponent(agentName)}`,
      );
      const body = (await res.json().catch(() => ({}))) as {
        plans?: PurchasablePlan[];
        error?: string;
      };
      if (!res.ok || body.error) throw new Error(body.error ?? "Could not read the pricing.");
      return body.plans ?? [];
    },
    // A pricing read failing must not take the rest of the page with it: what
    // this card falls back to is the operator's own sentence about cost, which
    // is what was here before tiers existed at all.
    retry: false,
  });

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

            <Card className="space-y-4 p-6">
              <SectionHeader label="What it costs" />
              {plans && plans.length > 0 ? (
                <>
                  <div className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-2">
                    {plans.map((plan) => (
                      <PlanTier
                        key={plan.id}
                        plan={plan}
                        operator={teamRow?.name ?? "its operator"}
                      />
                    ))}
                  </div>
                  {agent.pricingNote && (
                    <p className="text-[13px] leading-relaxed text-muted-foreground">
                      {agent.pricingNote}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm leading-relaxed text-foreground/80">
                  {agent.pricingNote ?? "Its operator has not said."}
                </p>
              )}
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                You pay {teamRow?.name ?? "its operator"} through their own payment provider.
                Stranded never sees your card, takes no cut, and cannot refund you — that is
                theirs to do.
              </p>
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

/** A tier, plus the one button that leaves this product.
 *
 *  The link is whatever the operator pasted on their own Pricing tab, with a
 *  reference appended server-side saying who is paying. It is deliberately a
 *  plain link and not a form: Stranded initiates no charge, holds no key to
 *  anybody's processor, and the last thing it does in this flow is hand over a
 *  URL. `rel="noopener"` because that destination is a third party's page. */
function PlanTier({ plan, operator }: { plan: PurchasablePlan; operator: string }) {
  return (
    <div className="bg-card p-5">
      <p className="mb-1 font-mono text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
        {plan.name}
      </p>
      <p className="mb-1 font-sans text-[22px] font-bold leading-none tracking-tight">
        {planPriceLabel(plan)}
      </p>
      <p className="text-[13px] leading-relaxed text-foreground/80">
        {planAllowanceLabel(plan)}
      </p>
      {plan.blurb && (
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{plan.blurb}</p>
      )}
      {plan.checkoutHref && (
        <div className="mt-4">
          <LinkButton
            href={plan.checkoutHref}
            target="_blank"
            rel="noopener noreferrer"
            variant="outline"
            size="sm"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Pay {operator}
          </LinkButton>
        </div>
      )}
    </div>
  );
}
