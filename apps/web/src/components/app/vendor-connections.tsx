"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SuccessNote } from "@/components/ui/success-tick";
import { Field, Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { RequestConnection } from "@/components/app/request-connection";
import { cn } from "@/lib/utils";

// Per-agent vendor connections (Aug 2026): extracted whole out of what was
// the Connections page's bucket-B section (Connected/Available vendors +
// the custom-server paste-a-URL form), parameterized by `agentName` instead
// of hardcoding the primary agent. Bucket-B (vendor MCP servers) has always
// been per-agent-DO state architecturally - each agent DO owns its own live
// `this.mcp` connections and its own `enabled_vendors` list - this component
// is what finally lets the UI address a specific one instead of always
// reaching agent_default. Mounted on each agent's own edit page
// (/agents/[name]); the team-wide Connections page keeps only bucket-A
// (paste-a-key credentials, team-shared by design) and LLM keys.
//
// Registering a *new* custom (paste-a-URL) server from here writes team-wide
// metadata/credentials (server.ts's `team.addCustomMcpServer`/
// `setOAuthAppCredential`) but only ever connects it to *this* agent - once
// registered, any other agent's own page lists that same server under
// "Available vendors" with a plain Connect button, no credentials to
// re-enter. That's the whole point of moving this here: connecting vendor V
// to agent A doesn't just enable A, it makes connecting V to agent B a
// single click instead of a repeat of the whole paste-a-key/OAuth-app dance.

type BucketBEntry = {
  id: string;
  label: string;
  connected: boolean;
  state: string | null;
  // Live and advertising its tools, but its OAuth grant is dead - every call
  // 401s. Separate from `connected` on purpose: "never set up" and "set up,
  // and stopped working" need different copy and different buttons.
  broken?: boolean;
  authUrl: string | null;
  error?: string | null;
  isCustom?: boolean;
  logoUrlDark?: string | null;
  logoUrlLight?: string | null;
  needsOAuthApp?: boolean;
  hasOAuthApp?: boolean;
};

// Renders whichever logo variant matches the viewer's current theme -
// `dark:`/light-default Tailwind classes, not JS: this app's dark mode is a
// `.dark` class on <html> (theme-toggle.tsx), applied before first paint
// (theme-script.tsx), so a CSS-only swap has no flash-of-wrong-logo the way
// a useState-driven one briefly would on mount. Falls back to the other
// variant when one is missing (a vendor with only one uploaded logo still
// shows something in both themes, just not theme-correct until the other is
// added) - see PlatformVendorRow's own comment (apps/agent/src/platform.ts)
// for why two variants exist at all.
function VendorLogo({
  dark,
  light,
  className,
}: {
  dark?: string | null;
  light?: string | null;
  className?: string;
}) {
  const darkSrc = dark ?? light;
  const lightSrc = light ?? dark;
  if (!darkSrc && !lightSrc) return null;
  return (
    <>
      {lightSrc && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={lightSrc} alt="" className={cn(className, "dark:hidden")} />
      )}
      {darkSrc && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={darkSrc} alt="" className={cn(className, "hidden dark:block")} />
      )}
    </>
  );
}

type ConnectionsResponse = {
  bucketB?: BucketBEntry[];
  callbackUrl?: string;
  error?: string;
};

/** What the onboarding chat decided this agent needs to reach. Mirrors
 *  apps/agent's RecommendedConnection - `vendorId` non-null means the
 *  deployment already has that vendor set up, so it is one click; null means
 *  the person pastes that vendor's MCP server URL instead. */
export type RecommendedConnection = {
  vendorId: string | null;
  label: string;
  reason: string;
};

