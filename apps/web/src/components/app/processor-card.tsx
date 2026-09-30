"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, ChevronDown, Copy, ExternalLink, Link2, Plug, RefreshCw } from "lucide-react";
import { SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { LocalTime } from "@/components/app/local-time";

// CONNECTING A PAYMENT PROCESSOR, WHICH IS TWO STRINGS SWAPPED ONCE.
//
// We generate a URL; they paste it into Stripe; Stripe shows them a signing
// secret; they paste that back. There is no OAuth, no API key and no
// "Connect with Stripe" button, because there is nothing for us to call - the
// whole relationship is events arriving in one direction.
//
// THE URL IS SHOWN IN FULL EXACTLY ONCE. Its second half is a secret stored
// only as a hash, so it genuinely cannot be shown again, and the card says so
// at the moment it matters rather than after somebody has closed the page.

type Endpoint = {
  id: string;
  provider: string;
  url: string;
  hasSigningSecret: boolean;
  portalUrl: string | null;
  lastEventAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
};

type Unmatched = {
  id: string;
  eventType: string;
  payerEmail: string | null;
  amount: number | null;
  currency: string | null;
  receivedAt: number | string;
};

type ProcessorResponse = { endpoint: Endpoint | null; unmatched: Unmatched[]; error?: string };

const QUERY_KEY = ["team-processor"] as const;

/** The events the webhook route acts on. One list, read by both the short
 *  checklist and the full guide, so the two cannot disagree. */
const STRIPE_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "invoice.paid",
  "invoice.payment_failed",
  "customer.subscription.deleted",
  "charge.refunded",
  "charge.dispute.created",
];

