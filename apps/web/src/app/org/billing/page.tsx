"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AppShell, EmptyState, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { LocalTime } from "@/components/app/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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

type AutoTopup = {
  thresholdCents: number;
  amountCents: number;
  /** False while the mandate is still unapproved - see the route. */
  active: boolean;
  lastError: string | null;
  /** A recharge started and not credited yet - see lib/billing.ts. */
  pendingSince: string | null;
};

type BillingResponse = {
  wallet: { balanceCents: number; toppedUpCents: number; spentCents: number };
  autoTopup: AutoTopup | null;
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
/** The band `/api/team/billing/topup` enforces. */
const TOPUP_MIN_DOLLARS = 5;
const TOPUP_MAX_DOLLARS = 500;

/** What "recharge me" means unless the builder says otherwise: keep $10 of
 *  headroom, add $25 when it runs out. Both inside the band the route
 *  enforces, and the amount is deliberately more than double the threshold so
 *  one recharge clears the trigger with room to spare. */
const AUTO_THRESHOLD_CENTS = 1000;
const AUTO_AMOUNT_CENTS = 2500;

const KIND_LABEL: Record<string, string> = {
  topup: "Top-up",
  charge: "Monthly charge",
  adjustment: "Adjustment",
  refund: "Refund",
};

function BillingInner() {
  const params = useSearchParams();
  const justPaid = params.get("topup") === "done";
  // Dodo appends `status` to the return URL; a failed checkout came back here
  // saying "being switched on" until 25 Sep 2026.
  const payFailed = ["failed", "cancelled", "expired"].includes(params.get("status") ?? "");
  const justArmed = params.get("auto") === "armed";
  const [starting, setStarting] = useState<number | null>(null);
  const [arming, setArming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawn, setWithdrawn] = useState<string | null>(null);

  const { data, isPending, isError, error: loadError, refetch } = useQuery<BillingResponse>({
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
      const body = await res.json<{ checkoutUrl?: string | null; error?: string }>();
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

  async function armAuto() {
    setArming(true);
    setError(null);
    try {
      const res = await fetch("/api/team/billing/auto-topup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          thresholdCents: AUTO_THRESHOLD_CENTS,
          amountCents: AUTO_AMOUNT_CENTS,
        }),
      });
      const body = await res.json<{ checkoutUrl?: string | null; error?: string }>();
      if (!res.ok) {
        setError(body.error ?? "Could not switch that on.");
        return;
      }
      // A null URL means the mandate already exists and only the numbers
      // changed - no reason to send anybody back through a payment page.
      if (body.checkoutUrl) window.location.href = body.checkoutUrl;
      else await refetch();
    } catch {
      setError("Could not reach the payment provider.");
    } finally {
      setArming(false);
    }
  }

  // Refunds unspent top-ups to the card and switches auto top-up off first,
  // so the wallet is not refilled behind the builder's back. See lib/withdraw.ts.
  async function withdrawAll() {
    setWithdrawing(true);
    setError(null);
    setWithdrawn(null);
    try {
      const res = await fetch("/api/team/billing/withdraw", { method: "POST" });
      const body = await res.json<{ refundedCents?: number; keptCents?: number; error?: string }>();
      if (!res.ok) {
        setError(body.error ?? "Could not withdraw.");
        return;
      }
      setWithdrawn(
        body.refundedCents
          ? `${money(body.refundedCents)} is on its way back to your card. Auto top-up is off.`
          : "Nothing to withdraw: only whole top-ups from the last 30 days that this month has not used can go back to the card.",
      );
      await refetch();
    } catch {
      setError("Could not reach the payment provider.");
    } finally {
      setWithdrawing(false);
    }
  }

  async function disarmAuto() {
    setArming(true);
    setError(null);
    try {
      await fetch("/api/team/billing/auto-topup", { method: "DELETE" });
      await refetch();
    } catch {
      setError("Could not switch that off.");
    } finally {
      setArming(false);
    }
  }

  const balance = data?.wallet.balanceCents ?? 0;
  const auto = data?.autoTopup ?? null;

  // A failed arming checkout leaves a row with no mandate behind, which would
  // draw "Waiting" and "Turn off" under a banner saying "try again below".
  // Only an unconfirmed row: a live mandate is never removed by a URL.
  const deadArming = justArmed && payFailed && auto !== null && !auto.active;
  useEffect(() => {
    if (deadArming) void disarmAuto();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadArming]);
  // THE GATE, SHOWN. The agent Worker makes this same comparison on every
  // turn against a mirrored copy of the balance, so a builder whose agents
  // have stopped answering can see why here rather than guessing. Computed
  // rather than fetched: both numbers are already on this response, and a
  // third field saying what they add up to is a field that can disagree.
  const paused = (data?.currentCharge?.totalCents ?? 0) > balance;

  return (
    <PageBody width="narrow">
      <PageHeader
        eyebrow="Org"
        title="Billing"
        description={data?.price ?? "What Stranded charges this team."}
      />

      {(justArmed || justPaid) && payFailed && (
        <Card className="mb-5 p-4">
          <p className="text-[13px] text-err">The payment didn&apos;t go through. Nothing changed - try again below.</p>
        </Card>
      )}

      {justArmed && !payFailed && (
        <Card className="mb-5 p-4">
          <p className="text-[13px]">
            Automatic recharge is being switched on. It shows as active here once the payment
            provider confirms your authorization.{" "}
            <button type="button" className="underline" onClick={() => refetch()}>
              Check again
            </button>
          </p>
        </Card>
      )}

      {justPaid && !payFailed && (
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
      ) : isError ? (
        // Never a $0.00 on a failed read: a builder told "$0" by a page that
        // simply could not load reads it as their money being gone.
        <Card className="mb-5 p-4">
          <p className="text-[13px] text-err">
            Couldn&apos;t load this org&apos;s billing ({loadError.message}).{" "}
            <button type="button" className="underline" onClick={() => refetch()}>
              Try again
            </button>
          </p>
        </Card>
      ) : (
        <>
          <Card className="mb-5 p-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[12px] text-muted-foreground">Stranded wallet</p>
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
            <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
              A prepaid balance for Stranded&apos;s own bill. Your agents draw on it; it never
              goes to anyone else. When it runs out, your agents pause.
            </p>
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
                <form
                  className="flex items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const dollars = Number(custom);
                    if (!(dollars >= TOPUP_MIN_DOLLARS && dollars <= TOPUP_MAX_DOLLARS)) {
                      setError(`Enter an amount from $${TOPUP_MIN_DOLLARS} to $${TOPUP_MAX_DOLLARS}.`);
                      return;
                    }
                    void topUp(Math.round(dollars * 100));
                  }}
                >
                  <label className="sr-only" htmlFor="topup-custom">
                    Other amount in dollars
                  </label>
                  <Input
                    id="topup-custom"
                    type="number"
                    inputMode="decimal"
                    min={TOPUP_MIN_DOLLARS}
                    max={TOPUP_MAX_DOLLARS}
                    step="0.01"
                    placeholder="Other amount"
                    value={custom}
                    onChange={(event) => setCustom(event.target.value)}
                    className="w-36"
                  />
                  <Button type="submit" variant="outline" disabled={starting !== null || custom === ""}>
                    Add
                  </Button>
                </form>
              </div>
            ) : (
              <p className="mt-4 text-[13px] text-muted-foreground">
                Top-ups aren&apos;t switched on yet. Nothing is being charged in the meantime.
              </p>
            )}
            {data?.topupAvailable && balance > 0 && (
              <button
                type="button"
                className="mt-4 text-[13px] text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-50"
                disabled={withdrawing}
                onClick={() => void withdrawAll()}
              >
                {withdrawing ? "Withdrawing…" : "Withdraw unused balance"}
              </button>
            )}
            {withdrawn && <p className="mt-2 text-[13px] text-muted-foreground">{withdrawn}</p>}
            {paused && (
              <p className="mt-3 text-[13px] text-err">
                This month has used more than the balance covers, so runs are paused. Topping
                up starts them again straight away.
              </p>
            )}
            {error && <p className="mt-3 text-[13px] text-err">{error}</p>}
          </Card>

          {/* AUTOMATIC RECHARGE. Sits directly under the balance because it
              is the answer to the question the balance raises, and because a
              builder who has just seen "Agents paused" should not have to go
              looking for the thing that stops it happening again. */}
          {data?.topupAvailable && (
            <Card className="mb-5 p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-md">
                  <p className="text-[13px] font-medium">Recharge automatically</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                    {auto ? (
                      <>
                        Add {money(auto.amountCents)} whenever less than {money(auto.thresholdCents)}{" "}
                        is left. You authorized this on the payment provider&rsquo;s own page;
                        switching it off here stops us charging, and revoking it with them
                        removes the authorization entirely.
                      </>
                    ) : (
                      <>
                        Without this, a balance that runs out mid-month stops every agent you
                        run — and your own customers are the ones who notice. You approve the
                        card once on the payment provider&rsquo;s page; nothing is charged until
                        a recharge actually happens.
                      </>
                    )}
                  </p>
                  {auto?.pendingSince && (
                    <p className="mt-2 text-[13px] text-muted-foreground">
                      A {money(auto.amountCents)} recharge started{" "}
                      <LocalTime value={auto.pendingSince} />. Banks in India hold a
                      card mandate charge for 48 hours before taking it, so it can take up to
                      two days to reach your balance. Top up by hand or turn this off before
                      then and it is refunded when it lands.
                    </p>
                  )}
                  {auto?.lastError && (
                    <p className="mt-2 text-[13px] text-err">
                      The last recharge did not go through. Check the card with your payment
                      provider — we will try again tomorrow.
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {auto && (
                    <Badge tone={auto.active ? "ok" : "wait"} dot={auto.active}>
                      {auto.active ? "On" : "Waiting"}
                    </Badge>
                  )}
                  <Button
                    variant={auto ? "outline" : "default"}
                    disabled={arming}
                    onClick={() => (auto ? disarmAuto() : armAuto())}
                  >
                    {arming ? "Working…" : auto ? "Turn off" : "Turn on"}
                  </Button>
                </div>
              </div>
            </Card>
          )}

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
