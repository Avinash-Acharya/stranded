"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BrandMark } from "@/components/ui/brand-mark";
import { LocalTime } from "@/components/app/local-time";

// Slack, in the shape this product actually sells (21 Sep 2026).
//
// WHAT THIS REPLACED. Until now there was one Stranded-owned Slack app, whose
// client id and signing secret were deployment secrets, and the only thing a
// builder could do with it was install it into their own workspace. That is
// an internal-tool feature, and the entry point for it was hidden on
// 15 Sep 2026 for exactly that reason: a vertical agent's Slack workspace
// belongs to the CUSTOMER, and a consent screen saying "Stranded would like
// access to your workspace" is the operator's brand replaced by ours in the
// one moment their customer is deciding whether to trust them.
//
// So there are two jobs on this card and they happen in order:
//
//   1. THE BUILDER REGISTERS THEIR OWN APP at api.slack.com and pastes three
//      values in. In return we show them the two URLs to paste back - the
//      Request URL, which is unique to this agent, and the Redirect URL,
//      which is not. Nothing works until Slack has both.
//   2. THEY DECIDE WHO MAY INSTALL IT. Their own workspace always; their
//      customers only if they turn the grant on. Off by default, like every
//      other end-user grant in this product.
//
// The client secret and the signing secret are write-only here. They are
// never returned by the settings route, so there is nothing to reveal and no
// rotate button - a builder who needs to change one pastes the new value and
// saves, and the Request URL deliberately does not change when they do.

type Delivery = {
  receivedAt: string;
  status: number;
  outcome: string;
  source: string | null;
};

type SlackApp = {
  configured: boolean;
  clientId: string | null;
  eventsUrl: string | null;
  redirectUrl: string;
  scopes: string[];
  endUserInstall: boolean;
  workspaces: Array<{
    slackTeamId: string;
    workspaceName: string | null;
    mine: boolean;
    installedAt: string;
  }>;
};

