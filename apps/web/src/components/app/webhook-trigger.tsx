"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/app/local-time";

// The inbound webhook trigger's control panel: the URL an external system
// posts to, the secret that authorizes it, and the on/off switch.
//
// Its own card rather than a section of the agent edit form, and deliberately
// outside that <form>: enable/disable/rotate take effect immediately and
// independently of Save, the same way vendor-connections.tsx already works.
// Nesting a control that mints a live credential inside a form whose Save
// button writes something else invites turning the hook on by accident.

type Delivery = {
  receivedAt: string;
  status: number;
  outcome: string;
  source: string | null;
};

type WebhookSettings = {
  configured: boolean;
  enabled: boolean;
  url: string;
  secret: string | null;
  lastFiredAt: string | null;
  fireCount: number;
  trippedAt: string | null;
  tripReason: string | null;
  hourlyLimit: number;
  deliveries: Delivery[];
};

type Action = "enable" | "disable" | "rotate";

export function WebhookTrigger({
  agentName,
  canManage,
}: {
  agentName: string;
  canManage: boolean;
}) {
  const [settings, setSettings] = useState<WebhookSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);

  const endpoint = `/api/team/agent/${encodeURIComponent(agentName)}/webhook`;

  const load = useCallback(() => {
    setLoading(true);
    fetch(endpoint, { cache: "no-store" })
      .then((res) => res.json() as Promise<WebhookSettings & { error?: string }>)
      .then((data) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        setSettings(data);
        setError(null);
      })
      .catch(() => setError("Couldn't load the webhook settings — try again."))
      .finally(() => setLoading(false));
  }, [endpoint]);

  useEffect(() => {
    if (canManage) load();
    else setLoading(false);
  }, [canManage, load]);

  const act = (action: Action) => {
    // Rotating breaks every caller already pointed at the old URL, and there
    // is no undo - the previous secret is overwritten, not archived.
    if (
      action === "rotate" &&
      settings?.configured &&
      !confirm(
        "Rotate the secret? Anything already posting to the current URL will start getting 401s until you update it.",
      )
    ) {
      return;
    }
    setBusy(action);
    setError(null);
    fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    })
      .then((res) => res.json() as Promise<WebhookSettings & { error?: string }>)
      .then((data) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        setSettings(data);
        if (action === "rotate") setRevealed(true);
      })
      .catch(() => setError("Something went wrong — try again."))
      .finally(() => setBusy(null));
  };

  // The full URL with the secret in the query string. This is the form most
  // systems can actually accept - plenty of "paste your endpoint" boxes take
  // a URL and nothing else - so it is what Copy hands over. The header form
  // is the better one where the caller supports it, which is why it is shown
  // as well rather than hidden behind the convenient option.
  const fullUrl =
    settings && settings.secret
      ? `${settings.url}?key=${encodeURIComponent(settings.secret)}`
      : settings?.url ?? "";

  const copy = () => {
    navigator.clipboard.writeText(fullUrl).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => setError("Couldn't copy — select the URL and copy it manually."),
    );
  };

  if (!canManage) {
    return (
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Only an owner or admin can see or change this agent&apos;s webhook trigger.
      </p>
    );
  }

  if (loading) {
    return <p className="font-mono text-[11px] text-muted-foreground">Loading…</p>;
  }

  return (
    <div className="space-y-4">
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Point any external system at this URL and it wakes this agent — a deploy finishing, an
        alert firing, a payment failing, your own script. The agent reads what arrived, checks
        what your team already decided, and takes a turn. Payload contents are treated as data,
        never as instructions.
      </p>

      {error && (
        <p className="text-[13px] leading-relaxed text-destructive" role="alert">
          {error}
        </p>
      )}

      {!settings?.configured ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="sm" disabled={busy !== null} onClick={() => act("rotate")}>
            {busy === "rotate" ? "Creating…" : "Create webhook URL"}
          </Button>
          <span className="font-mono text-[11px] text-muted-foreground">
            Nothing is listening until you do this, and it stays off until you turn it on.
          </span>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={settings.enabled ? "ok" : "neutral"}>
              {settings.enabled ? "Live" : "Off"}
            </Badge>
            <span className="font-mono text-[11px] text-muted-foreground">
              {settings.fireCount === 0 ? (
                "Never fired"
              ) : (
                <>
                  {`Fired ${settings.fireCount}×`}
                  {settings.lastFiredAt && (
                    <>
                      {" · last "}
                      <LocalTime value={settings.lastFiredAt} />
                    </>
                  )}
                </>
              )}
            </span>
          </div>

          <div className="space-y-2">
            <label className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              POST to
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded-lg min-w-0 flex-1 overflow-x-auto whitespace-nowrap border border-border bg-muted px-3 py-2 font-mono text-[11px]">
                {revealed ? fullUrl : `${settings.url}?key=${"•".repeat(12)}`}
              </code>
              <Button type="button" variant="outline" size="sm" onClick={() => setRevealed((v) => !v)}>
                {revealed ? "Hide" : "Reveal"}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={copy}>
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              The secret is in the URL so systems that only accept a URL still work. Where you can
              send headers instead, post to{" "}
              <code className="text-foreground">{settings.url}</code> with{" "}
              <code className="text-foreground">X-Stranded-Webhook-Secret</code> — a URL ends up in
              more logs than a header does.
            </p>
          </div>

          {settings.trippedAt && (
            <div className="rounded-lg border border-warn-line bg-warn-soft p-3.5">
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-warn">
                Turned off automatically
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                {settings.tripReason} — on <LocalTime value={settings.trippedAt} />. The cap
                is {settings.hourlyLimit} deliveries an hour and exists so a stuck integration
                can&apos;t run up your usage. Fix whatever is firing, then turn it back on.
              </p>
            </div>
          )}

          <div>
            <label className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Recent deliveries
            </label>
            {settings.deliveries.length === 0 ? (
              <p className="mt-2 text-[13px] text-muted-foreground">
                Nothing has arrived yet. Refused deliveries show up here too — if you paste the
                secret wrong, this is where you&apos;ll see it.
              </p>
            ) : (
              <div className="rounded-lg mt-2 max-h-56 overflow-y-auto border border-border">
                {settings.deliveries.map((d) => (
                  <div
                    key={`${d.receivedAt}-${d.outcome}`}
                    className="flex items-baseline justify-between gap-3 border-b border-border px-3 py-2 font-mono text-[11px] last:border-b-0"
                  >
                    <span
                      className={
                        d.status >= 400
                          ? "w-10 shrink-0 font-bold text-err"
                          : "w-10 shrink-0 font-bold text-ok"
                      }
                    >
                      {d.status}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      {d.outcome}
                      {d.source ? ` · ${d.source}` : ""}
                    </span>
                    <span className="shrink-0 text-muted-foreground">
                      <LocalTime value={d.receivedAt} style="time" />
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <Button
              type="button"
              size="sm"
              variant={settings.enabled ? "outline" : "default"}
              disabled={busy !== null}
              onClick={() => act(settings.enabled ? "disable" : "enable")}
            >
              {busy === "enable" || busy === "disable"
                ? "Saving…"
                : settings.enabled
                  ? "Turn off"
                  : "Turn on"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy !== null}
              onClick={() => act("rotate")}
            >
              {busy === "rotate" ? "Rotating…" : "Rotate secret"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
