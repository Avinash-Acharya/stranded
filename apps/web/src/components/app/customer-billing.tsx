"use client";

import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { TopUpButton, usePlans, type PurchasablePlan, type TopUpView } from "@/components/app/top-up";
import { isLowBalance, planAllowanceLabel, planPriceLabel, type AgentPlan } from "@/lib/plans";
import { LocalTime } from "@/components/app/local-time";

// THE MONEY, AS ONE CUSTOMER SEES IT (17 Sep 2026).
//
// Lifted out of the About tab, where all of this used to live under the
// operator's marketing copy. Two things were wrong with that. About is the
// page that answers "what is this and who runs it", and a customer opening it
// to re-read a promise found a progress bar and a Pay button first; and the
// balance - the one number in this product a customer might check twice in a
// day - had no address of its own, so there was nothing to link to from the
// chat strip, from the roster, or from an email that does not exist yet.
//
// It is a component rather than a page so the pieces stay usable from both
// sides of that split: the Billing tab renders all of it, and About keeps one
// line pointing here rather than a copy of the number.
//
// NOTHING IN THIS FILE CHARGES ANYBODY. Every button is a plain link to a URL
// the operator pasted on their own Pricing tab, with a reference appended
// server-side that says who is paying. Stranded holds no key to anybody's
// processor and initiates no charge - the last thing this product does in a
// payment is hand over a link.

export type { PurchasablePlan };

/** What the meter says this customer has left. `metered: false` is a complete
 *  answer and means this agent does not charge - every other field is absent
 *  in that case, which is why they are all optional rather than defaulted to
 *  zero somewhere that would render "0 runs left" at somebody using a free
 *  agent. */
export type AllowanceView = {
  metered: boolean;
  granted?: number;
  used?: number;
  remaining?: number;
  resetsAt?: number | null;
  everGranted?: boolean;
  planNames?: string[];
  /** The last thing the processor said was a cancellation or a refund: the
   *  date is when the paid runs end, not when anything renews. */
  cancelled?: boolean;
};

export function agentAllowanceKey(team: string, agent: string) {
  return ["my-agent-allowance", team, agent] as const;
}

/** The operator's tiers, read live. See the listing page for the rule: the
 *  price is the one field never snapshotted, because a stale description is a
 *  drift warning and a stale number is something somebody acts on. One
 *  reader for the cache key, shared with the chat's top-up - see `usePlans`. */
export const useAgentPlans = usePlans;

/**
 * This person's balance, from the agent Worker (which owns the counter)
 * through this app's own route (which owns the free-tier claim and the repair
 * path). See `/api/me/allowance` for why those three steps are one request.
 *
 * `staleTime: 0` with a refetch on focus, deliberately: somebody who has just
 * paid in another tab comes back to this one, and a cached balance would
 * still say they have nothing.
 */
