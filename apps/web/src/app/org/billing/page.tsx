"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AppShell, EmptyState, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { LocalTime } from "@/components/app/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SkeletonRows } from "@/components/ui/skeleton";

// THE BUILDER'S OWN BILL (21 Sep 2026) - Layer 1.
//
// NOT the customers page under an agent, which is the other direction: who is
// paying the BUILDER. This one is what Stranded charges THEM, and the two
// must never be merged however similar the tables look.
//
// WHAT THIS PAGE IS ACTUALLY FOR is answering "why is that the number",
// which is why the wallet's movements are on it rather than behind a link. A
// balance nobody can itemise is the same complaint the customers page makes
// about a bill nobody can itemise, pointed the other way.

type WalletEntry = {
  id: string;
  amountCents: number;
  kind: string;
  note: string | null;
  occurredAt: string | null;
};

type BillingResponse = {
  wallet: { balanceCents: number; toppedUpCents: number; spentCents: number };
  currentMonth: { month: string; runs: number; builderRuns: number; activeEndUsers: number } | null;
  currentCharge: { totalCents: number; endUserCents: number; runCents: number; billableRuns: number } | null;
  usageError: string | null;
  price: string;
  topupAvailable: boolean;
  entries: WalletEntry[];
  error?: string;
};

/** Cents to "$12.34". Never a float anywhere but here, and here only to be
 *  read by a person. */
