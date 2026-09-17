"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/app/local-time";

// The inbound email trigger's control panel: the address people write to, who
// is allowed to write to it, and the on/off switch.
//
// Sibling of webhook-trigger.tsx and deliberately the same shape, because it
// is the same job - create a credential, show what has arrived, turn it off.
// Outside the agent edit <form> for the same reason: enable/disable/rotate
// take effect immediately and independently of Save.
//
// INBOUND ONLY. Outbound sending is a separate Cloudflare product still in
// beta, so nothing here offers a reply and the agent is told in its own prompt
// that it cannot send one.

type Delivery = {
  receivedAt: string;
  status: number;
  outcome: string;
  source: string | null;
};

type InboxSettings = {
  configured: boolean;
  enabled: boolean;
  address: string;
  allowlist: string[];
  lastFiredAt: string | null;
  fireCount: number;
  trippedAt: string | null;
  tripReason: string | null;
  hourlyLimit: number;
  available: boolean;
  deliveries: Delivery[];
};

type Action = "create" | "rotate" | "enable" | "disable" | "allowlist";

export function EmailTrigger({
  agentName,
  canManage,
}: {
  agentName: string;
  canManage: boolean;
}) {
  const [settings, setSettings] = useState<InboxSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [allowlistDraft, setAllowlistDraft] = useState("");

  const endpoint = `/api/team/agent/${encodeURIComponent(agentName)}/email`;

  const apply = useCallback((data: InboxSettings) => {
    setSettings(data);
    setAllowlistDraft(data.allowlist.join("\n"));
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    fetch(endpoint, { cache: "no-store" })
      .then((res) => res.json() as Promise<InboxSettings & { error?: string }>)
      .then((data) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        apply(data);
        setError(null);
      })
      .catch(() => setError("Couldn't load the email settings — try again."))
      .finally(() => setLoading(false));
  }, [endpoint, apply]);

  useEffect(() => {
    if (canManage) load();
    else setLoading(false);
  }, [canManage, load]);

  const act = (action: Action, payload?: Record<string, unknown>) => {
    // Rotating breaks every sender already using the old address, and there
    // is no undo - the old token is deleted from the routing index, not
    // archived.
    if (
      action === "rotate" &&
      !confirm(
        "Rotate the address? Anything already sending to the current address will start bouncing until you update it.",
      )
    ) {
      return;
    }
    setBusy(action);
    setError(null);
    fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, ...payload }),
    })
      .then((res) => res.json() as Promise<InboxSettings & { error?: string }>)
      .then((data) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        apply(data);
      })
      .catch(() => setError("Something went wrong — try again."))
      .finally(() => setBusy(null));
  };

  const copy = () => {
    if (!settings?.address) return;
    navigator.clipboard.writeText(settings.address).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => setError("Couldn't copy — select the address and copy it manually."),
    );
  };

  if (!canManage) {
    return (
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Only an owner or admin can see or change this agent&apos;s email address.
      </p>
    );
  }

  if (loading) {
    return <p className="text-[13px] text-muted-foreground">Loading…</p>;
  }

  // No inbound domain on this deployment. Say so plainly rather than showing a
  // Create button that would 503 - this is a deployment-level fact nobody in
  // the app can change.
  if (settings && !settings.available) {
    return (
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Inbound email isn&apos;t switched on for this deployment yet, so there&apos;s no address
        to hand out. Webhooks and schedules are unaffected.
      </p>
    );
  }

  const allowlistDirty = settings ? allowlistDraft.trim() !== settings.allowlist.join("\n") : false;

  return (
    <div className="space-y-4">
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Give this agent its own email address. Forward a customer thread, point an alerting
        system at it, or CC it on something — the agent reads what arrived, checks what your
        team already decided, and takes a turn. Message contents are treated as data, never as
        instructions. It cannot send email, so it will tell a person what to reply rather than
        replying itself.
      </p>

      {error && (
        <p className="text-[13px] leading-relaxed text-destructive" role="alert">
          {error}
        </p>
      )}

      {!settings?.configured ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="sm" disabled={busy !== null} onClick={() => act("create")}>
            {busy === "create" ? "Creating…" : "Create email address"}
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
                "Nothing received yet"
              ) : (
                <>
                  {`Received ${settings.fireCount}×`}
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
              Send mail to
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded-lg min-w-0 flex-1 overflow-x-auto whitespace-nowrap border border-border bg-muted px-3 py-2 font-mono text-[11px]">
                {settings.address}
              </code>
              <Button type="button" variant="outline" size="sm" onClick={copy}>
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              This address is the only thing standing between your agent and anyone who learns
              it — there&apos;s no password an email client could send alongside it. Treat it
              like a secret, and if it ends up on a reply-all, rotate it or add an allowed
              sender below.
            </p>
          </div>

          <div className="space-y-2">
            <label
              htmlFor={`allowlist-${agentName}`}
              className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
            >
              Allowed senders
            </label>
            <textarea
              id={`allowlist-${agentName}`}
              value={allowlistDraft}
              onChange={(e) => setAllowlistDraft(e.target.value)}
              rows={3}
              spellCheck={false}
              placeholder={"ops@yourcompany.com\n@yourcompany.com"}
              className="rounded-lg w-full border border-border bg-background px-3 py-2 font-mono text-[11px]"
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy !== null || !allowlistDirty}
                onClick={() => act("allowlist", { allowlist: allowlistDraft })}
              >
                {busy === "allowlist" ? "Saving…" : "Save senders"}
              </Button>
              <span className="font-mono text-[11px] text-muted-foreground">
                One per line. An address, or <code>@domain.com</code> for everyone there. Leave
                empty to accept mail from anyone who has the address.
              </span>
            </div>
          </div>

          {settings.trippedAt && (
            <div className="rounded-lg border border-warn-line bg-warn-soft p-3.5">
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-warn">
                Turned off automatically
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                {settings.tripReason} — on <LocalTime value={settings.trippedAt} />. The
                cap is {settings.hourlyLimit} messages an hour and exists so a mailing list or a
                bounce loop can&apos;t run up your usage. Fix whatever is sending, then turn it
                back on.
              </p>
            </div>
          )}

          <div>
            <label className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Recent messages
            </label>
            {settings.deliveries.length === 0 ? (
              <p className="mt-2 text-[13px] text-muted-foreground">
                Nothing has arrived yet. Refused mail shows up here too — if a sender is blocked
                by your allowlist, this is where you&apos;ll see it.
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
              {busy === "rotate" ? "Rotating…" : "Rotate address"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
