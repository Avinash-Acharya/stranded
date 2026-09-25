"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, Link2, Plug, RefreshCw } from "lucide-react";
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

export function ProcessorCard({ canManage }: { canManage: boolean }) {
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
    "In Stripe, open Webhooks and add an endpoint with the URL above.",
    "Choose these events: checkout.session.completed, checkout.session.async_payment_succeeded, invoice.paid, invoice.payment_failed, customer.subscription.deleted, charge.refunded, charge.dispute.created.",
    "Reveal the signing secret Stripe shows you, and paste it below.",
    "In Billing → Customer portal, turn on cancellation and copy the login link into the box below it.",
  ];
  return (
    <ol className="space-y-1.5 text-[13px] leading-relaxed text-muted-foreground">
      {steps.map((step, index) => (
        <li key={step} className="flex gap-2">
          <span className="font-mono text-[11px] text-muted-foreground/70">{index + 1}.</span>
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