export function useAgentAllowance(team: string, agent: string, enabled: boolean) {
  return useQuery({
    queryKey: agentAllowanceKey(team, agent),
    queryFn: async () => {
      const res = await fetch(
        `/api/me/allowance?team=${encodeURIComponent(team)}&agent=${encodeURIComponent(agent)}`,
      );
      const body = (await res.json().catch(() => ({}))) as AllowanceView & { error?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "Could not read your balance.");
      return body;
    },
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

/** WHAT YOU HAVE LEFT.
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
 *  NO PRICE AND NO BUTTON HERE beyond the top-up. The tiers and the link that
 *  buys one are the card below, read live from the operator's own
 *  declaration - repeating a number here would be a second place for it to go
 *  stale. */
export function BalanceCard({
  allowance,
  topUp,
  plans,
}: {
  allowance: AllowanceView;
  topUp: TopUpView | null;
  /** The agent's live tiers. */
  plans?: AgentPlan[];
}) {
  if (!allowance.metered) return null;
  // A FREE TIER REFILLS ON THE CALENDAR, with no payment (lib/free-tier.ts).
  // Every sentence below used to promise a refill "when your next payment
  // goes through", which a free customer never makes (26 Sep 2026). Said when
  // nothing else this customer holds renews: a one-off pack never expires, so
  // beside one the only date that can come round is the free refill.
  const held = allowance.planNames ?? [];
  const freePlan = plans?.find((p) => p.priceAmount === 0);
  const heldFree =
    freePlan &&
    held.includes(freePlan.name) &&
    held.every((n) => n === freePlan.name || plans?.find((p) => p.name === n)?.period === "once")
      ? freePlan
      : undefined;
  const alsoPack = heldFree !== undefined && held.length > 1;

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
          ? !allowance.everGranted
            ? "Pick a plan below to start using this agent."
            : heldFree?.period === "once"
              ? "This agent will not take a turn until you add more."
              : heldFree
                ? `This agent will not take a turn until your free runs refill at the start of next ${heldFree.period}, or you add more.`
                : "This agent will not take a turn until your allowance renews or you add more. Your next payment renews it — nothing renews on its own."
          : allowance.resetsAt ? (
              heldFree ? (
                <>
                  Your free runs refill <LocalTime value={allowance.resetsAt} style="date" />.
                  {alsoPack && " The rest do not expire."}
                </>
              ) : allowance.cancelled ? (
                <>
                  Your plan is cancelled. These runs last until{" "}
                  <LocalTime value={allowance.resetsAt} style="date" />, and nothing renews.
                </>
              ) : (
                <>
                  Renews <LocalTime value={allowance.resetsAt} style="date" />, when your next
                  payment goes through.
                </>
              )
            ) : (
              "These runs do not expire."
            )}
      </p>

      {/* WHAT A RUN IS, said where the number is. Every answered message
          since 23 Sep 2026 - see the agent's `runWasBillable`. */}
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Each message this agent answers uses one run. A message that fails is not counted.
      </p>

      {allowance.planNames && allowance.planNames.length > 0 && (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          From {allowance.planNames.join(" + ")}.
        </p>
      )}

      {/* The button appears when it is useful and not before: a customer at
          90% does not need an upsell. A one-off pack stacks on top of the
          month already running rather than replacing it - the meter spends
          whichever grant expires first, so buying one never wastes what is
          already paid for. */}
      {(low || out) && topUp && (
        <div className="pt-1">
          <TopUpButton topUp={topUp} />
          {topUp.kind === "pack" && (
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              A pack adds to what you have now and never expires. Your monthly runs are always
              spent first, so nothing you have already paid for goes to waste.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

/** The operator's tiers, and the one button that leaves this product.
 *
 *  Rendered as a grid of cells divided by 1px gaps showing the background
 *  through - the same idiom the public listing uses, and with the same
 *  caveat: the column count has to follow the number of tiers or a short
 *  final row draws a filled grey block where a cell is missing. */
export function PlanTierGrid({
  plans,
  operator,
}: {
  plans: PurchasablePlan[];
  operator: string;
}) {
  const columns =
    plans.length >= 4
      ? "sm:grid-cols-2 lg:grid-cols-4"
      : plans.length === 3
        ? "sm:grid-cols-3"
        : plans.length === 2
          ? "sm:grid-cols-2"
          : "";
  return (
    <div
      className={`grid grid-cols-1 gap-px overflow-hidden rounded-md border border-border bg-border ${columns}`}
    >
      {plans.map((plan) => (
        <PlanTier key={plan.id} plan={plan} operator={operator} />
      ))}
    </div>
  );
}

/** A tier, plus the one button that leaves this product.
 *
 *  The link is whatever the operator pasted on their own Pricing tab, with a
 *  reference appended server-side saying who is paying. It is deliberately a
 *  plain link and not a form: Stranded initiates no charge, holds no key to
 *  anybody's processor, and the last thing it does in this flow is hand over
 *  a URL. `rel="noopener"` because that destination is a third party's page. */
function PlanTier({ plan, operator }: { plan: PurchasablePlan; operator: string }) {
  return (
    <div className="bg-card p-5">
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
        {plan.name}
      </p>
      <p className="mb-1 font-sans text-[22px] font-bold leading-none tracking-tight">
        {planPriceLabel(plan)}
      </p>
      <p className="text-[13px] leading-relaxed text-foreground/80">{planAllowanceLabel(plan)}</p>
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
