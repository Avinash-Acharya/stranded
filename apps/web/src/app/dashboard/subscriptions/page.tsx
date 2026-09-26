"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarClock, ExternalLink, Receipt } from "lucide-react";
import { EndUserShell } from "@/components/app/end-user-shell";
import { EmptyState, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { LocalTime } from "@/components/app/local-time";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { agentSeed, Blobatar, teamSeed } from "@/components/ui/blobatar";
import { customerAgentHref } from "@/lib/customer-nav";
import { formatPrice, isCancellable } from "@/lib/plans";
import {
  DUE_SOON_DAYS,
  daysUntil,
  filterSubscriptions,
  sortSubscriptions,
  type SubscriptionFilter,
  type SubscriptionRow,
  type SubscriptionSort,
} from "@/lib/subscriptions";

// ONE PLACE TO SEE EVERY PLAN YOU ARE ON (22 Sep 2026).
//
// THE PROBLEM IT SOLVES IS COUNTING, NOT PAYING. Stranded is not in the money
// flow and this page does not change that: every operator takes their own
// money on their own processor, so what a customer of four operators lacks is
// not a wallet, it is an ANSWER to "what am I actually on, and what falls due
// next". Every part of that is already in our ledger - it arrives on the
// webhooks the builders configured - so the page costs one D1 read.
//
// WHY IT IS SORTABLE AND FILTERABLE AT ALL, on a list that is one or two rows
// long today. Because the failure it prevents is the one that only appears
// once the directory works: the fifteenth subscription is when a renewal date
// stops being something anybody remembers. Building the controls now costs a
// select and two pure functions; retrofitting them is a rewrite of whatever
// shape the list settled into.
//
// NO BALANCE HERE, ON PURPOSE. Runs remaining lives on the agent's own
// Billing tab because only the operator's meter knows it. Two numbers that
// look alike, from two stores, one screen, is how somebody learns to trust
// neither.

type Payload = { subscriptions?: SubscriptionRow[]; error?: string };

const SORTS: Array<{ value: SubscriptionSort; label: string }> = [
  { value: "renewal", label: "Renewal — soonest first" },
  { value: "price-high", label: "Price — highest first" },
  { value: "price-low", label: "Price — lowest first" },
  { value: "operator", label: "Operator — A to Z" },
];

const FILTERS: Array<{ value: SubscriptionFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "due-soon", label: `Due in ${DUE_SOON_DAYS} days` },
  { value: "month", label: "Monthly" },
  { value: "year", label: "Yearly" },
  { value: "once", label: "One-off" },
  { value: "attention", label: "Needs attention" },
];

export default function SubscriptionsPage() {
  const { data, isPending, error } = useQuery({
    queryKey: ["my-subscriptions"],
    queryFn: async (): Promise<SubscriptionRow[]> => {
      const res = await fetch("/api/me/subscriptions");
      const body = (await res.json()) as Payload;
      if (!res.ok || body.error) throw new Error(body.error ?? "Could not load your plans.");
      return body.subscriptions ?? [];
    },
  });

  const [sort, setSort] = useState<SubscriptionSort>("renewal");
  const [filter, setFilter] = useState<SubscriptionFilter>("all");

  // One `now` per render pass, so every row on screen is measured against the
  // same instant - a date that is "in 14 days" in the filter and "in 13" in
  // the row is the kind of drift that only ever happens to somebody else.
  const rows = useMemo(() => {
    const now = new Date();
    return sortSubscriptions(filterSubscriptions(data ?? [], filter, now), sort);
  }, [data, filter, sort]);

  const attention = (data ?? []).filter((row) => row.cancelled || row.paymentFailed).length;

  return (
    <EndUserShell>
      <PageHeader
        eyebrow="Across everything"
        title="Your plans"
        description="Every agent you pay for, what it costs, and when the current period runs out. You pay each operator directly — Stranded holds no card and cannot cancel anything for you."
      />

      <PageBody>
        {error && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
          >
            {error instanceof Error ? error.message : "Could not load your plans."}
          </p>
        )}

        {isPending && <Skeleton className="h-48 w-full" />}

        {data && data.length === 0 && (
          <EmptyState
            title="You are not on any paid plan"
            message="Agents you use for free do not appear here. When an operator charges for one and your payment arrives, its period and renewal date show up on this page."
            icon={<Receipt className="h-8 w-8" />}
            action={<LinkButton href="/dashboard">Back to your agents</LinkButton>}
          />
        )}

        {data && data.length > 0 && (
          <>
            <SectionHeader
              label="Plans"
              count={rows.length}
              action={
                attention > 0 ? (
                  <Badge tone="wait">
                    {attention} need{attention === 1 ? "s" : ""} attention
                  </Badge>
                ) : null
              }
            />

            <div className="mb-5 flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-1.5">
                {FILTERS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={filter === option.value}
                    onClick={() => setFilter(option.value)}
                    className={
                      filter === option.value
                        ? "rounded-md border border-border-strong bg-muted px-2.5 py-1 text-[12px] text-foreground"
                        : "rounded-md border border-border bg-card px-2.5 py-1 text-[12px] text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
                    }
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <Select
                className="ml-auto w-auto"
                aria-label="Sort your plans"
                value={sort}
                onChange={(event) => setSort(event.target.value as SubscriptionSort)}
              >
                {SORTS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            {rows.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border-strong bg-sunken px-4 py-6 text-center text-[13px] leading-relaxed text-muted-foreground">
                Nothing matches that filter.
              </p>
            ) : (
              <div className="grid gap-3">
                {rows.map((row) => (
                  <SubscriptionCard key={`${row.teamSlug}/${row.agentName}`} row={row} />
                ))}
              </div>
            )}

            <p className="mt-6 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
              Nothing here renews on a timer. A new period exists because your next payment
              arrived, so a date below is when the runs you have already paid for run out — and
              cancelling with an operator never takes away what you have already bought.
              Cancel takes you to that operator&apos;s own billing portal, where you sign in
              with the email you paid from.
            </p>
          </>
        )}
      </PageBody>
    </EndUserShell>
  );
}

