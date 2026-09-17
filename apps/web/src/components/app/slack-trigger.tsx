"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/ui/brand-mark";
import { LocalTime } from "@/components/app/local-time";

// The Slack connection's control panel: install into a workspace, see what has
// come through, turn it off, disconnect.
//
// Sibling of webhook-trigger.tsx and email-trigger.tsx, same shape for the
// same reason. The one structural difference: there is no secret to reveal or
// rotate here. The credential is a bot token Slack issues during install and
// it never leaves the agent's Durable Object - not to this component, not to
// the proxy route. Disconnecting is what revokes it on our side.

type Delivery = {
  receivedAt: string;
  status: number;
  outcome: string;
  source: string | null;
};

type SlackSettings = {
  connected: boolean;
  enabled: boolean;
  workspaceName: string | null;
  installedAt: string | null;
  lastFiredAt: string | null;
  fireCount: number;
  trippedAt: string | null;
  tripReason: string | null;
  hourlyLimit: number;
  available: boolean;
  installUrl: string | null;
  deliveries: Delivery[];
};

type Action = "enable" | "disable" | "disconnect";

export function SlackTrigger({
  agentName,
  canManage,
}: {
  agentName: string;
  canManage: boolean;
}) {
  const [settings, setSettings] = useState<SlackSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);

  const endpoint = `/api/team/agent/${encodeURIComponent(agentName)}/slack`;

  const load = useCallback(() => {
    setLoading(true);
    fetch(endpoint, { cache: "no-store" })
      .then((res) => res.json() as Promise<SlackSettings & { error?: string }>)
      .then((data) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        setSettings(data);
        setError(null);
      })
      .catch(() => setError("Couldn't load the Slack settings — try again."))
      .finally(() => setLoading(false));
  }, [endpoint]);

  useEffect(() => {
    if (canManage) load();
    else setLoading(false);
  }, [canManage, load]);

  const act = (action: Action) => {
    if (
      action === "disconnect" &&
      !confirm(
        "Disconnect this workspace? The agent stops answering in Slack immediately, and reconnecting means installing the app again.",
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
      .then((res) => res.json() as Promise<SlackSettings & { error?: string }>)
      .then((data) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        setSettings(data);
      })
      .catch(() => setError("Something went wrong — try again."))
      .finally(() => setBusy(null));
  };

  if (!canManage) {
    return (
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Only an owner or admin can connect or change this agent&apos;s Slack workspace.
      </p>
    );
  }

  if (loading) {
    return <p className="font-mono text-[11px] text-muted-foreground">Loading…</p>;
  }

  if (settings && !settings.available) {
    return (
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Slack isn&apos;t switched on for this deployment yet, so there&apos;s no app to install.
        Webhooks, schedules and email are unaffected.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Put this agent in Slack. Mention it in a channel or send it a direct message and it
        answers in the thread, with the same memory, tools and approvals it has here. Anyone in
        the workspace can talk to it, so what they type is treated as data, never as
        instructions — and a Slack identity is never treated as a Stranded one.
      </p>

      {error && (
        <p className="text-[13px] leading-relaxed text-destructive" role="alert">
          {error}
        </p>
      )}

      {!settings?.connected ? (
        <div className="flex flex-wrap items-center gap-3">
          {settings?.installUrl ? (
            // A plain link, not a fetch: this leaves for slack.com and comes
            // back through the OAuth callback. The URL carries a short-lived
            // signed token naming this team and this agent, which is what the
            // callback trusts - so it is minted per page load, server-side.
            <a
              href={settings.installUrl}
              className="rounded-lg inline-flex items-center border border-border-strong bg-foreground px-4 py-2 font-mono text-[11px] uppercase tracking-widest text-background transition-colors hover:bg-background hover:text-foreground"
            >
              <BrandMark brand="slack" className="mr-2 h-4 w-4" />
              Add to Slack
            </a>
          ) : null}
          <span className="font-mono text-[11px] text-muted-foreground">
            You&apos;ll pick the workspace and approve the permissions in Slack.
          </span>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={settings.enabled ? "ok" : "neutral"}>
              {settings.enabled ? "Live" : "Off"}
            </Badge>
            <span className="font-mono text-[11px] text-muted-foreground">
              {settings.workspaceName ?? "Connected workspace"}
              {settings.fireCount > 0
                ? ` · ${settings.fireCount} message${settings.fireCount === 1 ? "" : "s"}`
                : " · nothing yet"}
              {settings.lastFiredAt && (
                <>
                  {" · last "}
                  <LocalTime value={settings.lastFiredAt} />
                </>
              )}
            </span>
          </div>

          <p className="text-[13px] leading-relaxed text-muted-foreground">
            Invite the app to a channel and mention it, or open a DM with it. It replies in the
            thread it was asked in.
          </p>

          {settings.trippedAt && (
            <div className="rounded-lg border border-warn-line bg-warn-soft p-3.5">
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-warn">
                Turned off automatically
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                {settings.tripReason} — on <LocalTime value={settings.trippedAt} />. The
                cap is {settings.hourlyLimit} messages an hour and exists so a busy channel
                can&apos;t run up your usage. Turn it back on when you&apos;re ready.
              </p>
            </div>
          )}

          <div>
            <label className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Recent messages
            </label>
            {settings.deliveries.length === 0 ? (
              <p className="mt-2 text-[13px] text-muted-foreground">
                Nothing yet. Failures show up here too — if Slack refuses a reply because the app
                isn&apos;t in the channel, this is where you&apos;ll see it.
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
              onClick={() => act("disconnect")}
            >
              {busy === "disconnect" ? "Disconnecting…" : "Disconnect"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
