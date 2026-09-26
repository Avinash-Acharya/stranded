"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTopUp } from "@/components/app/top-up";
import { CustomerAgentShell } from "@/components/app/customer-agent-shell";
import { PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { ExternalLink } from "lucide-react";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BalanceCard,
  PlanTierGrid,
  useAgentAllowance,
  useAgentPlans,
} from "@/components/app/customer-billing";
import { MY_AGENTS_QUERY_KEY, fetchMyAgents } from "@/lib/my-agents-client";
import { customerAgentHref } from "@/lib/customer-nav";
import { isCancellable, isLowBalance } from "@/lib/plans";

// WHAT YOU HAVE LEFT, WHAT IT COSTS, AND WHO GETS PAID (17 Sep 2026).
//
// Split out of the About tab, which had grown into three unrelated jobs: what
// this agent is, what it costs, and how much of it you have left. The first
// is something a customer reads once; the last is something they may check
// twice in a day, and it had no address of its own to be linked to.
//
// THE TAB EXISTS ONLY WHEN THE AGENT CHARGES. `metered` is the operator's
// declaration that at least one tier exists, and an agent with none has no
// balance, no tier to buy and nothing to renew - a Billing row on it would be
// a bill nobody is sending. A direct visit in that case goes to About, which
// still carries the operator's own sentence about cost.
//
// STRANDED IS NOT IN THE MONEY FLOW, and the page says so in English rather
// than only in a comment. Every button here is a link to the operator's own
// checkout; we hold no key to their processor, take no cut, and cannot refund
// anybody.

export default function CustomerAgentBillingPage() {
  const params = useParams<{ team: string; agent: string }>();
  const team = params.team;
  const agentName = params.agent;
  const router = useRouter();

  const { data: teams, isPending } = useQuery({
    queryKey: MY_AGENTS_QUERY_KEY,
    queryFn: fetchMyAgents,
  });
  const teamRow = teams?.find((t) => t.slug === team);
  const agent = teamRow?.agents.find((a) => a.name === agentName);
  const operator = teamRow?.name ?? "its operator";

  // Only once the roster has answered - see the Schedule tab for why an
  // `undefined` must not redirect.
  const notCharged = !isPending && agent !== undefined && !agent.metered;
  useEffect(() => {
    if (notCharged) router.replace(customerAgentHref(team, agentName, "about"));
  }, [notCharged, router, team, agentName]);

  const { data: pricing } = useAgentPlans(team, agentName);
  const plans = pricing?.plans;
  const portalUrl = pricing?.portalUrl ?? null;
  const freePlan = plans?.find((p) => p.priceAmount === 0);
  const { data: allowance } = useAgentAllowance(team, agentName, agent?.metered === true);

  // Offered here whenever the balance is low OR gone - unlike the chat strip,
  // which stays out of the way at zero because the agent's own refusal
  // already says it. This is the page somebody lands on to fix it, so the
  // out-of-runs case is exactly when the button matters most.
  const lowOrOut =
    allowance?.metered === true &&
    typeof allowance.remaining === "number" &&
    typeof allowance.granted === "number" &&
    (allowance.remaining === 0 || isLowBalance(allowance.remaining, allowance.granted));
  const topUp = useTopUp(team, agentName, lowOrOut);

  return (
    <CustomerAgentShell team={team} agent={agentName}>
      <PageHeader
        eyebrow={teamRow ? `You pay ${teamRow.name}` : "This agent"}
        title="Billing"
        description="What you have left on this agent, what the next period costs, and who takes the money."
      />

      <PageBody width="narrow">
        {isPending && <Skeleton className="h-48 w-full" />}

        {!isPending && !agent && (
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            This agent is no longer available from this operator.
          </p>
        )}

        {agent?.metered && (
          <div className="space-y-6">
            {allowance ? <BalanceCard allowance={allowance} topUp={topUp} plans={plans} /> : (
              <Skeleton className="h-40 w-full" />
            )}

            <Card className="space-y-4 p-6">
              <SectionHeader label="What it costs" />
              {plans && plans.length > 0 ? (
                <>
                  <PlanTierGrid plans={plans} operator={operator} />
                  {agent.pricingNote && (
                    <p className="text-[13px] leading-relaxed text-muted-foreground">
                      {agent.pricingNote}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm leading-relaxed text-foreground/80">
                  {/* The roster says this agent charges but the live read
                      came back with nothing - a tier removed a second ago, or
                      a failed request. The operator's own sentence is the
                      honest fallback, and is what this card showed before
                      tiers existed at all. */}
                  {agent.pricingNote ?? "Its operator has not listed their tiers."}
                </p>
              )}
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                You pay {operator} through their own payment provider. Stranded never sees your
                card, takes no cut, and cannot refund you — that is theirs to do.
              </p>
            </Card>

            {/* CANCELLING IS SOMEWHERE WE POINT, NOT SOMETHING WE DO.
                Drawn only when this operator has pasted their portal link:
                a Cancel button that leads nowhere is worse than none, and
                the next place a customer looks is their bank. Its own card
                rather than a line in the one below, because somebody who
                came here to leave should not have to read about periods to
                find the way out. */}
            {portalUrl && plans?.some(isCancellable) && (
              <Card className="space-y-3 p-6">
                <SectionHeader label="Cancel or change your card" icon={ExternalLink} />
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  {operator} handles this on their own billing portal — sign in there with the
                  email you paid from. Cancelling stops the next payment; the runs you have
                  already bought stay until they run out.
                </p>
                <div>
                  <LinkButton
                    href={portalUrl}
                    variant="outline"
                    size="sm"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open {operator}&apos;s billing portal
                    <ExternalLink className="h-3 w-3" strokeWidth={1.5} aria-hidden />
                  </LinkButton>
                </div>
              </Card>
            )}

            <Card className="space-y-3 p-6">
              <SectionHeader label="How a period works" />
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                A plan gives you a number of runs. Nothing renews on a timer — a new period
                exists because your next payment arrived, so if you cancel with {operator}, what
                you have already paid for stays until it runs out. A one-off pack never expires,
                and your monthly runs are always spent before it.
                {freePlan && freePlan.period !== "once" &&
                  ` The free plan is the exception: it refills at the start of every ${freePlan.period} without a payment.`}
              </p>
            </Card>
          </div>
        )}
      </PageBody>
    </CustomerAgentShell>
  );
}
