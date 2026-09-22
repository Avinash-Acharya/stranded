"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy, RefreshCw, Webhook } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SectionHeader } from "@/components/app/app-shell";
import { LocalTime } from "@/components/app/local-time";

// THE CUSTOMER'S OWN WEBHOOK, FOR ONE AGENT (22 Sep 2026).
//
// DRAWN ONLY WHEN THE OPERATOR OFFERS IT, and `allowed: false` renders exactly
// nothing - not a greyed-out button, not an upsell. Same rule
// `end-user-slack.tsx` and `end-user-schedules.tsx` follow: a customer cannot
// buy this, so telling them it exists only tells them their operator said no.
//
// TWO STRINGS, AND ONLY ONE OF THEM IS A SECRET. The URL names a route token
// rather than this person's id - it selects their instance and authorizes
// nothing. The secret is the credential, sent in the `x-stranded-secret`
// header or as `?secret=`, and it is shown in full here for as long as the
// hook exists, because the person reading this page is the person who owns it
// and there is nowhere else they could get it back from. Rotating replaces it
// immediately and the old one stops working on the next delivery.
//
// THE OFF SWITCH IS THE LOUD CONTROL, not a destructive one. Disabling stops
// deliveries and keeps everything - the URL, the secret, the log - so a
// customer who thinks something is looping can stop it without having to
// rebuild whatever they pasted the URL into.
//
// WHAT THIS DOES NOT SAY. Nothing here mentions the operator's model key or
// what a delivery costs them; that is the builder's side of the same grant
// and it is spelled out on their own toggle. What a customer needs is the
// address, the secret, the cap, and proof that something arrived.

type WebhookState =
  | { agentName: string; allowed: false }
  | {
      agentName: string;
      allowed: true;
      configured: boolean;
      enabled: boolean;
      url: string;
      secret: string | null;
      lastFiredAt: string | null;
      fireCount: number;
      trippedAt: string | null;
      tripReason: string | null;
      hourlyLimit: number;
      deliveries: Array<{
        receivedAt: string;
        status: number;
        outcome: string;
        source: string | null;
      }>;
    };

export function myWebhookKey(team: string, agent: string) {
  return ["me", "webhook", team, agent] as const;
}

