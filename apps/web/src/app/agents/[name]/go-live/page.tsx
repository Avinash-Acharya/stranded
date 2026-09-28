"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Lock } from "lucide-react";
import type { CheckoutBreakdownData, CheckoutEvent } from "dodopayments-checkout";
import { authClient } from "@/lib/auth-client";
import { agentTabHref } from "@/lib/agent-nav";
import { PRICE_PER_ACTIVE_END_USER_CENTS } from "@/lib/pricing";
import { TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";
import { Blobatar, agentSeed } from "@/components/ui/blobatar";
import { LinkButton } from "@/components/ui/button";
import { SkeletonLines } from "@/components/ui/skeleton";
import { SuccessTick } from "@/components/ui/success-tick";
import { SharePanel } from "@/components/app/share-agent";
import { ThemeToggleIcon } from "@/components/app/theme-toggle";
import { openGoLiveOnArrival } from "@/components/app/go-live-banner";
import { cn } from "@/lib/utils";

// GO LIVE IS WHERE STRANDED IS PAID (owner, 28 Sep 2026). It was a wall at
// the end of the setup chat - a card saying "Add $20" that sent the builder
// off to Dodo's hosted page. Now the builder finishes setup, checks the
// listing, pricing and a test on the dashboard, presses Go live, and lands
// HERE: a checkout page with the order on the left and Dodo's own payment
// form embedded inline on the right (their Checkout SDK, so the card still
// only ever reaches Dodo). Paying publishes the agent and this page turns
// into the share screen.
//
// The listing route is the gate, not this page: a first publish answers 402
// until the team is funded, so this page just asks to publish and draws a
// checkout when told to. A team already funded goes straight to live.
//
// Dodo redirects this whole tab to the return URL (`status`, `subscription_id`
// on it) when the payment completes, same as the hosted page did, so a
// reload mid-confirm resumes confirming instead of asking to pay again.

/** The first top-up and the auto top-up it arms - the Billing page's defaults. */
const AMOUNT_CENTS = 2000;
const THRESHOLD_CENTS = 500;
/** Dodo's `status` on the return URL for a payment that did not happen. */
const PAYMENT_FAILED = new Set(["failed", "cancelled", "expired"]);

type Phase =
  | { kind: "loading" }
  | { kind: "checkout"; url: string }
  | { kind: "confirming" }
  | { kind: "publishing" }
  | { kind: "live" }
  | { kind: "blocked"; error: string; checklist?: boolean };

const usd = (cents: number, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);

export default function GoLivePage() {
  const { name } = useParams<{ name: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: session, isPending } = authClient.useSession();
  const { data: org } = authClient.useActiveOrganization();
  const agents = useQuery({ queryKey: TEAM_AGENTS_QUERY_KEY, queryFn: fetchTeamAgents, enabled: !!session });
  const displayName = agents.data?.find((a) => a.name === name)?.displayName || name;

  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  // This visit came back from a completed Dodo payment.
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frameReady, setFrameReady] = useState(false);
  const [breakdown, setBreakdown] = useState<CheckoutBreakdownData | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!isPending && !session) router.replace("/login");
  }, [isPending, session, router]);

  async function publish(subscriptionId?: string) {
    setPhase({ kind: "publishing" });
    const res = await fetch(`/api/team/agent/${encodeURIComponent(name)}/listing`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ published: true, subscriptionId }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => ({}))) as { error?: string; needsPayment?: boolean } | undefined;
    if (res?.status === 402 && body?.needsPayment) return startCheckout();
    if (!res?.ok || body?.error) {
      const error = res?.status === 403 ? "Only an owner or admin can take an agent live." : body?.error ?? "Could not go live. Try again.";
      // The copy gate names what is missing, and each item is a row on the
      // go-live checklist, so that is where the way back leads.
      return setPhase({ kind: "blocked", error, checklist: res?.status === 400 });
    }
    const clean = new URL(window.location.href);
    clean.search = "";
    window.history.replaceState(null, "", clean);
    void queryClient.invalidateQueries({ queryKey: ["agent-listing", name] });
    setPhase({ kind: "live" });
  }

  async function startCheckout() {
    setFrameReady(false);
    setBreakdown(null);
    const res = await fetch("/api/team/billing/auto-topup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        thresholdCents: THRESHOLD_CENTS,
        amountCents: AMOUNT_CENTS,
        chargeNow: true,
        goLiveAgent: name,
        // The frame's theme is fixed on the session; the SDK's own option is
        // ignored for session checkouts (checked 28 Sep 2026).
        theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
      }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => ({}))) as { checkoutUrl?: string | null; error?: string } | undefined;
    if (!res?.ok || body?.error || !body?.checkoutUrl) {
      return setPhase({ kind: "blocked", error: body?.error ?? "Could not open the checkout. Try again." });
    }
    setPhase({ kind: "checkout", url: body.checkoutUrl });
  }

  // Once per visit: a return from Dodo confirms and publishes; anything else
  // asks to publish, which either goes live or asks for the payment.
  useEffect(() => {
    if (!session || started.current) return;
    started.current = true;
    const url = new URL(window.location.href);
    const status = url.searchParams.get("status");
    const subscriptionId = url.searchParams.get("subscription_id");
    const succeeded = status !== null && !PAYMENT_FAILED.has(status);
    if (status && !succeeded) {
      setError("The payment didn't go through. Try again.");
      url.search = "";
      window.history.replaceState(null, "", url);
    }
    void (async () => {
      if (!succeeded || !subscriptionId) return publish();
      setPaid(true);
      setPhase({ kind: "confirming" });
      // Dodo is asked directly (the webhook trails the redirect). This also
      // arms the mandate the moment Dodo reports it active.
      for (let i = 0; i < 20; i++) {
        const res = await fetch("/api/team/billing/auto-topup", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ subscriptionId }),
        }).catch(() => null);
        const b = (await res?.json().catch(() => null)) as { paid?: boolean } | null;
        if (b?.paid) return publish(subscriptionId);
        await new Promise((r) => setTimeout(r, 1500));
      }
      setPhase({ kind: "blocked", error: "Dodo hasn't confirmed the payment yet. Refresh this page in a minute." });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  // Dodo's form, inline. Loaded on demand: the SDK touches `window`.
  const checkoutUrl = phase.kind === "checkout" ? phase.url : null;
  useEffect(() => {
    if (!checkoutUrl) return;
    let closed = false;
    let close = () => {};
    void import("dodopayments-checkout").then(({ DodoPayments }) => {
      if (closed) return;
      DodoPayments.Initialize({
        mode: checkoutUrl.includes("test.checkout") ? "test" : "live",
        displayType: "inline",
        onEvent: (event: CheckoutEvent) => {
          const message = (event.data as { message?: unknown } | undefined)?.message;
          // `form_ready` does not always arrive (session checkouts, 28 Sep
          // 2026); any sign of life from the frame ends the placeholder.
          if (["checkout.opened", "checkout.form_ready", "checkout.breakdown"].includes(event.event_type)) setFrameReady(true);
          if (event.event_type === "checkout.breakdown") setBreakdown((message ?? null) as CheckoutBreakdownData | null);
          if (event.event_type === "checkout.error") setError(typeof message === "string" ? message : "Something went wrong in the checkout. Try again.");
          // A session lasts 24 hours; one left open that long gets a fresh one.
          if (event.event_type === "checkout.link_expired") void startCheckout();
        },
      });
      DodoPayments.Checkout.open({
        checkoutUrl,
        elementId: "dodo-inline-checkout",
        options: { showTimer: false, payButtonText: "Pay and go live" },
      });
      close = () => DodoPayments.Checkout.close();
    });
    return () => {
      closed = true;
      close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutUrl]);

  const slug = org?.slug ?? "";
  const pagePath = `/${encodeURIComponent(slug)}/${encodeURIComponent(name)}`;
  // Dodo prices in the buyer's currency (an Indian card sees rupees plus
  // GST), so every figure in the table comes from its breakdown; before the
  // first one arrives, the USD price stands in.
  const tax = breakdown?.tax;
  const currency = breakdown?.currency ?? "USD";
  const subtotal = usd(breakdown?.subTotal ?? AMOUNT_CENTS, currency);
  const total = usd(
    breakdown?.finalTotal ?? breakdown?.total ?? AMOUNT_CENTS,
    breakdown?.finalTotal != null ? breakdown.finalTotalCurrency ?? currency : currency,
  );

  let panel: ReactNode;
  if (phase.kind === "checkout") {
    panel = (
      <>
        {error && <Alert text={error} />}
        {!frameReady && <SkeletonLines lines={6} className="mt-6" />}
        {/* Rounded because the frame's own page colour is Dodo's and cannot be
            themed (white, or #121212 in dark): on light it disappears into the
            card, on dark it reads as an inset panel rather than a hard box. */}
        <div id="dodo-inline-checkout" className="mt-4 overflow-hidden rounded-lg" />
      </>
    );
  } else if (phase.kind === "live") {
    panel = (
      <div className="motion-safe:animate-[fade-up_300ms_ease-out]">
        <SuccessTick size={48} />
        <h1 className="mt-5 text-[22px] font-semibold tracking-tight">{displayName} is live</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
          {paid ? `Payment received - ${usd(AMOUNT_CENTS)} is in your Stranded wallet. ` : ""}
          It is listed in the directory and its page is public. Your customers come from you - post the link
          where they already are. This is the card they will see.
        </p>
        {slug && (
          <div className="mt-6">
            <SharePanel
              url={`${window.location.origin}${pagePath}`}
              text={`I built ${displayName} - try it here:`}
              imageSrc={`${pagePath}/opengraph-image/card`}
            />
          </div>
        )}
        <LinkButton href={agentTabHref(name)} variant="outline" className="mt-6 w-full justify-center">
          Go to the dashboard
        </LinkButton>
      </div>
    );
  } else if (phase.kind === "blocked") {
    panel = (
      <>
        <h1 className="text-[18px] font-semibold tracking-tight">{displayName} is not live yet</h1>
        <Alert text={phase.error} />
        <div className="mt-5 flex flex-wrap gap-2">
          {phase.checklist && (
            <LinkButton href={agentTabHref(name)} onClick={() => openGoLiveOnArrival(name)}>
              Open the checklist
            </LinkButton>
          )}
          <LinkButton href={agentTabHref(name)} variant="outline">
            Back to the dashboard
          </LinkButton>
        </div>
      </>
    );
  } else {
    const text =
      phase.kind === "confirming"
        ? "Confirming your payment…"
        : phase.kind === "publishing"
          ? `Taking ${displayName} live…`
          : "One moment…";
    panel = (
      <p role="status" className="flex items-center gap-2.5 text-[14px] text-muted-foreground">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-foreground" aria-hidden />
        {text}
      </p>
    );
  }

  const header = (
    <div className="flex items-center justify-between gap-3">
      <Link
        href={agentTabHref(name)}
        className="group flex items-center gap-2 text-foreground"
        aria-label={`Back to ${displayName}`}
      >
        <ArrowLeft className="h-4 w-4 text-muted-foreground transition-transform group-hover:-translate-x-0.5" />
        <Image src="/logo.svg" alt="" width={22} height={22} className="dark:invert" />
        <span className="text-[14px] font-semibold tracking-tight">Stranded</span>
        {checkoutUrl?.includes("test.checkout") && (
          <span className="rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-medium text-warn">Test mode</span>
        )}
      </Link>
      <ThemeToggleIcon />
    </div>
  );

  // The order sits beside the form only while there is a form. Confirming,
  // the receipt and every refusal are one column: a summary still saying
  // "tax calculated from your country" beside "you're live" is stale.
  if (phase.kind !== "checkout") {
    return (
      <div className="min-h-dvh bg-[var(--page-bg)] px-5 py-8 sm:px-10">
        <div className="mx-auto max-w-md">
          {header}
          <div className="mt-16 rounded-lg bg-card p-6 shadow-raise">{panel}</div>
        </div>
        <style>{FADE_UP}</style>
      </div>
    );
  }

  const perCustomer = usd(PRICE_PER_ACTIVE_END_USER_CENTS).replace(/\.00$/, "");
  return (
    <div className="min-h-dvh bg-[var(--page-bg)] lg:grid lg:grid-cols-2">
      {/* THE ORDER. Right-aligned against the seam on a wide screen, the way
          every hosted checkout lays it out, so the eye goes summary -> form. */}
      <section className="px-5 pb-10 pt-8 sm:px-10 lg:py-14 lg:pr-16">
        <div className="mx-auto max-w-md lg:ml-auto lg:mr-0">
          {header}
          <p className="mt-10 text-[14px] text-muted-foreground">Go live with {displayName}</p>
          <p className="mt-1 text-[36px] font-semibold leading-tight tracking-tight tabular-nums">{total}</p>
          <p className="text-[14px] text-muted-foreground">
            Adds {usd(AMOUNT_CENTS)} to your Stranded wallet, for all your agents
          </p>

          <div className="mt-8 flex items-center gap-3">
            <Blobatar seed={agentSeed(slug, name)} size={40} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium">{displayName}</p>
              {slug && (
                <p className="truncate font-mono text-[12px] text-muted-foreground">stranded.page{pagePath}</p>
              )}
            </div>
            <span className="hidden shrink-0 text-[12px] text-muted-foreground sm:block">Goes live on payment</span>
          </div>

          <dl className="mt-6 divide-y divide-border border-y border-border text-[14px]">
            <Row label="Wallet credit" note={`${usd(AMOUNT_CENTS)}, spent only once customers turn up`} value={subtotal} />
            <Row
              label="Tax"
              value={tax != null ? usd(tax, currency) : "Calculated from your country"}
              muted={tax == null}
            />
            <Row label="Total due today" value={total} strong />
          </dl>

          <h3 className="mt-8 text-[13px] font-medium">How the wallet works</h3>
          <ul className="mt-3 space-y-2.5 text-[13px] leading-relaxed text-muted-foreground">
            {[
              `Nothing is spent until your customers turn up. Then it's ${perCustomer} per active customer a month.`,
              `When it drops below ${usd(THRESHOLD_CENTS).replace(/\.00$/, "")}, it tops up ${usd(AMOUNT_CENTS).replace(/\.00$/, "")} on this card. Change or turn that off in Billing.`,
              "Not needed? Withdraw it within 30 days, before a customer uses it.",
            ].map((line) => (
              <li key={line} className="flex gap-2.5">
                <Check className="mt-[3px] h-3.5 w-3.5 shrink-0 text-ok" strokeWidth={2.5} />
                {line}
              </li>
            ))}
          </ul>

          <p className="mt-10 flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <Lock className="h-3 w-3" />
            Payments by Dodo Payments. Stranded never sees your card.
          </p>
          <p className="mt-1.5 text-[12px] text-muted-foreground">
            <Link href="/terms" className="underline-offset-2 hover:underline">
              Terms
            </Link>
            <span className="mx-1.5">·</span>
            <Link href="/privacy" className="underline-offset-2 hover:underline">
              Privacy
            </Link>
          </p>
        </div>
      </section>

      <section className="border-t border-border bg-card px-5 py-10 sm:px-10 lg:border-l lg:border-t-0 lg:py-14 lg:pl-16 lg:shadow-raise">
        <div className="mx-auto max-w-md lg:ml-0 lg:mt-[4.5rem]">{panel}</div>
      </section>
      <style>{FADE_UP}</style>
    </div>
  );
}

const FADE_UP = `@keyframes fade-up{0%{opacity:0;transform:translateY(8px)}100%{opacity:1;transform:none}}`;

function Row({
  label,
  note,
  value,
  muted,
  strong,
}: {
  label: string;
  note?: string;
  value: string;
  muted?: boolean;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3">
      <dt className={cn(strong && "font-medium")}>
        {label}
        {note && <span className="block text-[12px] text-muted-foreground">{note}</span>}
      </dt>
      <dd className={cn("text-right tabular-nums", muted && "text-[13px] text-muted-foreground", strong && "font-medium")}>
        {value}
      </dd>
    </div>
  );
}

function Alert({ text }: { text: string }) {
  return (
    <p role="alert" className="mt-4 rounded-md bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
      {text}
    </p>
  );
}