function SubscriptionCard({ row }: { row: SubscriptionRow }) {
  const days = daysUntil(row.renewsAt, new Date());
  const overdue = days !== null && days < 0;

  return (
    <Card hover className="flex flex-wrap items-center gap-4 p-4">
      <Blobatar seed={agentSeed(row.teamSlug, row.agentName)} size={40} />

      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium text-foreground">{row.agentName}</p>
        <p className="flex items-center gap-1.5 truncate text-[12px] text-muted-foreground">
          <Blobatar seed={teamSeed(row.teamSlug)} size={14} />
          {row.teamName}
          {row.planName && <span className="text-border-strong">·</span>}
          {row.planName}
        </p>
      </div>

      <div className="min-w-[88px]">
        <p className="text-[12px] text-muted-foreground">Price</p>
        <p className="font-mono text-sm font-bold tabular-nums">
          {/* An unpriced row is a comped grant or one written before this
              operator declared any tier - said as "not priced" rather than
              drawn as free, which would be a claim about somebody else's
              terms. */}
          {row.priceAmount === null || row.currency === null
            ? "—"
            : formatPrice(row.priceAmount, row.currency)}
          {row.period === "month" && <span className="text-muted-foreground">/mo</span>}
          {row.period === "year" && <span className="text-muted-foreground">/yr</span>}
        </p>
      </div>

      <div className="min-w-[132px]">
        <p className="flex items-center gap-1 text-[12px] text-muted-foreground">
          <CalendarClock className="h-3 w-3" strokeWidth={1.5} aria-hidden />
          {overdue ? "Ran out" : "Runs out"}
        </p>
        <p className="text-sm">
          {row.renewsAt ? (
            <LocalTime value={row.renewsAt} style="date" />
          ) : (
            <span className="text-muted-foreground">Never expires</span>
          )}
        </p>
      </div>

      <div className="flex items-center gap-2">
        {row.paymentFailed && (
          <Badge tone="wait">
            <AlertTriangle className="h-3 w-3" strokeWidth={1.5} aria-hidden />
            Payment failed
          </Badge>
        )}
        {row.cancelled && <Badge tone="neutral">Cancelled</Badge>}
        {/* TWO DIFFERENT PLACES, AND THEY ARE NOT INTERCHANGEABLE.
            "Manage" is ours - what is left, what the tiers are, how to buy
            more. "Cancel" leaves the product entirely, for this operator's
            own Stripe, because the money is theirs and we hold no key to it.
            Drawn only when they have pasted a portal link: a dead "Cancel"
            is worse than none, and pointing somebody at a page that cannot
            exist is how a chargeback starts. */}
        <LinkButton
          href={customerAgentHref(row.teamSlug, row.agentName, "billing")}
          variant="outline"
          size="sm"
        >
          Manage
        </LinkButton>
        {row.portalUrl && isCancellable(row) && !row.cancelled && (
          <LinkButton
            href={row.portalUrl}
            variant="ghost"
            size="sm"
            target="_blank"
            rel="noopener noreferrer"
          >
            Cancel
            <ExternalLink className="h-3 w-3" strokeWidth={1.5} aria-hidden />
          </LinkButton>
        )}
      </div>
    </Card>
  );
}