export function EndUserWebhook({ team, agent }: { team: string; agent: string }) {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState<"url" | "secret" | null>(null);

  const query = useQuery({
    queryKey: myWebhookKey(team, agent),
    queryFn: async (): Promise<WebhookState> => {
      const res = await fetch(
        `/api/me/webhook?team=${encodeURIComponent(team)}&agent=${encodeURIComponent(agent)}`,
        { cache: "no-store" },
      );
      const body = (await res.json()) as WebhookState & { error?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "Could not load the webhook.");
      return body;
    },
  });

  const act = useMutation({
    mutationFn: async (action: "rotate" | "enable" | "disable") => {
      const res = await fetch("/api/me/webhook", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ team, agent, action }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "That did not work.");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: myWebhookKey(team, agent) });
    },
  });

  // Nothing at all while loading, on an error, or when the operator has not
  // offered it - the same silence `EndUserSlack` keeps, for the same reason.
  const data = query.data;
  if (!data || !data.allowed) return null;

  const tripped = Boolean(data.trippedAt);

  return (
    <Card className="mb-6 p-6">
      <SectionHeader
        label="Webhook"
        icon={Webhook}
        action={
          data.enabled ? (
            <Badge tone="ok" dot>
              On
            </Badge>
          ) : tripped ? (
            <Badge tone="wait">Paused</Badge>
          ) : (
            <Badge tone="neutral">Off</Badge>
          )
        }
      />

      <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
        Give something else a way to start a run on your copy of this agent — a build that
        finished, a form that was filled in, a script on your own machine. It runs with the
        accounts you connected, and what it sends is never shown to {agent}&apos;s operator.
      </p>

      {!data.configured && (
        <div className="mt-4">
          <Button type="button" disabled={act.isPending} onClick={() => act.mutate("rotate")}>
            <Webhook className="h-3.5 w-3.5" />
            Create my webhook
          </Button>
        </div>
      )}

      {data.configured && (
        <div className="mt-4 space-y-4">
          <Copyable
            label="POST to"
            value={data.url}
            copied={copied === "url"}
            onCopy={() => {
              void navigator.clipboard.writeText(data.url).then(() => setCopied("url"));
            }}
          />

          {data.secret && (
            <Copyable
              label="Secret"
              hint="Send it as an x-stranded-secret header, or ?secret= on the URL. Anyone holding this can start a run as you."
              value={data.secret}
              copied={copied === "secret"}
              onCopy={() => {
                void navigator.clipboard.writeText(data.secret!).then(() => setCopied("secret"));
              }}
            />
          )}

          {tripped && (
            <p className="flex items-start gap-2 rounded-md border border-warn-line bg-warn-soft px-3 py-2 text-[13px] leading-relaxed text-warn">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                Paused automatically — {data.tripReason ?? "too many deliveries"}. Turn it back
                on once whatever was calling it has stopped.
              </span>
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={data.enabled ? "outline" : undefined}
              size="sm"
              disabled={act.isPending}
              onClick={() => act.mutate(data.enabled ? "disable" : "enable")}
            >
              {data.enabled ? "Turn off" : "Turn on"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={act.isPending}
              onClick={() => {
                setCopied(null);
                act.mutate("rotate");
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              New secret
            </Button>
          </div>

          <p className="text-[13px] leading-relaxed text-muted-foreground">
            Up to {data.hourlyLimit} deliveries an hour; past that it pauses itself and waits for
            you. {data.fireCount > 0 && `${data.fireCount} so far`}
            {data.lastFiredAt && (
              <>
                {data.fireCount > 0 ? ", last " : "Last "}
                <LocalTime value={data.lastFiredAt} />
              </>
            )}
            {(data.fireCount > 0 || data.lastFiredAt) && "."}
          </p>

          {data.deliveries.length > 0 && <Deliveries rows={data.deliveries} />}
        </div>
      )}

      {act.error && (
        <p role="alert" className="mt-3 text-[13px] leading-relaxed text-err">
          {(act.error as Error).message}
        </p>
      )}
    </Card>
  );
}

/** A string somebody has to get into another system exactly right, so it is
 *  monospaced, selectable and has a copy button rather than being something
 *  to retype. */
function Copyable({
  label,
  hint,
  value,
  copied,
  onCopy,
}: {
  label: string;
  hint?: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[12px] text-muted-foreground">{label}</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-sunken px-3 py-2 font-mono text-[12px]">
          {value}
        </code>
        <Button type="button" variant="outline" size="sm" onClick={onCopy}>
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      {hint && <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** What arrived and what we did with it.
 *
 *  THE FAILURES ARE THE POINT. A wrong secret is logged here precisely so
 *  "I pasted the URL and nothing happens" is answerable in ten seconds
 *  instead of being a silently dead hook forever - the same reasoning the
 *  builder's own delivery list was built on. */
function Deliveries({
  rows,
}: {
  rows: Array<{ receivedAt: string; status: number; outcome: string; source: string | null }>;
}) {
  return (
    <div className="border-t border-border pt-4">
      <p className="mb-2 text-[12px] text-muted-foreground">Recent deliveries</p>
      <ul className="space-y-1.5">
        {rows.slice(0, 8).map((row) => (
          <li
            key={`${row.receivedAt}-${row.outcome}`}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[12px] text-muted-foreground"
          >
            <span className={row.status >= 400 ? "text-err" : "text-foreground"}>
              {row.status}
            </span>
            <span>{row.outcome}</span>
            {row.source && <span className="opacity-70">{row.source}</span>}
            <LocalTime value={row.receivedAt} className="opacity-70" />
          </li>
        ))}
      </ul>
    </div>
  );
}
