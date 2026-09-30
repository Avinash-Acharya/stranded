"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Info, Plus, Trash2 } from "lucide-react";
import { AgentSaveBar } from "@/components/app/agent-tab";
import { SectionHeader } from "@/components/app/app-shell";
import { ProcessorCard } from "@/components/app/processor-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import { customerAgentHref } from "@/lib/customer-nav";
import {
  MAX_GRANT_RUNS,
  MAX_PLANS_PER_AGENT,
  MAX_PLAN_BLURB,
  MAX_PLAN_NAME,
  fromMinorUnits,
  grantRunsHint,
  planAllowanceLabel,
  planPriceLabel,
  toMinorUnits,
  type AgentPlan,
  type PlanPeriod,
} from "@/lib/plans";

// WHAT THIS AGENT COSTS - a form, not an integration.
//
// The builder keeps their own payment processor and their own customer
// relationship. Nothing on this page asks for an API key, because Stranded
// never calls anybody's processor: what it collects is a DECLARATION - this
// much money buys this many runs - plus the checkout link the builder already
// has. Money in is their side. Counting the runs and stopping at zero is ours.
//
// ONE SHAPE FOR THREE THINGS. A monthly plan, a prepaid pack and a free tier
// differ here by two controls: how many runs, and whether the grant expires.
// There is no tier "type" to pick, because there is no type - see the note on
// `agent_plan` in schema.ts.

type PlanDraft = {
  id?: string;
  key: string;
  name: string;
  blurb: string;
  price: string;
  currency: string;
  grantRuns: string;
  period: PlanPeriod;
  checkoutUrl: string;
};

function draftFrom(plan: AgentPlan): PlanDraft {
  return {
    id: plan.id,
    key: plan.id,
    name: plan.name,
    blurb: plan.blurb ?? "",
    price: fromMinorUnits(plan.priceAmount, plan.currency),
    currency: plan.currency,
    grantRuns: String(plan.grantRuns),
    period: plan.period,
    checkoutUrl: plan.checkoutUrl ?? "",
  };
}

function emptyDraft(currency: string): PlanDraft {
  return {
    key: crypto.randomUUID(),
    name: "",
    blurb: "",
    price: "",
    currency,
    grantRuns: "100",
    period: "month",
    checkoutUrl: "",
  };
}

function plansQueryKey(name: string) {
  return ["agent-plans", name] as const;
}

/** The pricing tiers editor - the Pricing tab, and the pricing card in the
 *  setup chat (23 Sep 2026). Moved here from the page so both draw one form. */