export function VendorConnections({
  agentName,
  canManage,
  recommended,
  collapsibleCustomForm = false,
}: {
  agentName: string;
  /** Owner/admin. Every route this component calls (/api/team/mcp/connect,
   *  /disconnect, /custom, /custom/remove, /oauth-app) is owner/admin gated
   *  server-side already; without this the component still rendered all of
   *  those controls to a member, so "Disconnect" and "Remove" were live
   *  buttons whose only possible outcome was a 403. */
  canManage: boolean;
  /** Onboarding passes what the chat asked for, so this renders as "here is
   *  what your agent said it needs" rather than a cold vendor catalog. The
   *  agent edit page passes nothing and is unchanged. Advisory only - a
   *  recommendation renders a card, it never connects anything. */
  recommended?: RecommendedConnection[];
  /** Puts the custom-server form behind a "+" that reopens after each save.
   *  Onboarding wants connections added one at a time, each saved before the
   *  next; the edit page wants the form permanently open, as it always was. */
  collapsibleCustomForm?: boolean;
}) {
  const router = useRouter();

  // Same "read once on mount, then strip the param" shape connections/page.tsx
  // used before this section moved - now reads `connected`/`error` off
  // *this* agent's own page URL, since server.ts's configureSession() now
  // redirects a vendor's OAuth callback back to the agent's Connections tab
  // instead of the team-wide /connections. window.location.search directly, not
  // next/navigation's useSearchParams() - that hook forces a Suspense
  // boundary at build time for a page that's otherwise fully client-rendered
  // (confirmed live on the old /connections page, same reasoning applies
  // here unchanged).
  const [oauthConnected, setOauthConnected] = useState(false);
  const [oauthCallbackError, setOauthCallbackError] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromCallback = params.get("error");
    const connected = params.get("connected");
    if (!fromCallback && !connected) return;
    if (fromCallback) setOauthCallbackError(fromCallback);
    if (connected) setOauthConnected(true);
    // The current path with its query dropped, NOT a path this component
    // names. It is mounted on the Connections tab and inside onboarding's
    // connect step, and a hardcoded destination would teleport one of them
    // somewhere the person never asked to go - the whole point here is to
    // clear `?connected=1` so a refresh doesn't re-announce it.
    router.replace(window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [bucketB, setBucketB] = useState<BucketBEntry[] | null>(null);
  const [callbackUrl, setCallbackUrl] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [connectingVendor, setConnectingVendor] = useState<string | null>(null);
  const [vendorError, setVendorError] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState<string | null>(null);

  const [oauthAppValues, setOauthAppValues] = useState<Record<string, { clientId: string; clientSecret: string }>>({});
  const [oauthAppSubmitting, setOauthAppSubmitting] = useState<string | null>(null);
  const [oauthAppError, setOauthAppError] = useState<Record<string, string>>({});

  const [customName, setCustomName] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [customToken, setCustomToken] = useState("");
  const [customAuthHeaderPrefix, setCustomAuthHeaderPrefix] = useState("");
  const [customAuthMode, setCustomAuthMode] = useState<"none" | "token" | "oauth">("none");
  const [customClientId, setCustomClientId] = useState("");
  const [customClientSecret, setCustomClientSecret] = useState("");
  const [customScopes, setCustomScopes] = useState("");
  const [customSubmitting, setCustomSubmitting] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  // The vendor catalog and the custom-server form, both behind one button.
  const [pickerOpen, setPickerOpen] = useState(false);
  const [callbackCopied, setCallbackCopied] = useState(false);
  // Open by default everywhere except onboarding - see collapsibleCustomForm.
  const [customFormOpen, setCustomFormOpen] = useState(!collapsibleCustomForm);

  const [probedScopes, setProbedScopes] = useState<string[] | null | undefined>(undefined);
  const [probingScopes, setProbingScopes] = useState(false);

  useEffect(() => {
    setProbedScopes(undefined);
    const trimmed = customUrl.trim();
    let valid = false;
    try {
      valid = new URL(trimmed).protocol === "https:";
    } catch {
      valid = false;
    }
    if (!valid) return;
    setProbingScopes(true);
    const handle = setTimeout(() => {
      fetch("/api/team/mcp/probe-scopes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      })
        .then((res) => res.json() as Promise<{ scopesSupported?: string[] | null }>)
        .then((data) => setProbedScopes(data.scopesSupported ?? null))
        .catch(() => setProbedScopes(null))
        .finally(() => setProbingScopes(false));
    }, 500);
    return () => {
      clearTimeout(handle);
      setProbingScopes(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customUrl]);

  function load() {
    fetch(`/api/team/connections?agent=${encodeURIComponent(agentName)}`, { cache: "no-store" })
      .then((res) => res.json() as Promise<ConnectionsResponse>)
      .then((data) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        setBucketB(data.bucketB ?? []);
        setCallbackUrl(data.callbackUrl ?? "");
      })
      .catch(() => setError("Something went wrong — try again."));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentName]);

  async function connectBucketB(vendorId: string) {
    setConnectingVendor(vendorId);
    setVendorError((prev) => ({ ...prev, [vendorId]: "" }));
    const res = await fetch("/api/team/mcp/connect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: vendorId, agentName }),
    });
    const data = (await res.json()) as { authUrl?: string; error?: string };
    setConnectingVendor(null);
    if (!res.ok || data.error) {
      setVendorError((prev) => ({ ...prev, [vendorId]: data.error ?? "request failed" }));
      return;
    }
    if (data.authUrl) {
      window.location.href = data.authUrl;
      return;
    }
    // Closed on success: the only confirmation a non-OAuth connect gets is
    // the vendor moving into "Connected" on the card behind this dialog.
    setPickerOpen(false);
    load();
  }

  async function connectOAuthApp(vendorId: string, e: React.FormEvent) {
    e.preventDefault();
    setOauthAppSubmitting(vendorId);
    setOauthAppError((prev) => ({ ...prev, [vendorId]: "" }));
    const values = oauthAppValues[vendorId] ?? { clientId: "", clientSecret: "" };
    const res = await fetch("/api/team/mcp/oauth-app", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: vendorId, clientId: values.clientId, clientSecret: values.clientSecret, agentName }),
    });
    const data = (await res.json()) as { authUrl?: string; error?: string };
    setOauthAppSubmitting(null);
    if (!res.ok || data.error) {
      setOauthAppError((prev) => ({ ...prev, [vendorId]: data.error ?? "request failed" }));
      return;
    }
    setOauthAppValues((prev) => ({ ...prev, [vendorId]: { clientId: "", clientSecret: "" } }));
    if (data.authUrl) {
      window.location.href = data.authUrl;
      return;
    }
    load();
  }

  async function connectCustomServer(e: React.FormEvent) {
    e.preventDefault();
    setCustomSubmitting(true);
    setCustomError(null);
    const scopesFieldApplies = customAuthMode === "oauth" && !(probedScopes && probedScopes.length > 0);
    const res = await fetch("/api/team/mcp/custom", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: customName,
        url: customUrl,
        token: customAuthMode === "token" ? customToken || undefined : undefined,
        authHeaderPrefix: customAuthMode === "token" ? customAuthHeaderPrefix.trim() || undefined : undefined,
        clientId: customAuthMode === "oauth" ? customClientId || undefined : undefined,
        clientSecret: customAuthMode === "oauth" ? customClientSecret || undefined : undefined,
        scopes: scopesFieldApplies ? customScopes || undefined : undefined,
        agentName,
      }),
    });
    const data = (await res.json()) as { authUrl?: string; error?: string };
    setCustomSubmitting(false);
    if (!res.ok || data.error) {
      setCustomError(data.error ?? "request failed");
      return;
    }
    setCustomName("");
    setCustomUrl("");
    setCustomToken("");
    setCustomAuthHeaderPrefix("");
    setCustomClientId("");
    setCustomClientSecret("");
    setCustomScopes("");
    setCustomAuthMode("none");
    setProbedScopes(undefined);
    // The saved-before-the-next-one rule, made visible: in onboarding the
    // form folds away on success and the "+" comes back, so adding three
    // connections is three explicit saves rather than one ambiguous form
    // that may or may not have been submitted.
    if (collapsibleCustomForm) setCustomFormOpen(false);
    if (data.authUrl) {
      window.location.href = data.authUrl;
      return;
    }
    load();
  }

  async function disconnectBucketB(vendorId: string) {
    if (!confirm(`Disconnect ${vendorId} from this agent?`)) return;
    setDisconnecting(vendorId);
    await fetch("/api/team/mcp/disconnect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: vendorId, agentName }),
    });
    setDisconnecting(null);
    load();
  }

  async function removeCustomServer(vendorId: string) {
    if (!confirm(`Permanently remove "${vendorId}" and its stored credentials for the whole team?`)) return;
    setRemoving(vendorId);
    setVendorError((prev) => ({ ...prev, [vendorId]: "" }));
    const res = await fetch("/api/team/mcp/custom/remove", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: vendorId }),
    });
    const data = (await res.json()) as { error?: string };
    setRemoving(null);
    if (!res.ok || data.error) {
      setVendorError((prev) => ({ ...prev, [vendorId]: data.error ?? "request failed" }));
      return;
    }
    load();
  }

  const connectedB = bucketB?.filter((v) => v.connected) ?? [];
  const availableB = bucketB?.filter((v) => !v.connected) ?? [];
  const loaded = bucketB !== null;

  return (
    <div className="space-y-6">
      {/* Was the word "Connected." in 12px mono. This is one of the few
          moments in a long, manual setup where the person actually gets
          something back, and spending it on a one-word receipt wastes it -
          see success-tick.tsx for why that matters here specifically. */}
      {oauthConnected && (
        <SuccessNote
          title="Connected"
          unlocked={
            <>
              {agentName}&rsquo;s tools just grew. It can use them on its next run — scheduled,
              triggered, or the next time you talk to it.
            </>
          }
        />
      )}
      {oauthCallbackError && (
        <p role="alert" className="border border-err-line bg-err-soft px-3 py-2 font-mono text-xs text-err">
          Connecting failed: {oauthCallbackError}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
          {error}
        </p>
      )}
      {!loaded && !error && <p className="font-mono text-sm text-muted-foreground">Loading…</p>}

      {loaded && (recommended?.length ?? 0) > 0 && (
        <div>
          <h3 className="mb-3 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
            What your agent asked for
          </h3>
          <div className="space-y-3">
            {(recommended ?? []).map((rec) => {
              // The one-click test is done against the LIVE catalog, not
              // against what the model claimed: a vendor can be delisted in
              // the admin dashboard between the chat and this screen, and a
              // Connect button for something no longer there is worse than
              // being told to paste a URL. `vendorId` narrows the search;
              // the label is a last-resort match for a model that named a
              // real catalog vendor without using its id.
              const match =
                (rec.vendorId ? (bucketB ?? []).find((v) => v.id === rec.vendorId) : undefined) ??
                (bucketB ?? []).find((v) => v.label.toLowerCase() === rec.label.toLowerCase());
              return (
                <Card key={`${rec.vendorId ?? "custom"}:${rec.label}`} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-sans text-base font-bold">{match?.label ?? rec.label}</p>
                      {rec.reason && (
                        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                          {rec.reason}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      {match?.connected ? (
                        <Badge tone="ok">connected</Badge>
                      ) : match ? (
                        canManage && (
                          <Button
                            size="sm"
                            disabled={connectingVendor === match.id}
                            onClick={() => connectBucketB(match.id)}
                          >
                            {connectingVendor === match.id ? "Connecting…" : "Connect"}
                          </Button>
                        )
                      ) : (
                        canManage && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              // Not on the one-click list, so this is the
                              // paste-a-URL path. Prefilling the name is the
                              // only thing that can be prefilled honestly -
                              // the URL and its auth mode are facts about the
                              // vendor's server that only the person has.
                              setCustomName(rec.label);
                              setCustomFormOpen(true);
                              setPickerOpen(true);
                            }}
                          >
                            Add it
                          </Button>
                        )
                      )}
                    </div>
                  </div>
                  {!match && (
                    <p className="rounded-lg mt-3 border border-border bg-foreground/[0.03] px-3 py-2 text-[13px] leading-relaxed text-foreground/70">
                      Not one of this deployment&rsquo;s one-click vendors — paste its MCP server
                      URL below and Stranded works out whether it needs nothing, a token, or an
                      OAuth app.
                    </p>
                  )}
                  {match && vendorError[match.id] && (
                    <p role="alert" className="mt-2 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                      {vendorError[match.id]}
                    </p>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {loaded && (
        <>
          <div>
            <h3 className="mb-3 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
              Connected
            </h3>
            {connectedB.length === 0 && (
              <p className="font-mono text-xs text-muted-foreground">Nothing connected yet.</p>
            )}
            <div className="space-y-3">
              {connectedB.map((v) => (
                <Card key={v.id} className="flex items-center justify-between p-4">
                  <div className="flex items-start gap-3">
                    <VendorLogo
                      dark={v.logoUrlDark}
                      light={v.logoUrlLight}
                      className="mt-0.5 h-6 w-6 object-contain"
                    />
                    <div>
                      <p className="font-sans text-base font-bold">{v.label}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <Badge
                          tone={
                            v.broken
                              ? "err"
                              : v.state === "connected" || v.state === "ready"
                                ? "ok"
                                : v.state === "failed"
                                  ? "err"
                                  : "wait"
                          }
                        >
                          {v.broken ? "needs reconnecting" : (v.state ?? "connected")}
                        </Badge>
                        {v.isCustom && <Badge tone="neutral">Custom server</Badge>}
                      </div>
                      {v.broken && (
                        <p className="mt-1 max-w-md text-[13px] leading-relaxed text-err">
                          This connection&apos;s access expired and couldn&apos;t be renewed, so
                          every call to it is being refused. Reconnecting takes a few seconds and
                          keeps everything else about the agent as it is.
                        </p>
                      )}
                      {v.error && (
                        <p className="mt-1 max-w-md font-mono text-xs text-err">{v.error}</p>
                      )}
                      {vendorError[v.id] && (
                        <p className="mt-1 max-w-md font-mono text-xs text-err">
                          {vendorError[v.id]}
                        </p>
                      )}
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex shrink-0 items-center gap-2">
                      {v.broken && (
                        // Same call the Connect button makes - connectVendor
                        // clears the stale connection first, so this is a real
                        // re-consent rather than a retry of a dead grant.
                        <Button
                          size="sm"
                          disabled={connectingVendor === v.id}
                          onClick={() => connectBucketB(v.id)}
                        >
                          {connectingVendor === v.id ? "Reconnecting…" : "Reconnect"}
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={disconnecting === v.id}
                        onClick={() => disconnectBucketB(v.id)}
                      >
                        {disconnecting === v.id ? "Disconnecting…" : "Disconnect"}
                      </Button>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-3 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
              Available vendors
            </h3>
            {/* The whole catalog used to be listed right here, underneath
                whatever this agent had connected. That made the card grow
                with the deployment, and pushed the two things that actually
                describe *this* agent - what it asked for, what it has - under
                a list that is identical on every agent's page. The catalog is
                a room you go into now, not the furniture. */}
            <p className="mb-3 text-[13px] text-muted-foreground">
              {availableB.length === 0
                ? "Everything in this deployment's catalog is already connected here."
                : `${availableB.length} ${availableB.length === 1 ? "vendor" : "vendors"} in this deployment's catalog ${availableB.length === 1 ? "connects" : "connect"} in one click.`}
            </p>
            {/* Shown to members too. Browsing connects nothing - every
                Connect button inside is already behind `canManage` - and
                "what could this agent reach" is a fair question for anyone
                on the team to be able to answer. */}
            <Button variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
              Browse vendors
            </Button>
          </div>

          {/* The end of the vendor list is where somebody whose tool we have
              not built runs out of road - so it is where the way to ask for
              it belongs, not on some settings page they would have to think
              to go looking for. */}
          <RequestConnection />
        </>
      )}

      {/* Everything you can ADD lives in here: the one-click catalog
          and, under it, the paste-a-URL form for a server that is not
          in it. Both are the same job - "give this agent something new
          to reach" - and neither is state worth keeping on the card. */}
      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Connect a vendor"
        description={`One click each, connected to ${agentName}. Anything not listed can be added as a custom MCP server.`}
      >
        <div className="space-y-8">
          <div>
            <h3 className="mb-3 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
              Available vendors
            </h3>
            {availableB.length === 0 && (
              <p className="font-mono text-xs text-muted-foreground">No more vendors available.</p>
            )}
            <div className="space-y-3">
              {availableB.map((v) =>
                v.needsOAuthApp && !v.hasOAuthApp ? (
                  <Card key={v.id} className="p-5">
                    <p className="mb-1 font-sans text-base font-bold">{v.label}</p>
                    <p className="mb-3 text-[13px] text-muted-foreground">
                      Requires your own OAuth app for {v.label} - paste its client ID and secret.
                    </p>
                    <form onSubmit={(e) => connectOAuthApp(v.id, e)} className="space-y-3">
                      <Field label="client id">
                        <Input
                          value={oauthAppValues[v.id]?.clientId ?? ""}
                          onChange={(e) =>
                            setOauthAppValues((prev) => ({
                              ...prev,
                              [v.id]: { clientId: e.target.value, clientSecret: prev[v.id]?.clientSecret ?? "" },
                            }))
                          }
                          required
                        />
                      </Field>
                      <Field label="client secret">
                        <Input
                          type="password"
                          value={oauthAppValues[v.id]?.clientSecret ?? ""}
                          onChange={(e) =>
                            setOauthAppValues((prev) => ({
                              ...prev,
                              [v.id]: { clientId: prev[v.id]?.clientId ?? "", clientSecret: e.target.value },
                            }))
                          }
                          required
                        />
                      </Field>
                      {oauthAppError[v.id] && (
                        <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                          {oauthAppError[v.id]}
                        </p>
                      )}
                      <Button type="submit" size="sm" disabled={oauthAppSubmitting === v.id}>
                        {oauthAppSubmitting === v.id ? "Connecting…" : "Save and connect"}
                      </Button>
                    </form>
                  </Card>
                ) : (
                  <Card key={v.id} className="flex items-center justify-between p-4">
                    <div className="flex items-center gap-3">
                      <VendorLogo dark={v.logoUrlDark} light={v.logoUrlLight} className="h-6 w-6 object-contain" />
                      <div>
                        <p className="font-sans text-base font-bold">{v.label}</p>
                        {v.state && (
                          <Badge tone={v.state === "failed" ? "err" : "wait"} className="mt-1">
                            {v.state}
                          </Badge>
                        )}
                        {v.error && (
                          <p className="mt-1 max-w-md font-mono text-xs text-err">{v.error}</p>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        {canManage && v.isCustom && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={removing === v.id}
                            onClick={() => removeCustomServer(v.id)}
                          >
                            {removing === v.id ? "Removing…" : "Remove"}
                          </Button>
                        )}
                        {canManage && v.state && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={disconnecting === v.id}
                            onClick={() => disconnectBucketB(v.id)}
                          >
                            {disconnecting === v.id ? "Disconnecting…" : "Disconnect"}
                          </Button>
                        )}
                        {canManage && (
                          <Button
                            size="sm"
                            disabled={connectingVendor === v.id}
                            onClick={() => connectBucketB(v.id)}
                          >
                            {connectingVendor === v.id
                              ? "Connecting…"
                              : v.state
                                ? "Retry connect"
                                : "Connect"}
                          </Button>
                        )}
                      </div>
                      {vendorError[v.id] && (
                        <p role="alert" className="mt-2 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                          {vendorError[v.id]}
                        </p>
                      )}
                    </div>
                  </Card>
                ),
              )}
            </div>
          </div>

          {/* Registration form only - nothing here for a member to read, so
              it's dropped entirely rather than shown disabled. */}
          {canManage && (
          <div>
            <h3 className="mb-3 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
              Custom MCP server
            </h3>
            {!customFormOpen && (
              <Button variant="outline" size="sm" onClick={() => setCustomFormOpen(true)}>
                + Add {(bucketB ?? []).some((v) => v.isCustom) ? "another" : "a"} connection
              </Button>
            )}
            {customFormOpen && (
            <Card className="p-5">
              <p className="mb-3 text-[13px] text-muted-foreground">
                Works with any MCP server — paste its URL. Registering it here also connects it to
                this agent; any other agent can then connect the same server in one click, no
                re-entering credentials.
              </p>
              <form onSubmit={connectCustomServer} className="space-y-3">
                <Field label="name">
                  <Input value={customName} onChange={(e) => setCustomName(e.target.value)} required />
                </Field>
                <Field label="url">
                  <Input
                    type="text"
                    placeholder="https://example.com/mcp"
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    required
                  />
                </Field>

                <div>
                  <p className="mb-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                    auth
                  </p>
                  <div className="flex gap-2">
                    {(["none", "token", "oauth"] as const).map((mode) => (
                      <Button
                        key={mode}
                        type="button"
                        size="sm"
                        variant={customAuthMode === mode ? "default" : "outline"}
                        onClick={() => setCustomAuthMode(mode)}
                      >
                        {mode === "none" ? "None" : mode === "token" ? "Bearer token" : "OAuth app"}
                      </Button>
                    ))}
                  </div>
                </div>

                {customAuthMode === "token" && (
                  <>
                    <Field label="token">
                      <Input
                        type="password"
                        value={customToken}
                        onChange={(e) => setCustomToken(e.target.value)}
                        required
                      />
                    </Field>
                    <Field label="authorization scheme (optional, defaults to Bearer)">
                      <Input
                        placeholder="Bearer"
                        value={customAuthHeaderPrefix}
                        onChange={(e) => setCustomAuthHeaderPrefix(e.target.value)}
                      />
                    </Field>
                    <p className="-mt-2 text-[13px] leading-relaxed text-muted-foreground">
                      Most servers send this as <code>Authorization: Bearer &lt;token&gt;</code>. A few
                      reserve &quot;Bearer&quot; for their own OAuth tokens and expect something else —
                      e.g. Sentry&apos;s remote MCP server (mcp.sentry.dev) wants{" "}
                      <code>Sentry-Bearer</code>.
                    </p>
                  </>
                )}

                {customAuthMode === "oauth" && (
                  <div className="rounded-lg space-y-3 border border-border bg-sunken p-3">
                    {callbackUrl && (
                      <div>
                        <p className="mb-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                          redirect uri
                        </p>
                        <div className="flex items-center gap-2">
                          <code className="rounded-lg flex-1 break-all border border-border bg-card px-2 py-1.5 font-mono text-xs">
                            {callbackUrl}
                          </code>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(callbackUrl);
                                setCallbackCopied(true);
                                setTimeout(() => setCallbackCopied(false), 2000);
                              } catch {
                                // Clipboard access can be denied by the
                                // browser - the URL is still selectable text
                                // right above this button either way.
                              }
                            }}
                          >
                            {callbackCopied ? "Copied" : "Copy"}
                          </Button>
                        </div>
                        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                          Paste this into your OAuth app&apos;s redirect URI field before connecting.
                        </p>
                      </div>
                    )}
                    <Field label="client id">
                      <Input
                        value={customClientId}
                        onChange={(e) => setCustomClientId(e.target.value)}
                        required
                      />
                    </Field>
                    <Field label="client secret">
                      <Input
                        type="password"
                        value={customClientSecret}
                        onChange={(e) => setCustomClientSecret(e.target.value)}
                        required
                      />
                    </Field>
                    {probingScopes ? (
                      <p className="font-mono text-xs text-muted-foreground">Checking supported scopes…</p>
                    ) : probedScopes && probedScopes.length > 0 ? (
                      <div>
                        <p className="mb-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                          scopes (set by this server)
                        </p>
                        <p className="rounded-lg border border-border bg-card px-2 py-1.5 font-mono text-xs">
                          {probedScopes.join(", ")}
                        </p>
                      </div>
                    ) : (
                      <Field label="scopes (optional, comma-separated)">
                        <Input
                          placeholder="repo, read:org"
                          value={customScopes}
                          onChange={(e) => setCustomScopes(e.target.value)}
                        />
                      </Field>
                    )}
                  </div>
                )}

                {customError && (
                  <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                    {customError}
                  </p>
                )}
                <div className="flex items-center gap-3">
                  <Button type="submit" size="sm" disabled={customSubmitting}>
                    {customSubmitting ? "Connecting…" : "Connect"}
                  </Button>
                  {collapsibleCustomForm && (
                    <button
                      type="button"
                      onClick={() => setCustomFormOpen(false)}
                      className="font-mono text-xs uppercase tracking-widest text-muted-foreground underline-offset-4 hover:underline"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </Card>
            )}
          </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