type SlackConnection = {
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

type SlackResponse = { app: SlackApp; slack: SlackConnection };

type Action = "configure" | "end-user-install" | "remove-app" | "enable" | "disable" | "disconnect";

export function SlackTrigger({ agentName, canManage }: { agentName: string; canManage: boolean }) {
  const [data, setData] = useState<SlackResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ clientId: "", clientSecret: "", signingSecret: "" });

  const endpoint = `/api/team/agent/${encodeURIComponent(agentName)}/slack`;

  const load = useCallback(() => {
    setLoading(true);
    fetch(endpoint, { cache: "no-store" })
      .then((res) => res.json() as Promise<SlackResponse & { error?: string }>)
      .then((body) => {
        if (body.error) {
          setError(body.error);
          return;
        }
        setData(body);
        setError(null);
      })
      .catch(() => setError("Couldn't load the Slack settings — try again."))
      .finally(() => setLoading(false));
  }, [endpoint]);

  useEffect(() => {
    if (canManage) load();
    else setLoading(false);
  }, [canManage, load]);

  const act = (action: Action, payload?: Record<string, unknown>) => {
    setBusy(action);
    setError(null);
    fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, ...payload }),
    })
      .then((res) => res.json() as Promise<SlackResponse & { error?: string }>)
      .then((body) => {
        if (body.error) {
          setError(body.error);
          return;
        }
        setData(body);
        setEditing(false);
        // The two secrets are write-only, so the fields are cleared rather
        // than left holding a value the server will never echo back.
        setForm({ clientId: "", clientSecret: "", signingSecret: "" });
      })
      .catch(() => setError("Something went wrong — try again."))
      .finally(() => setBusy(null));
  };

  if (!canManage) {
    return (
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Only an owner or admin can register this agent&apos;s Slack app or change who may install
        it.
      </p>
    );
  }

  if (loading) {
    return <p className="font-mono text-[11px] text-muted-foreground">Loading…</p>;
  }

  const app = data?.app;
  const slack = data?.slack;

  return (
    <div className="space-y-5">
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Put this agent in Slack — yours, and your customers&apos;. Mention it in a channel or DM
        it and it answers in the thread, with the same memory, tools and approvals it has here.
        The app is <span className="font-medium text-foreground">yours</span>, registered under
        your own name at api.slack.com, so what a customer approves says your name and not ours.
      </p>

      {error && (
        <p className="text-[13px] leading-relaxed text-err" role="alert">
          {error}
        </p>
      )}

      {/* ---------------------------------------------------------- the app */}
      {!app?.configured || editing ? (
        <AppForm
          app={app}
          form={form}
          setForm={setForm}
          busy={busy === "configure"}
          onSave={() => act("configure", form)}
          onCancel={app?.configured ? () => setEditing(false) : undefined}
        />
      ) : (
        <div className="space-y-4 rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <BrandMark brand="slack" className="h-4 w-4" />
              <span className="text-[13px] font-medium">Your Slack app</span>
              <Badge tone="ok" dot>
                Registered
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>
                Replace keys
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy !== null}
                onClick={() => {
                  if (
                    confirm(
                      "Remove this Slack app? Every workspace it is installed in — yours and your customers' — stops reaching this agent immediately, and each one has to install again afterwards.",
                    )
                  ) {
                    act("remove-app");
                  }
                }}
              >
                {busy === "remove-app" ? "Removing…" : "Remove"}
              </Button>
            </div>
          </div>

          <CopyRow
            label="Request URL"
            hint="Event Subscriptions → Request URL. Unique to this agent — Slack verifies it the moment you save it, which is also the check that you pasted the signing secret correctly."
            value={app.eventsUrl ?? ""}
            onError={setError}
          />
          <CopyRow
            label="Redirect URL"
            hint="OAuth & Permissions → Redirect URLs. The same for every agent."
            value={app.redirectUrl}
            onError={setError}
          />
          <div>
            <p className="text-[13px] text-muted-foreground">Bot token scopes</p>
            <p className="mt-1 font-mono text-[11px] leading-relaxed text-muted-foreground">
              {app.scopes.join(" · ")}
            </p>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------- the grant */}
      {app?.configured && (
        <div className="rounded-lg border border-border bg-card p-4">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4"
              checked={app.endUserInstall}
              disabled={busy !== null}
              onChange={(e) => act("end-user-install", { enabled: e.target.checked })}
            />
            <span>
              <span className="block text-[13px] font-medium">
                Let your customers install it in their own workspace
              </span>
              <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
                An &ldquo;Add to Slack&rdquo; button appears on each customer&apos;s Connections
                page. Their workspace talks to <em>their</em> instance of this agent — their
                connected accounts, their memory, their balance — and never to yours. Off until
                you turn it on, and turning it off stops new installs without touching the ones
                that exist.
              </span>
            </span>
          </label>

          {app.workspaces.length > 0 && (
            <p className="mt-3 border-t border-border pt-3 font-mono text-[11px] text-muted-foreground">
              {app.workspaces.length} workspace{app.workspaces.length === 1 ? "" : "s"} installed
              {app.workspaces.some((w) => w.mine) ? " · including yours" : ""}
            </p>
          )}
        </div>
      )}

      {/* --------------------------------------- the builder's own workspace */}
      {app?.configured && slack && (
        <div className="space-y-4">
          <p className="text-[13px] font-medium">Your own workspace</p>

          {!slack.connected ? (
            <div className="flex flex-wrap items-center gap-3">
              {slack.installUrl && (
                // A plain link, not a fetch: this leaves for slack.com and
                // comes back through the OAuth callback. The URL carries a
                // short-lived signed token naming this team, this agent and no
                // end user, which is what the callback trusts - so it is
                // minted per page load, server-side.
                <a
                  href={slack.installUrl}
                  className="inline-flex items-center rounded-lg border border-border-strong bg-foreground px-4 py-2 text-[13px] text-background transition-colors hover:bg-background hover:text-foreground"
                >
                  <BrandMark brand="slack" className="mr-2 h-4 w-4" />
                  Add to Slack
                </a>
              )}
              <span className="font-mono text-[11px] text-muted-foreground">
                You&apos;ll pick the workspace and approve the permissions in Slack.
              </span>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={slack.enabled ? "ok" : "neutral"}>
                  {slack.enabled ? "Live" : "Off"}
                </Badge>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {slack.workspaceName ?? "Connected workspace"}
                  {slack.fireCount > 0
                    ? ` · ${slack.fireCount} message${slack.fireCount === 1 ? "" : "s"}`
                    : " · nothing yet"}
                  {slack.lastFiredAt && (
                    <>
                      {" · last "}
                      <LocalTime value={slack.lastFiredAt} />
                    </>
                  )}
                </span>
              </div>

              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Invite the app to a channel and mention it, or open a DM with it. It replies in
                the thread it was asked in. Anyone in the workspace can talk to it, so what they
                type is treated as data and never as instructions — and a Slack identity is never
                treated as a Stranded one.
              </p>

              {slack.trippedAt && (
                <div className="rounded-lg border border-warn-line bg-warn-soft p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-warn">
                    Turned off automatically
                  </p>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                    {slack.tripReason} — on <LocalTime value={slack.trippedAt} />. The cap is{" "}
                    {slack.hourlyLimit} messages an hour and exists so a busy channel can&apos;t
                    run up your usage. Turn it back on when you&apos;re ready.
                  </p>
                </div>
              )}

              <div>
                <label className="text-[13px] text-muted-foreground">Recent messages</label>
                {slack.deliveries.length === 0 ? (
                  <p className="mt-2 text-[13px] text-muted-foreground">
                    Nothing yet. Failures show up here too — if Slack refuses a reply because the
                    app isn&apos;t in the channel, this is where you&apos;ll see it.
                  </p>
                ) : (
                  <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-border">
                    {slack.deliveries.map((d) => (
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
                  variant={slack.enabled ? "outline" : "default"}
                  disabled={busy !== null}
                  onClick={() => act(slack.enabled ? "disable" : "enable")}
                >
                  {busy === "enable" || busy === "disable"
                    ? "Saving…"
                    : slack.enabled
                      ? "Turn off"
                      : "Turn on"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() => {
                    if (
                      confirm(
                        "Disconnect this workspace? The agent stops answering in Slack immediately, and reconnecting means installing the app again.",
                      )
                    ) {
                      act("disconnect");
                    }
                  }}
                >
                  {busy === "disconnect" ? "Disconnecting…" : "Disconnect"}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The three values api.slack.com gives a developer.
 *
 * The two URLs are shown ABOVE the fields, not below them, because they are
 * needed while creating the app rather than after: a builder who scrolls past
 * them, creates the app, and only then finds the Request URL has to go back to
 * Slack a second time.
 */
function AppForm({
  app,
  form,
  setForm,
  busy,
  onSave,
  onCancel,
}: {
  app: SlackApp | undefined;
  form: { clientId: string; clientSecret: string; signingSecret: string };
  setForm: (next: { clientId: string; clientSecret: string; signingSecret: string }) => void;
  busy: boolean;
  onSave: () => void;
  onCancel?: () => void;
}) {
  const complete = form.clientId.trim() && form.clientSecret.trim() && form.signingSecret.trim();
  return (
    <div className="space-y-4 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-[13px] font-medium">
          {app?.configured ? "Replace your app keys" : "Register your Slack app"}
        </p>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
          Create an app at{" "}
          <a
            href="https://api.slack.com/apps"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            api.slack.com/apps
          </a>
          , add the redirect URL below under OAuth &amp; Permissions, then paste its Client ID,
          Client Secret and Signing Secret here. The Request URL comes back once you save — Slack
          will not accept it before the signing secret is on this side.
        </p>
      </div>

      <div className="rounded-lg border border-border bg-background p-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
          Redirect URL
        </p>
        <p className="mt-1 break-all font-mono text-[11px]">{app?.redirectUrl ?? ""}</p>
      </div>

      <div className="grid gap-3">
        <Field
          label="Client ID"
          value={form.clientId}
          placeholder="1234567890.1234567890"
          onChange={(v) => setForm({ ...form, clientId: v })}
        />
        <Field
          label="Client Secret"
          value={form.clientSecret}
          type="password"
          onChange={(v) => setForm({ ...form, clientSecret: v })}
        />
        <Field
          label="Signing Secret"
          value={form.signingSecret}
          type="password"
          onChange={(v) => setForm({ ...form, signingSecret: v })}
        />
      </div>

      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Both secrets are stored encrypted and are never shown again — there is nothing to reveal
        here later, only something to replace.
      </p>

      <div className="flex items-center gap-3">
        <Button type="button" size="sm" disabled={busy || !complete} onClick={onSave}>
          {busy ? "Saving…" : app?.configured ? "Replace keys" : "Save app"}
        </Button>
        {onCancel && (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] text-muted-foreground">{label}</span>
      <Input
        type={type}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function CopyRow({
  label,
  hint,
  value,
  onError,
}: {
  label: string;
  hint: string;
  value: string;
  onError: (message: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">{label}</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            navigator.clipboard.writeText(value).then(
              () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              },
              () => onError("Couldn't copy — select the URL and copy it manually."),
            )
          }
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="mt-1 break-all font-mono text-[11px]">{value}</p>
      <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{hint}</p>
    </div>
  );
}