export function PricingEditor({ name, canManage }: { name: string; canManage: boolean }) {
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<PlanDraft[] | null>(null);
  const [saved, setSaved] = useState(false);
  const orgSlug = authClient.useActiveOrganization().data?.slug;
  const returnUrl =
    orgSlug && typeof window !== "undefined"
      ? `${window.location.origin}${customerAgentHref(orgSlug, name, "chat")}`
      : null;

  const plansQuery = useQuery({
    queryKey: plansQueryKey(name),
    queryFn: async () => {
      const res = await fetch(`/api/team/agent/${encodeURIComponent(name)}/plans`);
      const body = (await res.json()) as { plans?: AgentPlan[]; error?: string };
      if (body.error) throw new Error(body.error);
      return body.plans ?? [];
    },
  });

  // Server state seeds the form once. Re-seeding on every refetch would take
  // the cursor out of a field somebody was still typing in.
  useEffect(() => {
    if (plansQuery.data && drafts === null) setDrafts(plansQuery.data.map(draftFrom));
  }, [plansQuery.data, drafts]);

  const save = useMutation({
    mutationFn: async (rows: PlanDraft[]) => {
      const plans = rows.map((row) => ({
        id: row.id,
        name: row.name,
        blurb: row.blurb,
        priceAmount: toMinorUnits(row.price, row.currency),
        currency: row.currency,
        grantRuns: Number(row.grantRuns),
        period: row.period,
        checkoutUrl: row.checkoutUrl.trim() || null,
      }));
      const bad = plans.find((p) => p.priceAmount === null);
      if (bad) throw new Error(`"${bad.name || "That tier"}" has a price we cannot read.`);
      const res = await fetch(`/api/team/agent/${encodeURIComponent(name)}/plans`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ plans }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        plans?: AgentPlan[];
        error?: string;
      };
      if (!res.ok || body.error) throw new Error(body.error ?? "That did not save.");
      return body.plans ?? [];
    },
    onSuccess: (plans) => {
      setDrafts(plans.map(draftFrom));
      setSaved(true);
      void queryClient.invalidateQueries({ queryKey: plansQueryKey(name) });
    },
  });

  if (plansQuery.isPending || drafts === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  function patch(key: string, changes: Partial<PlanDraft>) {
    setSaved(false);
    setDrafts((rows) => (rows ?? []).map((r) => (r.key === key ? { ...r, ...changes } : r)));
  }

  const currency = drafts[0]?.currency ?? "usd";

  return (
    <div className="space-y-6">
      {/* OUTSIDE THE FORM, deliberately. The processor card has its own text
          input for the signing secret, and an input nested in this form means
          pressing Enter in it saves the pricing tiers instead - a keystroke
          that silently does the wrong one of two adjacent jobs. */}
      <ProcessorCard canManage={canManage} returnUrl={returnUrl} />

      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(drafts);
        }}
      >
        <HowThisWorks returnUrl={returnUrl} />

        {drafts.length === 0 ? (
          <Card className="p-6">
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              No tiers yet, so this agent is free and uncounted — anyone signed in can use it as
              much as they like. Add a tier to say what it costs.
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            {drafts.map((draft, index) => (
              <TierCard
                key={draft.key}
                draft={draft}
                index={index}
                canManage={canManage}
                onChange={(changes) => patch(draft.key, changes)}
                onRemove={() => {
                  setSaved(false);
                  setDrafts((rows) => (rows ?? []).filter((r) => r.key !== draft.key));
                }}
              />
            ))}
          </div>
        )}

        {canManage && drafts.length < MAX_PLANS_PER_AGENT && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSaved(false);
              setDrafts((rows) => [...(rows ?? []), emptyDraft(currency)]);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Add a tier
          </Button>
        )}

        <AgentSaveBar
          canManage={canManage}
          saving={save.isPending}
          saved={saved}
          error={save.error ? (save.error as Error).message : null}
        />
      </form>
    </div>
  );
}

/** The honest part, kept honest. This said "what is NOT here yet is the thing
 *  that turns a payment into an allowance" until the meter shipped on
 *  17 Sep 2026; it now does, and the sentence that warned about it would be
 *  the lie it was written to prevent. What is still true and still worth
 *  saying out loud is which side of the money each party is on. */
function HowThisWorks({ returnUrl }: { returnUrl: string | null }) {
  return (
    <Card className="p-5">
      <SectionHeader label="How this works" />
      <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-muted-foreground">
        <li>
          <strong className="text-foreground">You take the money.</strong> Paste the checkout
          link from your own Stripe account. We never hold a key to it,
          never charge a card, and take no cut.
        </li>
        <li>
          <strong className="text-foreground">We add one thing to the link.</strong> A reference
          that says which of your customers is paying, so the payment can be matched back to
          them without anyone guessing from an email address.
        </li>
        {/* A customer can now start checkout from the public listing, in the
            same tab (26 Sep 2026) - without this redirect they finish on
            Stripe's own receipt with no way back to the agent they paid for. */}
        <li>
          <strong className="text-foreground">Send them back after they pay.</strong> In each
          Stripe Payment Link, open After payment, choose &ldquo;Don&rsquo;t show confirmation
          page&rdquo; and redirect to{" "}
          {returnUrl ? (
            <code className="break-all rounded bg-sunken px-1 font-mono text-[12px] text-foreground">
              {returnUrl}
            </code>
          ) : (
            "this agent's chat"
          )}
          . Their runs are waiting there.
        </li>
        <li>
          <strong className="text-foreground">We count the runs.</strong> A tier buys a number of
          runs. Monthly and yearly tiers refill when a renewal arrives; a one-off pack never
          expires. A customer who runs out is told so and the agent stops — it never runs on
          your model key unpaid.
        </li>
        <li>
          <strong className="text-foreground">A run is one answered message.</strong> Every
          customer message the agent answers uses one, whether it replied in words or used
          tools. A turn that errors is refunded.
        </li>
        <li>
          <strong className="text-foreground">A tier that costs nothing is your free plan.</strong>{" "}
          Set the price to zero and customers get those runs automatically, refilling each
          period, with no card and no checkout link.
        </li>
      </ul>
      <p className="mt-4 flex items-start gap-2 rounded-md border border-warn-line bg-warn-soft px-3 py-2 text-[13px] leading-relaxed text-warn">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          Saving your first tier switches metering on for this agent. From that moment a
          customer needs an allowance to run it — so if you want everyone to keep working for
          free, add a free tier alongside the paid ones. Removing every tier switches metering
          back off.
        </span>
      </p>
    </Card>
  );
}