function money(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

const TOPUP_CHOICES = [1000, 2500, 5000];

const KIND_LABEL: Record<string, string> = {
  topup: "Top-up",
  charge: "Monthly charge",
  adjustment: "Adjustment",
  refund: "Refund",
};

function BillingInner() {
  const params = useSearchParams();
  const justPaid = params.get("topup") === "done";
  const [starting, setStarting] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data, isPending, refetch } = useQuery<BillingResponse>({
    queryKey: ["team-billing"],
    queryFn: async () => {
      const res = await fetch("/api/team/billing");
      if (!res.ok) throw new Error((await res.json<{ error?: string }>()).error ?? "Failed");
      return res.json();
    },
  });

  async function topUp(amountCents: number) {
    setStarting(amountCents);
    setError(null);
    try {
      const res = await fetch("/api/team/billing/topup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amountCents }),
      });
      const body = await res.json<{ checkoutUrl?: string; error?: string }>();
      if (!res.ok || !body.checkoutUrl) {
        setError(body.error ?? "Could not start checkout.");
        return;
      }
      // Dodo's hosted page. We never see a card - see lib/dodo.ts.
      window.location.href = body.checkoutUrl;
    } catch {
      setError("Could not reach the payment provider.");
    } finally {
      setStarting(null);
    }
  }

  const balance = data?.wallet.balanceCents ?? 0;
  // THE GATE, SHOWN. The agent Worker makes this same comparison on every
  // turn against a mirrored copy of the balance, so a builder whose agents
  // have stopped answering can see why here rather than guessing. Computed
  // rather than fetched: both numbers are already on this response, and a
  // third field saying what they add up to is a field that can disagree.
  const paused = (data?.currentCharge?.totalCents ?? 0) > balance;

  return (
    <PageBody width="narrow">
      <PageHeader
        eyebrow="Team"
        title="Billing"
        description={data?.price ?? "What Stranded charges this team."}
      />

      {justPaid && (
        <Card className="mb-5 p-4">
          <p className="text-[13px]">
            Thanks — your payment is on its way. The balance updates as soon as the payment
            provider confirms it, usually within a few seconds.{" "}
            <button type="button" className="underline" onClick={() => refetch()}>
              Check again
            </button>
          </p>
        </Card>
      )}

      {isPending ? (
        <SkeletonRows />
      ) : (
        <>
          <Card className="mb-5 p-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[12px] text-muted-foreground">Balance</p>
                <p className="mt-1 font-mono text-[28px] font-semibold leading-none">
                  {money(balance)}
                </p>
              </div>
              {/* A negative balance is shown rather than hidden. It means work
                  ran that the wallet could not cover, which is something the
                  builder should see before we do anything about it. */}
              {paused ? (
                <Badge tone="wait">Agents paused</Badge>
              ) : (
                balance < 0 && <Badge tone="wait">Below zero</Badge>
              )}
            </div>
            {data?.topupAvailable ? (
              <div className="mt-5 flex flex-wrap gap-2">
                {TOPUP_CHOICES.map((amount) => (
                  <Button
                    key={amount}
                    variant={amount === TOPUP_CHOICES[0] ? "default" : "outline"}
                    disabled={starting !== null}
                    onClick={() => topUp(amount)}
                  >
                    {starting === amount ? "Starting…" : `Add ${money(amount)}`}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-[13px] text-muted-foreground">
                Top-ups aren&apos;t switched on yet. Nothing is being charged in the meantime.
              </p>
            )}
            {paused && (
              <p className="mt-3 text-[13px] text-err">
                This month has used more than the balance covers, so runs are paused. Topping
                up starts them again straight away.
              </p>
            )}
            {error && <p className="mt-3 text-[13px] text-err">{error}</p>}
          </Card>

          <SectionHeader label="This month so far" />
          <Card className="mb-5 p-5">
            {data?.usageError ? (
              <p className="text-[13px] text-muted-foreground">
                Couldn&apos;t read this month&apos;s usage. Your balance and history above are
                still accurate.
              </p>
            ) : data?.currentMonth && data.currentCharge ? (
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[13px] sm:grid-cols-3">
                <div>
                  <dt className="text-muted-foreground">Active customers</dt>
                  <dd className="mt-0.5 font-mono">{data.currentMonth.activeEndUsers}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Runs</dt>
                  <dd className="mt-0.5 font-mono">{data.currentMonth.runs.toLocaleString()}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Of those, your own</dt>
                  <dd className="mt-0.5 font-mono">
                    {data.currentMonth.builderRuns.toLocaleString()}
                  </dd>
                </div>
                <div className="col-span-2 border-t pt-3 sm:col-span-3">
                  <dt className="text-muted-foreground">Running total</dt>
                  <dd className="mt-0.5 font-mono text-[16px]">
                    {money(data.currentCharge.totalCents)}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-[13px] text-muted-foreground">Nothing used yet this month.</p>
            )}
            {/* Said plainly because the alternative is a builder watching a
                number climb and wondering when it lands. */}
            <p className="mt-4 text-[12px] text-muted-foreground">
              The month is charged once it ends. Nothing above has been taken yet.
            </p>
          </Card>

          <SectionHeader label="History" count={data?.entries.length} />
          {data && data.entries.length > 0 ? (
            <Card className="divide-y p-0">
              {data.entries.map((entry) => (
                <div key={entry.id} className="flex items-baseline justify-between gap-4 p-4">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium">
                      {KIND_LABEL[entry.kind] ?? entry.kind}
                    </p>
                    {entry.note && (
                      <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                        {entry.note}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-[13px]">{money(entry.amountCents)}</p>
                    {entry.occurredAt && (
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        <LocalTime value={entry.occurredAt} />
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </Card>
          ) : (
            <EmptyState title="Nothing yet" message="Top-ups and monthly charges show up here." />
          )}
        </>
      )}
    </PageBody>
  );
}

export default function BillingPage() {
  return (
    <AppShell>
      {/* `useSearchParams` forces a Suspense boundary, and putting it here
          rather than in the layout keeps that cost on the one page that reads
          a query parameter - the same reasoning AppShell's own `agent` prop
          comment gives for not reading them itself. */}
      <Suspense fallback={<PageBody width="narrow"><SkeletonRows /></PageBody>}>
        <BillingInner />
      </Suspense>
    </AppShell>
  );
}
