"use client";

import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Gauge } from "lucide-react";
import { LinkButton } from "@/components/ui/button";
import { customerAgentHref } from "@/lib/customer-nav";
import { topUpLabel, topUpOffer, type AgentPlan } from "@/lib/plans";

// THE TOP-UP (17 Sep 2026, slice 4). What a customer is shown when their runs
// are nearly gone, and the one button that does something about it.
//
// WHAT "AUTO TOP-UP" CAN AND CANNOT MEAN HERE, because the gap between those
// two is the whole design and a future reader will otherwise assume this is
// half-finished.
//
// It cannot mean charging somebody's card when they hit zero. Stranded holds
// no API key for any processor and initiates no payment - inbound webhooks
// only (CLAUDE.md). That is not a missing feature to be added later; it is
// the constraint the entire billing design is built on, and the day it
// changes is the day an India-based entity starts acting as a payment
// aggregator, which is the thing this product is structured to avoid.
//
// So what is automatic is everything except the card:
//
//   - The OFFER finds itself. A `once` tier is a pack that never expires, so
//     the meter already spends the monthly allowance first and falls through
//     to the pack with no configuration and no special case. A builder
//     creates a pack; the fall-through is free.
//   - The MOMENT finds itself. The agent broadcasts what is left at the start
//     of every metered turn, so this appears while somebody still has runs
//     rather than after they are stranded mid-question.
//   - The PRICE is read live, so a builder changing what a pack costs changes
//     this button without touching anything.
//
// What stays manual is one click through to the operator's own checkout. That
// is the correct amount of manual: it is the operator's money, their
// processor and their relationship, and a product that could take a
// customer's money without them pressing anything is a product that needs a
// payments licence.

export type TopUpView = {
  href: string;
  label: string;
  kind: "pack" | "subscription";
};

/** A tier as this customer sees it: the operator's declaration, plus the link
 *  that buys it, already carrying the reference identifying the payer. */
export type PurchasablePlan = AgentPlan & { checkoutHref: string | null };

/**
 * The offer for this agent, or null if there is nothing to offer.
 *
 * `enabled` exists so the pricing read only happens for somebody who is
 * actually running low. On the chat page that is the difference between one
 * extra request per conversation and one extra request per conversation that
 * is nearly out - and the second number is very close to zero.
 */
/**
 * The operator's tiers, read live, as `{ plans, portalUrl }`. The ONE reader
 * of this cache key: a second one here cached the bare array under the same
 * key, and whichever page loaded second read the other's shape - the
 * customer's Billing page crashed on `e.filter is not a function`
 * (25 Sep 2026). customer-billing.tsx re-exports it as `useAgentPlans`.
 */
export function usePlans(team: string, agent: string, enabled = true) {
  return useQuery({
    queryKey: ["my-agent-plans", team, agent],
    queryFn: async () => {
      const res = await fetch(
        `/api/me/plans?team=${encodeURIComponent(team)}&agent=${encodeURIComponent(agent)}`,
      );
      const body = (await res.json().catch(() => ({}))) as {
        plans?: PurchasablePlan[];
        portalUrl?: string | null;
        error?: string;
      };
      if (!res.ok || body.error) throw new Error(body.error ?? "Could not read the pricing.");
      return { plans: body.plans ?? [], portalUrl: body.portalUrl ?? null };
    },
    enabled,
    // A pricing read failing must not take the rest of the page with it.
    retry: false,
  });
}

export function useTopUp(team: string, agent: string, enabled: boolean): TopUpView | null {
  const data = usePlans(team, agent, enabled).data?.plans;
  if (!data) return null;
  const offer = topUpOffer(data);
  if (!offer) return null;
  // The href already carries the reference that says who is paying, appended
  // server-side - see /api/me/plans for why the raw id never reaches the
  // browser on its own.
  const purchasable = data.find((plan) => plan.id === offer.plan.id);
  if (!purchasable?.checkoutHref) return null;
  return { href: purchasable.checkoutHref, label: topUpLabel(offer), kind: offer.kind };
}

/** The one button. A plain link to the operator's own checkout, opened in a
 *  new tab so somebody mid-conversation does not lose the conversation, and
 *  `rel="noopener"` because that destination is a third party's page. */
export function TopUpButton({
  topUp,
  size = "sm",
}: {
  topUp: TopUpView;
  size?: "sm" | "default";
}) {
  return (
    <LinkButton href={topUp.href} target="_blank" rel="noopener noreferrer" size={size}>
      <ExternalLink className="h-3.5 w-3.5" />
      {topUp.label}
    </LinkButton>
  );
}

/**
 * The strip above a conversation when the runs are nearly gone.
 *
 * ONLY WHILE THERE ARE RUNS LEFT. At zero the agent refuses in the
 * conversation itself, in its own words, and a banner repeating that above
 * the transcript would be the same sentence twice on the one screen where
 * space is scarcest. The out-of-runs case belongs to the reply, not here.
 *
 * NOT DISMISSIBLE. A dismissed warning about a balance that keeps falling is
 * a warning that was shown once, at the least useful moment, and then never
 * again - and this one goes away on its own the second a payment lands.
 */
export function LowBalanceStrip({
  remaining,
  team,
  agent,
  topUp,
}: {
  remaining: number;
  team: string;
  agent: string;
  topUp: TopUpView | null;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warn-line bg-warn-soft px-4 py-3">
      <p className="flex items-start gap-2 text-[13px] leading-relaxed text-warn">
        <Gauge className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          {remaining === 1 ? "One run left" : `${remaining} runs left`} on your plan for this
          agent. It stops answering at zero.
        </span>
      </p>
      {topUp ? (
        <TopUpButton topUp={topUp} />
      ) : (
        // No pack, no paid tier, or a pricing read that failed. Still says
        // where to look rather than leaving a warning with no way out of it.
        <LinkButton href={customerAgentHref(team, agent, "about")} variant="outline" size="sm">
          See plans
        </LinkButton>
      )}
    </div>
  );
}
