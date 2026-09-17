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
import {
  isLowBalance,
  planAllowanceLabel,
  planPriceLabel,
  type AgentPlan,
} from "@/lib/plans";
import { TopUpButton, useTopUp, type TopUpView } from "@/components/app/top-up";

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

/** What the meter says this customer has left. `metered: false` is a complete
 *  answer and means this agent does not charge - every other field is absent
 *  in that case, which is why they are all optional here rather than
 *  defaulted to zero somewhere that would render "0 runs left" at somebody
 *  using a free agent. */
type AllowanceView = {
  metered: boolean;
  granted?: number;
  used?: number;
  remaining?: number;
  resetsAt?: number | null;
  everGranted?: boolean;
  planNames?: string[];
};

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

  // The balance, read from the agent Worker (which owns the counter) through
  // this app's own route (which owns the free-tier claim and the repair
  // path). See /api/me/allowance for why those three steps are one request.
  //
  // `staleTime: 0` and a refetch on focus, deliberately: somebody who just
  // paid in another tab comes back to this one, and a cached balance would
  // still say they have nothing.
  const { data: allowance } = useQuery({
    queryKey: ["my-agent-allowance", team, agentName],
    queryFn: async () => {
      const res = await fetch(
        `/api/me/allowance?team=${encodeURIComponent(team)}&agent=${encodeURIComponent(agentName)}`,
      );
      const body = (await res.json().catch(() => ({}))) as AllowanceView & { error?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "Could not read your balance.");
      return body;
    },
    // Only for an agent that charges - the roster read above already says
    // whether it does, so a free agent costs nothing here.
    enabled: agent?.metered === true,
    staleTime: 0,
    refetchOnWindowFocus: true,
    // Same reasoning as the pricing read above: this card disappearing is a
    // better failure than the page not rendering.
    retry: false,
  });

  // Offered on this page whenever the balance is low OR gone - unlike the
  // chat strip, which stays out of the way at zero because the agent's own
  // refusal already says it. This is the page somebody lands on to fix it, so
  // here the out-of-runs case is exactly when the button matters most.
  const lowOrOut =
    allowance?.metered === true &&
    typeof allowance.remaining === "number" &&
    typeof allowance.granted === "number" &&
    (allowance.remaining === 0 || isLowBalance(allowance.remaining, allowance.granted));
  const topUp = useTopUp(team, agentName, lowOrOut);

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

            {allowance && <Balance allowance={allowance} topUp={topUp} />}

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

/** WHAT YOU HAVE LEFT (17 Sep 2026).
 *
 *  `metered: false` renders NOTHING, and that is the whole reason this
 *  component owns the decision rather than the page: an agent whose operator
 *  has declared no price has no balance, and inventing "unlimited" for it
 *  would be a promise that breaks the day they add a tier.
 *
 *  THE BAR FILLS WITH WHAT IS LEFT, not with what is spent. A progress bar
 *  that fills up as you approach a wall reads as achievement; the thing being
 *  shown here is a reserve running down, so it empties. Warm colour under a
 *  fifth remaining, because that is the point at which somebody should have
 *  time to act rather than discover it mid-conversation.
 *
 *  NO PRICE AND NO BUTTON HERE. The tiers and the link that buys one are the
 *  next card down, read live from the operator's own declaration - repeating
 *  a number here would be a second place for it to go stale. */
function Balance({ allowance, topUp }: { allowance: AllowanceView; topUp: TopUpView | null }) {
  if (!allowance.metered) return null;

  const granted = allowance.granted ?? 0;
  const used = allowance.used ?? 0;
  const remaining = allowance.remaining ?? 0;
  const pct = granted > 0 ? Math.round((remaining / granted) * 100) : 0;
  const out = remaining === 0;
  const low = isLowBalance(remaining, granted);

  return (
    <Card className="space-y-4 p-6">
      <SectionHeader
        label="What you have left"
        action={
          <Badge tone={out ? "err" : low ? "wait" : "ok"} dot={!out}>
            {out ? "None left" : `${remaining} left`}
          </Badge>
        }
      />

      {granted > 0 ? (
        <>
          <p className="font-sans text-[22px] font-bold leading-none tracking-tight tabular-nums">
            {used} of {granted} runs used
          </p>
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-sunken"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Runs remaining"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none ${
                out ? "bg-err" : low ? "bg-warn" : "bg-ok"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </>
      ) : (
        <p className="font-sans text-[22px] font-bold leading-none tracking-tight">
          {/* Told apart deliberately. "Your month ran out" is a renewal
              prompt; "you have not started" is a pricing page. A zero on its
              own cannot say which, which is why the meter carries the
              difference all the way up here. */}
          {allowance.everGranted ? "Your allowance is used up" : "No plan yet"}
        </p>
      )}

      <p className="text-[13px] leading-relaxed text-muted-foreground">
        {out
          ? allowance.everGranted
            ? "This agent will not take a turn until your allowance renews or you add more. Your next payment renews it — nothing renews on its own."
            : "Pick a plan below to start using this agent."
          : allowance.resetsAt
            ? `Renews ${new Date(allowance.resetsAt).toLocaleDateString(undefined, {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}, when your next payment goes through.`
            : "These runs do not expire."}
      </p>

      {allowance.planNames && allowance.planNames.length > 0 && (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          From {allowance.planNames.join(" + ")}.
        </p>
      )}

      {/* SLICE 4. The button appears when it is useful and not before: a
          customer at 90% does not need an upsell on the page they came to
          read the operator's description on. A one-off pack stacks on top of
          the month already running rather than replacing it - the meter
          spends whichever grant expires first, so buying one never wastes
          what is already paid for. */}
      {(low || out) && topUp && (
        <div className="pt-1">
          <TopUpButton topUp={topUp} />
          {topUp.kind === "pack" && (
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              A pack adds to what you have now and never expires. Your monthly runs are
              always spent first, so nothing you have already paid for goes to waste.
            </p>
          )}
        </div>
      )}
    </Card>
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