export function ProcessorCard({ canManage, returnUrl }: { canManage: boolean; returnUrl: string | null }) {
  const queryClient = useQueryClient();
  const [freshUrl, setFreshUrl] = useState<string | null>(null);
  const [secret, setSecret] = useState("");
  const [portal, setPortal] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);

  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async (): Promise<ProcessorResponse> => {
      const res = await fetch("/api/team/processor");
      const body = (await res.json()) as ProcessorResponse;
      if (body.error) throw new Error(body.error);
      return body;
    },
  });

  const act = useMutation({
    mutationFn: async (input: {
      action: "create" | "secret" | "portal";
      signingSecret?: string;
      portalUrl?: string;
    }) => {
      const res = await fetch("/api/team/processor", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      const body = (await res.json().catch(() => ({}))) as {
        endpoint?: Endpoint & { fullUrl?: string };
        error?: string;
      };
      if (!res.ok || body.error) throw new Error(body.error ?? "That did not work.");
      return body;
    },
    onSuccess: (body) => {
      if (body.endpoint?.fullUrl) setFreshUrl(body.endpoint.fullUrl);
      setSecret("");
      // Back to "whatever the server now holds", so the box stops being a
      // local draft the moment it has been saved.
      setPortal(null);
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  if (query.isPending) return <Skeleton className="h-52 w-full" />;

  const endpoint = query.data?.endpoint ?? null;
  const unmatched = query.data?.unmatched ?? [];
  const live = Boolean(endpoint?.hasSigningSecret && endpoint?.lastEventAt);

  return (
    <Card className="p-5">
      <SectionHeader
        label="Your payment processor"
        action={
          <Badge tone={live ? "ok" : endpoint ? "wait" : "neutral"} dot={live}>
            {live
              ? "Receiving"
              : endpoint?.hasSigningSecret
                ? "Ready - no payment yet"
                : endpoint
                  ? "Needs the signing secret"
                  : "Not connected"}
          </Badge>
        }
      />

      {/* STRIPE'S OWN WORDMARK, IN STRIPE'S OWN BLURPLE (22 Sep 2026). The
          card names one processor and only one, so the name is drawn the way
          its owner draws it rather than set in our typeface - a builder
          scanning this page for "where do I plug my payments in" finds a mark
          they already recognise before they read a word. It is the official
          small wordmark asset, unmodified and on no background of ours, which
          is what Stripe's brand terms ask for; blurple therefore arrives in
          the image and NOT as a fifth hue in the token system (CLAUDE.md:
          four hues, `--accent` plus ok/warn/err). Nothing else on this page
          borrows the colour. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logos/stripe.png"
        alt="Stripe"
        width={72}
        height={30}
        className="mt-3 h-[30px] w-auto"
      />

      <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
        Stripe is the one processor Stranded reads. It tells us when somebody pays you, so we
        can give them the runs they bought. We never call Stripe back, hold no key to your
        account, and cannot move your money — this is a one-way message from them to us.
      </p>
      {/* One endpoint per ORG, drawn on every agent's Pricing tab (25 Sep
          2026). Said, because a second agent's builder otherwise reads it as
          this agent's and may make a new URL, breaking the first agent's. */}
      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
        One endpoint for every agent in this org. Each tier&apos;s own checkout link says
        which agent it pays for.
      </p>

      <StripeGuide returnUrl={returnUrl} />

      {!endpoint && (
        <div className="mt-4">
          <Button
            type="button"
            disabled={!canManage || act.isPending}
            onClick={() => act.mutate({ action: "create" })}
          >
            <Link2 className="h-3.5 w-3.5" />
            Create the endpoint
          </Button>
        </div>
      )}

      {freshUrl && (
        <div className="mt-4 rounded-md border border-warn-line bg-warn-soft p-4">
          <p className="mb-2 flex items-start gap-2 text-[13px] leading-relaxed text-warn">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              Copy this now — it is the only time it can be shown. Half of it is a secret we
              only keep a fingerprint of, so we genuinely cannot print it again. Lose it and
              you make a new one.
            </span>
          </p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-sunken px-3 py-2 font-mono text-[12px]">
              {freshUrl}
            </code>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(freshUrl).then(() => setCopied(true));
              }}
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      )}

      {endpoint && (
        <div className="mt-4 space-y-4">
          {!freshUrl && (
            <p className="font-mono text-[12px] text-muted-foreground">{endpoint.url}</p>
          )}

          <Steps hasSecret={endpoint.hasSigningSecret} hasPortal={Boolean(endpoint.portalUrl)} />

          <Field
            label="Signing secret"
            hint={
              endpoint.hasSigningSecret
                ? "Saved. Paste a new one here if you roll it at Stripe."
                : "Stripe shows this when you add the endpoint — it starts with whsec_."
            }
          >
            <div className="flex gap-2">
              <Input
                value={secret}
                type="password"
                disabled={!canManage || act.isPending}
                placeholder="whsec_..."
                onChange={(e) => setSecret(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                disabled={!canManage || !secret.trim() || act.isPending}
                onClick={() => act.mutate({ action: "secret", signingSecret: secret })}
              >
                Save
              </Button>
            </div>
          </Field>

          {/* WHERE A CUSTOMER GOES TO CANCEL (22 Sep 2026).
              Optional in the schema and effectively required in practice:
              without it the only exit a customer can find is their bank, and
              a chargeback costs this builder the money and the fee. The
              third step above says so. */}
          <Field
            label="Customer portal link"
            hint="Stripe → Settings → Billing → Customer portal → share a link. Your customers use it to cancel, change card, or get an invoice — we cannot do any of that for them."
          >
            <div className="flex gap-2">
              <Input
                value={portal ?? endpoint.portalUrl ?? ""}
                type="url"
                inputMode="url"
                disabled={!canManage || act.isPending}
                placeholder="https://billing.stripe.com/p/login/..."
                onChange={(e) => setPortal(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                disabled={!canManage || portal === null || act.isPending}
                onClick={() => act.mutate({ action: "portal", portalUrl: portal ?? "" })}
              >
                Save
              </Button>
            </div>
          </Field>

          {!endpoint.portalUrl && (
            <p className="flex items-start gap-2 rounded-md border border-warn-line bg-warn-soft px-3 py-2 text-[13px] leading-relaxed text-warn">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                Without this, your customers have no way to cancel. Stranded holds no key to
                your Stripe and cannot cancel anything for them, so the next place they look
                is their bank.
              </span>
            </p>
          )}

          {endpoint.lastError && (
            <p className="flex items-start gap-2 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{endpoint.lastError}</span>
            </p>
          )}

          {endpoint.lastEventAt && (
            <p className="text-[13px] text-muted-foreground">
              Last event <LocalTime value={endpoint.lastEventAt} />.
            </p>
          )}

          {canManage && !confirmRotate && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={act.isPending}
              onClick={() => setConfirmRotate(true)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Make a new URL
            </Button>
          )}
          {canManage && confirmRotate && (
            <div className="rounded-md border border-warn-line bg-warn-soft p-3">
              <p className="text-[13px] leading-relaxed text-warn">
                The current URL stops working at once, for every agent in this org. Payments
                are not matched until you paste the new URL into Stripe.
              </p>
              <div className="mt-2 flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={act.isPending}
                  onClick={() => {
                    setConfirmRotate(false);
                    setFreshUrl(null);
                    setCopied(false);
                    act.mutate({ action: "create" });
                  }}
                >
                  Make a new URL
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmRotate(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {act.error && (
        <p role="alert" className="mt-3 text-[13px] leading-relaxed text-err">
          {(act.error as Error).message}
        </p>
      )}

      {unmatched.length > 0 && <Unresolved rows={unmatched} />}
    </Card>
  );
}

/** What to do at Stripe, in the order it happens there. Written out rather
 *  than linked, because a builder doing this has our page and their dashboard
 *  side by side and the cost of guessing is a payment that silently does
 *  nothing. */
function Steps({ hasSecret, hasPortal }: { hasSecret: boolean; hasPortal: boolean }) {
  const steps = [
    "In Stripe, open Workbench → Webhooks and create an event destination with the URL above.",
    `Choose these events: ${STRIPE_EVENTS.join(", ")}.`,
    "Reveal the signing secret Stripe shows you, and paste it below.",
    "In Billing → Customer portal, turn on cancellation and copy the login link into the box below it.",
  ];
  return (
    <ol className="space-y-1.5 text-[13px] leading-relaxed text-muted-foreground">
      {steps.map((step, index) => (
        <li key={step} className="flex gap-2">
          <span className="font-mono text-[11px] text-muted-foreground">{index + 1}.</span>
          <span
            className={
              (index === 2 && hasSecret) || (index === 3 && hasPortal)
                ? "line-through opacity-60"
                : undefined
            }
          >
            {step}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** THE WHOLE STRIPE SIDE, START TO FINISH (30 Sep 2026, owner's ask). The
 *  checklist above assumes a builder already has products and payment links;
 *  most arrive with an empty Stripe account. Menu names are Stripe's own as of
 *  this date (docs.stripe.com: payment-links/create, payment-links/post-payment,
 *  webhooks, customer-management/activate-no-code-customer-portal), and each
 *  part links the page it came from so a renamed menu is one click from the
 *  fix. Closed by default: the builder who has done this once does not need it
 *  in the way. */
function StripeGuide({ returnUrl }: { returnUrl: string | null }) {
  const parts: { title: string; doc: string; steps: ReactNode[] }[] = [
    {
      title: "Make a payment link for each tier",
      doc: "https://docs.stripe.com/payment-links/create",
      steps: [
        <>In Stripe, open Payment Links and click <b>+ New</b>.</>,
        <>
          Click <b>+ Add a new product</b>. Name it after the tier, set the price, and pick{" "}
          <b>Recurring</b> (monthly or yearly) or <b>One-off</b> for a pack. Match the tier you
          set up below. Click <b>Add product</b>.
        </>,
        <>
          Open <b>After the payment</b>. Under <b>Confirmation page</b>, choose to redirect
          customers to your website, and use{" "}
          {returnUrl ? (
            <code className="break-all rounded bg-sunken px-1 font-mono text-[12px] text-foreground">
              {returnUrl}
            </code>
          ) : (
            "this agent's chat address"
          )}
          . That sends them back to the agent they just paid for.
        </>,
        <>
          Click <b>Create link</b>, copy the <code className="font-mono text-[12px]">buy.stripe.com</code>{" "}
          link, and paste it into that tier&apos;s <b>Checkout link</b> below. One link per tier.
        </>,
      ],
    },
    {
      title: "Tell us when someone pays (the webhook)",
      doc: "https://docs.stripe.com/webhooks#add-a-webhook-endpoint",
      steps: [
        <>Click <b>Create the endpoint</b> on this card and copy the URL. It is shown once.</>,
        <>
          In Stripe, open <b>Workbench → Webhooks</b> and click <b>Create an event destination</b>.
          Pick <b>Your account</b>. Leave the API version as it is.
        </>,
        <>
          Select these events:{" "}
          {STRIPE_EVENTS.map((e, i) => (
            <span key={e}>
              <code className="font-mono text-[12px] text-foreground">{e}</code>
              {i < STRIPE_EVENTS.length - 1 ? ", " : "."}
            </span>
          ))}
        </>,
        <>
          Click <b>Continue</b>, choose <b>Webhook endpoint</b>, click <b>Continue</b> again, and
          paste the URL as the <b>Endpoint URL</b>.
        </>,
        <>
          On the endpoint&apos;s page, click <b>Reveal secret</b>. Copy the{" "}
          <code className="font-mono text-[12px]">whsec_…</code> value and paste it into{" "}
          <b>Signing secret</b> on this card.
        </>,
        <>
          A sandbox and your live account each have their own endpoint and their own secret.
          Tested in a sandbox? Do this again in live mode and paste the live secret before you
          share the agent.
        </>,
      ],
    },
    {
      title: "Let customers cancel on their own",
      doc: "https://docs.stripe.com/customer-management/activate-no-code-customer-portal",
      steps: [
        <>
          In Stripe, open <b>Settings → Billing → Customer portal</b> and click <b>Activate link</b>.
        </>,
        <>Turn on cancellation in the portal settings.</>,
        <>
          Copy the <code className="font-mono text-[12px]">billing.stripe.com</code> login link
          into <b>Customer portal link</b> on this card.
        </>,
      ],
    },
  ];

  return (
    <details className="mt-4 rounded-md border border-border [&[open]>summary>svg]:rotate-180">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-[13px] font-medium [&::-webkit-details-marker]:hidden">
        New to Stripe? Set it up step by step
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform" aria-hidden />
      </summary>
      <div className="space-y-5 border-t border-border px-3 py-4">
        {/* THE WAIT NOBODY EXPECTS (owner, 30 Sep 2026). A builder whose
            first customer pays on day one and whose bank shows nothing for a
            week thinks something here broke. Figures are Stripe's own: "7-14
            days ... depending on your industry, country of operation and risk
            level" (docs.stripe.com/payouts), and it "cannot be waived"
            (support.stripe.com). Approval is "nearly instantaneous" in most
            cases; Stripe publishes no time for a manual review, so none is
            given here. */}
        <div className="rounded-md bg-sunken px-3 py-2.5 text-[13px] leading-relaxed text-muted-foreground">
          <p>
            <b className="text-foreground">New Stripe account?</b> You can take payments as soon as
            Stripe approves it, which is usually right after you sign up. If Stripe needs
            documents from you first, it will ask.
          </p>
          <p className="mt-2">
            <b className="text-foreground">Your first payout takes 7 to 14 days</b> from your first
            live payment. It can be longer in some countries and industries, and Stripe cannot
            waive it. After that, payouts arrive on a regular schedule.
          </p>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {[
              ["Stripe on payouts", "https://docs.stripe.com/payouts"],
              [
                "Your first payout",
                "https://support.stripe.com/questions/waiting-on-your-first-stripe-payout-what-you-need-to-know",
              ],
            ].map(([label, href]) => (
              <a
                key={href}
                href={href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
              >
                {label}
                <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            ))}
          </p>
        </div>
        {parts.map((part, p) => (
          <div key={part.title}>
            <p className="text-[13px] font-medium">
              {p + 1}. {part.title}
            </p>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed text-muted-foreground marker:font-mono marker:text-[11px]">
              {part.steps.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
            <a
              href={part.doc}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-[13px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              Stripe&apos;s own guide
              <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          </div>
        ))}
      </div>
    </details>
  );
}

/** Payments nobody could be matched to.
 *
 *  THIS LIST IS THE PRICE OF NOT GUESSING. We will not match a payment by
 *  billing email, because the card somebody pays with is regularly not the
 *  Google account they signed in with, and a wrong match puts one person's
 *  runs on another person's balance with nothing in the data to show it. So
 *  these are parked, in the open, where a human can say who they were. */
function Unresolved({ rows }: { rows: Unmatched[] }) {
  return (
    <div className="mt-5 border-t border-border pt-4">
      <SectionHeader
        label="Payments we could not place"
        action={<Badge tone="wait">{rows.length}</Badge>}
      />
      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
        These arrived without a reference saying which of your customers they were for —
        usually a payment link used outside Stranded. Nothing was granted. We do not guess from
        the email address, because the card somebody pays with is often not the account they
        signed in with.
      </p>
      <ul className="mt-3 space-y-1.5">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[12px] text-muted-foreground"
          >
            <span className="text-foreground">{row.payerEmail ?? "no email"}</span>
            {row.amount !== null && row.currency && (
              <span>
                {(row.amount / 100).toFixed(2)} {row.currency.toUpperCase()}
              </span>
            )}
            <span className="opacity-70">{row.eventType}</span>
            <LocalTime value={row.receivedAt} style="date" className="opacity-70" />
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-start gap-2 text-[13px] leading-relaxed text-muted-foreground">
        <Plug className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          Sort one out by asking the payer to start from their dashboard, or refund them at
          Stripe. Matching these by hand is coming.
        </span>
      </p>
    </div>
  );
}