function TierCard({
  draft,
  index,
  canManage,
  onChange,
  onRemove,
}: {
  draft: PlanDraft;
  index: number;
  canManage: boolean;
  onChange: (changes: Partial<PlanDraft>) => void;
  onRemove: () => void;
}) {
  const minor = toMinorUnits(draft.price, draft.currency);
  const runs = Number(draft.grantRuns);
  // The same two sentences the public page will render, built from the same
  // helpers, so what a builder reads here is literally what a stranger reads
  // there rather than a mockup of it.
  const preview =
    minor !== null && Number.isInteger(runs) && runs > 0
      ? {
          price: planPriceLabel({
            priceAmount: minor,
            currency: draft.currency,
            period: draft.period,
          } as AgentPlan),
          allowance: planAllowanceLabel({
            grantRuns: runs,
            period: draft.period,
          } as AgentPlan),
        }
      : null;

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge tone="neutral">Tier {index + 1}</Badge>
          {preview && (
            <span className="font-mono text-[12px] text-muted-foreground">
              {preview.price} · {preview.allowance}
            </span>
          )}
        </div>
        {canManage && (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 className="h-3.5 w-3.5" />
            Remove
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">
          <Input
            value={draft.name}
            disabled={!canManage}
            placeholder="Starter"
            onChange={(e) => onChange({ name: e.target.value.slice(0, MAX_PLAN_NAME) })}
          />
        </Field>

        <Field label="One-liner" hint="Optional. Sits under the name on your listing.">
          <Input
            value={draft.blurb}
            disabled={!canManage}
            placeholder="Enough for a small team"
            onChange={(e) => onChange({ blurb: e.target.value.slice(0, MAX_PLAN_BLURB) })}
          />
        </Field>

        <Field label="Price" hint="Leave it at 0 for a free tier.">
          <div className="flex gap-2">
            <Input
              value={draft.price}
              disabled={!canManage}
              inputMode="decimal"
              placeholder="0"
              onChange={(e) => onChange({ price: e.target.value })}
            />
            <Input
              value={draft.currency}
              disabled={!canManage}
              className="w-24 uppercase"
              maxLength={3}
              onChange={(e) => onChange({ currency: e.target.value.toLowerCase().slice(0, 3) })}
            />
          </div>
        </Field>

        <Field label="Runs included" hint={grantRunsHint()}>
          <Input
            value={draft.grantRuns}
            disabled={!canManage}
            inputMode="numeric"
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 7);
              onChange({ grantRuns: digits && Number(digits) > MAX_GRANT_RUNS ? String(MAX_GRANT_RUNS) : digits });
            }}
          />
        </Field>

        <Field
          label="Refills"
          hint={
            draft.period === "once"
              ? "A pack. The runs never expire and never refill."
              : minor === 0
                ? `Free runs refill at the start of every ${draft.period}, for anyone who comes back.`
                : "The runs reset when a renewal payment arrives — not on a calendar."
          }
        >
          <Select
            value={draft.period}
            disabled={!canManage}
            onChange={(e) => onChange({ period: e.target.value as PlanPeriod })}
          >
            <option value="month">Every month</option>
            <option value="year">Every year</option>
            <option value="once">Never — one-off pack</option>
          </Select>
        </Field>

        <Field
          label="Checkout link"
          hint={
            minor === 0
              ? "Free tiers do not need one."
              : "A Stripe Payment Link from your own account — the page that actually takes the money."
          }
        >
          <Input
            value={draft.checkoutUrl}
            disabled={!canManage || minor === 0}
            placeholder="https://buy.stripe.com/..."
            onChange={(e) => onChange({ checkoutUrl: e.target.value })}
          />
        </Field>
      </div>
    </Card>
  );
}
