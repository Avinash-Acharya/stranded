"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { LlmKeyForm, type LlmProvider } from "@/components/app/llm-key-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";

// Task 9 of the onboarding redesign: the Connections screen (brief item 4) -
// what's connected (either bucket, with disconnect), what bucket-A tools are
// still available (a paste-a-key form built from step 2's generalized
// catalog, not a hardcoded Sentry form), and what bucket-B vendors are still
// available (one-click connect, GitHub only - per the plan, no new vendors
// added speculatively). Reachable from onboarding's tool-connect step and
// from /agents/[name]'s tools section (both link here) and from the chat
// confirm-card when a proposed task needs a tool that isn't connected yet
// (propose-config-card.tsx).

type BucketAEntry = {
  id: string;
  label: string;
  fields: string[];
  connected: boolean;
  /** Non-secret fields only (e.g. Sentry's org/project), never the token -
   *  null while unconnected. */
  details: Record<string, string> | null;
  /** One-line disclosure shown under this provider's unconnected paste form
   *  (e.g. IMAP's app password grants far more access than the one tool
   *  that uses it) - null for providers that don't need one. */
  warning: string | null;
};
type BucketBEntry = {
  id: string;
  label: string;
  connected: boolean;
  state: string | null;
  authUrl: string | null;
  // Bucket B (KB §8.7): the SDK's own sanitized connection-failure message,
  // when the live state is "failed" (or carries a stale one from a prior
  // attempt) - rendered verbatim rather than a generic "Connection failed",
  // since redirect-URI/scope/issuer-metadata mismatches are only debuggable
  // from the real error text.
  error?: string | null;
  // Final verdict on tool connectivity (Aug 2026), Part 2 "Custom servers":
  // true for a paste-a-URL entry (no catalog row), false for a built-in
  // vendor - both connect through the same path, this only changes what the
  // UI shows.
  isCustom?: boolean;
  // Admin dashboard (apps/admin): an R2-hosted logo URL for a vendor added
  // through it - null for the static catalog (github) and for custom
  // (paste-a-URL) servers, same as before this field existed.
  logoUrl?: string | null;
  // Bucket B (KB §8.2): true for a catalog vendor whose client id/secret has
  // to come from this team's own vault rather than ours - shows a
  // paste-your-app form instead of a plain Connect button until
  // `hasOAuthApp` is true. No catalog vendor uses this yet (see
  // mcp-servers.ts), so both are always false/undefined today.
  needsOAuthApp?: boolean;
  hasOAuthApp?: boolean;
};
// Per-agent model selection (Aug 2026): one team can now hold more than one
// LLM credential - the always-present default (id "llm") plus any named
// ones added from this page - so this is a list, not the single `LlmEntry`
// it replaces. Fed by GET /api/team/llm-configs, not
// /api/team/connections (which still returns bucketA/bucketB/callbackUrl
// only - unchanged, since nothing else there needed to grow).
type LlmConfigEntry = { id: string; name: string; provider: string; model: string; baseURL?: string };
type ConnectionsResponse = {
  bucketA?: BucketAEntry[];
  bucketB?: BucketBEntry[];
  // Bucket B (KB §8.7): the one fixed redirect URI every OAuth-app vendor -
  // catalog or custom - must be registered with. Shown on the custom-server
  // OAuth form so a customer can paste it into their own app's settings
  // before the first connect attempt, not after it fails.
  callbackUrl?: string;
  error?: string;
};

export default function ConnectionsPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();

  // Live-caught 2026-08-28: a vendor OAuth callback that actually failed
  // server-side (expired code, state/PKCE mismatch, the vendor rejecting it)
  // used to look identical to success - both landed here with nothing to
  // tell them apart, so a real failure just showed as a connection stuck in
  // "authenticating" forever with zero explanation. The agent Worker's
  // errorRedirect now carries `?error=<message>` (server.ts's
  // configureSession) - read once on mount, shown below, then stripped from
  // the URL so refreshing this page doesn't keep re-showing a stale error.
  // Reads window.location.search directly rather than next/navigation's
  // useSearchParams(): that hook forces this page into a <Suspense> boundary
  // for static prerendering (confirmed live - the build failed with
  // "useSearchParams() should be wrapped in a suspense boundary" the first
  // time this was added) even though this page is already fully
  // client-rendered (session/org-gated) with nothing to statically prerender.
  const [oauthCallbackError, setOauthCallbackError] = useState<string | null>(null);
  useEffect(() => {
    const fromCallback = new URLSearchParams(window.location.search).get("error");
    if (!fromCallback) return;
    setOauthCallbackError(fromCallback);
    router.replace("/connections");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [bucketA, setBucketA] = useState<BucketAEntry[] | null>(null);
  const [bucketB, setBucketB] = useState<BucketBEntry[] | null>(null);
  const [callbackUrl, setCallbackUrl] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  // Per-agent model selection: every stored LLM credential, default first.
  // `editingLlmKey` (an id, or "new" for the add-another-model flow, or
  // null) opens the full LlmKeyForm card - the "empty box, must validate
  // before the old one is touched" flow, same as onboarding. `editingLlmId`
  // opens the lighter "change model only" card instead - mutually exclusive
  // per row, so a card never shows both forms at once.
  const [llmConfigs, setLlmConfigs] = useState<LlmConfigEntry[] | null>(null);
  const [editingLlmKey, setEditingLlmKey] = useState<string | "new" | null>(null);
  const [editingLlmModelId, setEditingLlmModelId] = useState<string | null>(null);
  const [modelChoices, setModelChoices] = useState<Record<string, string[]>>({});
  const [modelChoiceLoading, setModelChoiceLoading] = useState<string | null>(null);
  const [modelChoiceError, setModelChoiceError] = useState<Record<string, string>>({});
  const [selectedModelChoice, setSelectedModelChoice] = useState<Record<string, string>>({});
  const [modelSaving, setModelSaving] = useState<string | null>(null);
  const [llmDeleting, setLlmDeleting] = useState<string | null>(null);

  // Per-bucket-A-provider paste form state, keyed by provider id, so more
  // than one unconnected provider can have its own form open without
  // colliding.
  const [formValues, setFormValues] = useState<Record<string, Record<string, string>>>({});
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<Record<string, string>>({});
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [connectingVendor, setConnectingVendor] = useState<string | null>(null);
  const [vendorError, setVendorError] = useState<Record<string, string>>({});

  // Bucket B (KB §8.2): the paste-your-own-OAuth-app form's state, keyed by
  // vendor id like formValues above - separate fields since it's always
  // exactly clientId + clientSecret, never a per-provider field list.
  const [oauthAppValues, setOauthAppValues] = useState<Record<string, { clientId: string; clientSecret: string }>>({});
  const [oauthAppSubmitting, setOauthAppSubmitting] = useState<string | null>(null);
  const [oauthAppError, setOauthAppError] = useState<Record<string, string>>({});

  // Final verdict on tool connectivity (Aug 2026), Part 2 "Custom servers":
  // the paste-a-URL form's own state, separate from the bucket-A/bucket-B
  // state above since it doesn't map to an existing catalog entry.
  const [customName, setCustomName] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [customToken, setCustomToken] = useState("");
  // Bucket B for custom servers (Aug 2026): one form, one auth-mode toggle -
  // "oauth" reveals clientId/clientSecret/scopes below instead of a second,
  // separate form.
  const [customAuthMode, setCustomAuthMode] = useState<"none" | "token" | "oauth">("none");
  const [customClientId, setCustomClientId] = useState("");
  const [customClientSecret, setCustomClientSecret] = useState("");
  const [customScopes, setCustomScopes] = useState("");
  const [customSubmitting, setCustomSubmitting] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);
  const [callbackCopied, setCallbackCopied] = useState(false);

  // Progressive form (Aug 2026): probe the pasted URL's RFC 9728
  // protected-resource metadata as soon as it looks like a real URL, rather
  // than waiting until connect time to find out whether a scopes field was
  // ever going to matter. undefined = not probed (or probe still running);
  // an array (possibly empty) = the vendor publishes scopes_supported, so
  // the free-text field is skipped in favor of showing what was discovered;
  // null = probed, nothing published, so the field is the only source and
  // stays.
  const [probedScopes, setProbedScopes] = useState<string[] | null | undefined>(undefined);
  const [probingScopes, setProbingScopes] = useState(false);

  // Debounced probe, keyed on the URL alone (not the auth-mode toggle) so
  // switching into "oauth" mode after typing a URL shows the right thing
  // immediately instead of waiting on a fresh round trip. Resets to
  // "not probed" on every keystroke so a stale result from a previous URL
  // can never be shown against a different one.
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
    // Explicit no-store (Aug 2026): a vendor's real state changes from one
    // wake of the same agent DO to the next (see server.ts's connectVendor),
    // so a cached response here can show a state that was already true a
    // moment ago and no longer is - cheap to rule out even though no actual
    // cache hit was confirmed live.
    fetch("/api/team/connections", { cache: "no-store" })
      .then((res) => res.json() as Promise<ConnectionsResponse>)
      .then((data) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        setBucketA(data.bucketA ?? []);
        setBucketB(data.bucketB ?? []);
        setCallbackUrl(data.callbackUrl ?? "");
      })
      .catch(() => setError("Something went wrong — try again."));
  }

  function loadLlmConfigs() {
    fetch("/api/team/llm-configs")
      .then((res) => res.json() as Promise<{ configs?: LlmConfigEntry[]; error?: string }>)
      .then((data) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        setLlmConfigs(data.configs ?? []);
      })
      .catch(() => setError("Something went wrong — try again."));
  }

  useEffect(() => {
    if (org) {
      load();
      loadLlmConfigs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org]);

  // Per-agent model selection: "Change model" opens this lighter flow
  // instead of the full LlmKeyForm - loads the real model list for the
  // config's *already-stored* key (GET .../models never sends or re-asks
  // for the key itself), so switching models never requires re-entering it.
  async function openChangeModel(config: LlmConfigEntry) {
    setEditingLlmKey(null);
    setEditingLlmModelId(config.id);
    setModelChoiceError((prev) => ({ ...prev, [config.id]: "" }));
    if (modelChoices[config.id]) return;
    setModelChoiceLoading(config.id);
    const res = await fetch(`/api/team/llm-configs/${encodeURIComponent(config.id)}/models`);
    const data = (await res.json()) as { models?: string[]; error?: string };
    setModelChoiceLoading(null);
    if (!res.ok || !data.models) {
      setModelChoiceError((prev) => ({ ...prev, [config.id]: data.error ?? "could not load models" }));
      return;
    }
    setModelChoices((prev) => ({ ...prev, [config.id]: data.models! }));
    setSelectedModelChoice((prev) => ({
      ...prev,
      [config.id]: data.models!.includes(config.model) ? config.model : data.models![0],
    }));
  }

  async function saveModelChoice(id: string, e: React.FormEvent) {
    e.preventDefault();
    setModelSaving(id);
    setModelChoiceError((prev) => ({ ...prev, [id]: "" }));
    const res = await fetch(`/api/team/llm-configs/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: selectedModelChoice[id] }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    setModelSaving(null);
    if (!res.ok || !data.ok) {
      setModelChoiceError((prev) => ({ ...prev, [id]: data.error ?? "request failed" }));
      return;
    }
    setEditingLlmModelId(null);
    loadLlmConfigs();
  }

  async function deleteLlmConfig(id: string) {
    if (!confirm("Remove this LLM config? Any agent using it falls back to the default key.")) return;
    setLlmDeleting(id);
    await fetch(`/api/team/llm-configs/${encodeURIComponent(id)}`, { method: "DELETE" });
    setLlmDeleting(null);
    loadLlmConfigs();
  }

  function setField(providerId: string, field: string, value: string) {
    setFormValues((prev) => ({
      ...prev,
      [providerId]: { ...prev[providerId], [field]: value },
    }));
  }

  async function connectBucketA(provider: BucketAEntry, e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(provider.id);
    setSubmitError((prev) => ({ ...prev, [provider.id]: "" }));
    const values = formValues[provider.id] ?? {};
    const res = await fetch("/api/team/credential", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider: provider.id, ...values }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    setSubmitting(null);
    if (!res.ok || !data.ok) {
      setSubmitError((prev) => ({ ...prev, [provider.id]: data.error ?? "request failed" }));
      return;
    }
    setFormValues((prev) => ({ ...prev, [provider.id]: {} }));
    load();
  }

  async function disconnectBucketA(providerId: string) {
    if (!confirm(`Disconnect ${providerId}?`)) return;
    setDisconnecting(providerId);
    await fetch(`/api/team/credential/${encodeURIComponent(providerId)}`, { method: "DELETE" });
    setDisconnecting(null);
    load();
  }

  async function connectBucketB(vendorId: string) {
    setConnectingVendor(vendorId);
    setVendorError((prev) => ({ ...prev, [vendorId]: "" }));
    const res = await fetch("/api/team/mcp/connect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: vendorId }),
    });
    const data = (await res.json()) as { authUrl?: string; error?: string };
    setConnectingVendor(null);
    if (!res.ok || data.error) {
      setVendorError((prev) => ({ ...prev, [vendorId]: data.error ?? "request failed" }));
      return;
    }
    // OAuth vendors return a consent URL a real human has to open - a
    // header-auth vendor (none wired today) would just return connected.
    if (data.authUrl) {
      window.location.href = data.authUrl;
      return;
    }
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
      body: JSON.stringify({ id: vendorId, clientId: values.clientId, clientSecret: values.clientSecret }),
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
    // The vendor's own published scopes win at connect time regardless
    // (KB §8.7 - the SDK prioritizes resourceMetadata.scopes_supported over
    // our clientMetadata.scope override), so there's nothing to gain from
    // submitting the free-text field when the probe already found a
    // published list - it would be decorative there too, just server-side
    // instead of client-side.
    const scopesFieldApplies = customAuthMode === "oauth" && !(probedScopes && probedScopes.length > 0);
    const res = await fetch("/api/team/mcp/custom", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: customName,
        url: customUrl,
        token: customAuthMode === "token" ? customToken || undefined : undefined,
        clientId: customAuthMode === "oauth" ? customClientId || undefined : undefined,
        clientSecret: customAuthMode === "oauth" ? customClientSecret || undefined : undefined,
        scopes: scopesFieldApplies ? customScopes || undefined : undefined,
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
    setCustomClientId("");
    setCustomClientSecret("");
    setCustomScopes("");
    setCustomAuthMode("none");
    setProbedScopes(undefined);
    // An OAuth custom server returns a consent URL, same as a catalog
    // vendor - a human has to open it to finish the connection.
    if (data.authUrl) {
      window.location.href = data.authUrl;
      return;
    }
    load();
  }

  async function disconnectBucketB(vendorId: string) {
    if (!confirm(`Disconnect ${vendorId}?`)) return;
    setDisconnecting(vendorId);
    await fetch("/api/team/mcp/disconnect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: vendorId }),
    });
    setDisconnecting(null);
    load();
  }

  if (sessionPending || orgPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }
  if (!org) {
    router.push("/org");
    return null;
  }

  const connectedA = bucketA?.filter((p) => p.connected) ?? [];
  const availableA = bucketA?.filter((p) => !p.connected) ?? [];
  const connectedB = bucketB?.filter((v) => v.connected) ?? [];
  const availableB = bucketB?.filter((v) => !v.connected) ?? [];
  const loaded = bucketA !== null && bucketB !== null && llmConfigs !== null;

  return (
    <AppShell>
      <PageHeader
        eyebrow="Tools"
        title="Connections"
        action={
          <Button variant="outline" size="sm" onClick={load}>
            Refresh
          </Button>
        }
      />

      {oauthCallbackError && (
        <p role="alert" className="mb-4 border border-red-700 bg-red-50 px-3 py-2 font-mono text-xs text-red-700">
          Connecting failed: {oauthCallbackError}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 font-mono text-xs text-red-700">
          {error}
        </p>
      )}
      {!loaded && !error && <p className="font-mono text-sm text-gray-500">Loading…</p>}

      {loaded && (
        <div className="max-w-2xl space-y-8">
          <section>
            <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-gray-500">
              LLM keys
            </h2>
            <p className="mb-4 font-mono text-[11px] leading-relaxed text-gray-500">
              Every agent uses the default key unless its own edit page points it at a
              different one - a different model off the same key, or a different key
              entirely.
            </p>

            {llmConfigs.length === 0 && editingLlmKey !== "new-default" && (
              <Card className="p-5">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-sm text-gray-500">No LLM key connected yet.</p>
                  <Button variant="outline" size="sm" onClick={() => setEditingLlmKey("new-default")}>
                    Add key
                  </Button>
                </div>
              </Card>
            )}
            {llmConfigs.length === 0 && editingLlmKey === "new-default" && (
              <Card className="p-5">
                <LlmKeyForm
                  submitLabel="Save key"
                  onSaved={() => {
                    setEditingLlmKey(null);
                    loadLlmConfigs();
                  }}
                />
              </Card>
            )}

            <div className="space-y-4">
              {llmConfigs.map((config) => (
                <Card key={config.id} className="p-5">
                  {editingLlmKey === config.id ? (
                    <>
                      <p className="mb-3 font-sans text-base font-bold">{config.name}</p>
                      <LlmKeyForm
                        initialProvider={config.provider as LlmProvider}
                        initialBaseURL={config.baseURL ?? ""}
                        initialName={config.name}
                        submitLabel="Save new key"
                        endpoint={`/api/team/llm-configs/${encodeURIComponent(config.id)}`}
                        method="PATCH"
                        onSaved={() => {
                          setEditingLlmKey(null);
                          loadLlmConfigs();
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setEditingLlmKey(null)}
                        className="mt-3 font-mono text-xs uppercase tracking-widest text-gray-500 underline-offset-4 hover:underline"
                      >
                        Cancel
                      </button>
                    </>
                  ) : editingLlmModelId === config.id ? (
                    <>
                      <p className="mb-3 font-sans text-base font-bold">{config.name}</p>
                      {modelChoiceLoading === config.id && (
                        <p className="font-mono text-xs uppercase tracking-widest text-gray-500">
                          Loading models…
                        </p>
                      )}
                      {modelChoices[config.id] && (
                        <form onSubmit={(e) => saveModelChoice(config.id, e)} className="space-y-3">
                          <Field label="Model">
                            <Select
                              value={selectedModelChoice[config.id] ?? ""}
                              onChange={(e) =>
                                setSelectedModelChoice((prev) => ({ ...prev, [config.id]: e.target.value }))
                              }
                            >
                              {modelChoices[config.id].map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </Select>
                          </Field>
                          {modelChoiceError[config.id] && (
                            <p role="alert" className="font-mono text-xs text-red-700">
                              {modelChoiceError[config.id]}
                            </p>
                          )}
                          <div className="flex items-center gap-3">
                            <Button type="submit" size="sm" disabled={modelSaving === config.id}>
                              {modelSaving === config.id ? "Saving…" : "Save model"}
                            </Button>
                            <button
                              type="button"
                              onClick={() => setEditingLlmModelId(null)}
                              className="font-mono text-xs uppercase tracking-widest text-gray-500 underline-offset-4 hover:underline"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                      {!modelChoiceLoading && !modelChoices[config.id] && modelChoiceError[config.id] && (
                        <p role="alert" className="font-mono text-xs text-red-700">
                          {modelChoiceError[config.id]}
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-sans text-base font-bold">{config.name}</p>
                        <p className="mt-1 font-mono text-xs text-gray-500">
                          {config.provider} · {config.model}
                        </p>
                        {config.baseURL && (
                          <p className="mt-1 font-mono text-xs text-gray-400">{config.baseURL}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => openChangeModel(config)}>
                          Change model
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setEditingLlmKey(config.id)}>
                          Change key
                        </Button>
                        {config.id !== "llm" && (
                          <button
                            type="button"
                            disabled={llmDeleting === config.id}
                            onClick={() => deleteLlmConfig(config.id)}
                            className="font-mono text-xs uppercase tracking-widest text-red-700 underline-offset-4 hover:underline"
                          >
                            {llmDeleting === config.id ? "Removing…" : "Remove"}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </Card>
              ))}

              {llmConfigs.length > 0 &&
                (editingLlmKey === "new-named" ? (
                  <Card className="p-5">
                    <LlmKeyForm
                      submitLabel="Save"
                      endpoint="/api/team/llm-configs"
                      method="POST"
                      showNameField
                      onSaved={() => {
                        setEditingLlmKey(null);
                        loadLlmConfigs();
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setEditingLlmKey(null)}
                      className="mt-3 font-mono text-xs uppercase tracking-widest text-gray-500 underline-offset-4 hover:underline"
                    >
                      Cancel
                    </button>
                  </Card>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => setEditingLlmKey("new-named")}>
                    + Add another model
                  </Button>
                ))}
            </div>
          </section>

          <section>
            <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-gray-500">
              Connected
            </h2>
            {connectedA.length === 0 && connectedB.length === 0 && (
              <p className="font-mono text-xs text-gray-500">Nothing connected yet.</p>
            )}
            <div className="space-y-3">
              {connectedA.map((p) => (
                <Card key={p.id} className="flex items-center justify-between p-4">
                  <div>
                    <p className="font-sans text-base font-bold">{p.label}</p>
                    <Badge tone="ok" className="mt-1">
                      Connected
                    </Badge>
                    {/* Never the token - just what was pasted alongside it
                        (e.g. Sentry's org/project), so a wrong-but-valid
                        pairing (still connects fine, just points at the
                        wrong project) is visible here instead of only
                        showing "Connected" either way. */}
                    {p.details && (
                      <p className="mt-1 font-mono text-xs text-gray-500">
                        {Object.entries(p.details)
                          .map(([key, value]) => `${key}: ${value}`)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={disconnecting === p.id}
                    onClick={() => disconnectBucketA(p.id)}
                  >
                    {disconnecting === p.id ? "Disconnecting…" : "Disconnect"}
                  </Button>
                </Card>
              ))}
              {connectedB.map((v) => (
                <Card key={v.id} className="flex items-center justify-between p-4">
                  <div className="flex items-start gap-3">
                    {v.logoUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={v.logoUrl} alt="" className="mt-0.5 h-6 w-6 object-contain" />
                    )}
                    <div>
                    <p className="font-sans text-base font-bold">{v.label}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <Badge tone={v.state === "connected" || v.state === "ready" ? "ok" : v.state === "failed" ? "err" : "wait"}>
                        {v.state ?? "connected"}
                      </Badge>
                      {v.isCustom && <Badge tone="neutral">Custom server</Badge>}
                    </div>
                    {/* Rendered verbatim, not replaced with a generic
                        "Connection failed" - a redirect-URI mismatch, a
                        rejected scope, and an issuer-metadata mismatch are
                        indistinguishable without the real text. React's
                        default text-content escaping (this isn't
                        dangerouslySetInnerHTML) is what makes this safe. */}
                    {v.error && (
                      <p className="mt-1 max-w-md font-mono text-xs text-red-700">{v.error}</p>
                    )}
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={disconnecting === v.id}
                    onClick={() => disconnectBucketB(v.id)}
                  >
                    {disconnecting === v.id ? "Disconnecting…" : "Disconnect"}
                  </Button>
                </Card>
              ))}
            </div>
          </section>

          <section>
            <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-gray-500">
              Available tools
            </h2>
            {availableA.length === 0 && (
              <p className="mb-4 font-mono text-xs text-gray-500">
                No more bucket-A tools available.
              </p>
            )}
            <div className="space-y-4">
              {availableA.map((p) => (
                <Card key={p.id} className="p-5">
                  <p className="mb-3 font-sans text-base font-bold">{p.label}</p>
                  {p.warning && (
                    <p className="mb-3 border border-black/10 bg-black/[0.03] px-3 py-2 font-mono text-[11px] leading-relaxed text-gray-600">
                      {p.warning}
                    </p>
                  )}
                  <form onSubmit={(e) => connectBucketA(p, e)} className="space-y-3">
                    {p.fields.map((field) => (
                      <Field key={field} label={field}>
                        <Input
                          type={/token|password|secret/i.test(field) ? "password" : "text"}
                          placeholder={p.id === "imap" && field === "port" ? "993" : undefined}
                          value={formValues[p.id]?.[field] ?? ""}
                          onChange={(e) => setField(p.id, field, e.target.value)}
                          required
                        />
                      </Field>
                    ))}
                    {submitError[p.id] && (
                      <p role="alert" className="font-mono text-xs text-red-700">
                        {submitError[p.id]}
                      </p>
                    )}
                    <Button type="submit" size="sm" disabled={submitting === p.id}>
                      {submitting === p.id ? "Checking…" : "Connect"}
                    </Button>
                  </form>
                </Card>
              ))}
            </div>
          </section>

          <section>
            <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-gray-500">
              Available vendors
            </h2>
            {availableB.length === 0 && (
              <p className="font-mono text-xs text-gray-500">No more vendors available.</p>
            )}
            <div className="space-y-3">
              {availableB.map((v) =>
                // Bucket B (KB §8.2): this vendor's client id/secret has to
                // come from the team's own OAuth app, not ours - show that
                // paste form instead of a plain Connect button until one's
                // on file, then fall through to the normal Connect button
                // below (which will now succeed).
                v.needsOAuthApp && !v.hasOAuthApp ? (
                  <Card key={v.id} className="p-5">
                    <p className="mb-1 font-sans text-base font-bold">{v.label}</p>
                    <p className="mb-3 font-mono text-xs text-gray-500">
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
                        <p role="alert" className="font-mono text-xs text-red-700">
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
                      {v.logoUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={v.logoUrl} alt="" className="h-6 w-6 object-contain" />
                      )}
                      <div>
                        <p className="font-sans text-base font-bold">{v.label}</p>
                        {/* Live-caught 2026-08-28: a vendor stuck mid-OAuth
                            (or one that failed outright) still has a storage
                            row, so it lands here rather than "Connected" -
                            same state/error info the connected card shows,
                            so it's clear this isn't a first-time connect. */}
                        {v.state && (
                          <Badge tone={v.state === "failed" ? "err" : "wait"} className="mt-1">
                            {v.state}
                          </Badge>
                        )}
                        {v.error && (
                          <p className="mt-1 max-w-md font-mono text-xs text-red-700">{v.error}</p>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        {/* Live-caught 2026-08-28: moving a stuck row out of
                            "Connected" (above) into this section dropped its
                            only way to clear the row entirely - Retry connect
                            re-tries, it doesn't remove. Same disconnect call
                            the connected card uses, so a stuck custom OAuth
                            server can be wiped and re-added from scratch, not
                            just re-attempted in place. */}
                        {v.state && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={disconnecting === v.id}
                            onClick={() => disconnectBucketB(v.id)}
                          >
                            {disconnecting === v.id ? "Disconnecting…" : "Disconnect"}
                          </Button>
                        )}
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
                      </div>
                      {vendorError[v.id] && (
                        <p role="alert" className="mt-2 font-mono text-xs text-red-700">
                          {vendorError[v.id]}
                        </p>
                      )}
                    </div>
                  </Card>
                ),
              )}
            </div>
          </section>

          <section>
            <h2 className="mb-3 font-mono text-[10px] uppercase tracking-widest text-gray-500">
              Custom MCP server
            </h2>
            <Card className="p-5">
              <p className="mb-3 font-mono text-xs text-gray-500">
                Works with any MCP server — paste its URL.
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

                {/* Bucket B for custom servers (Aug 2026): one form, one
                    auth-mode toggle - the OAuth fields below only exist in
                    the DOM (and only get submitted) once "OAuth app" is
                    picked, same "shown only when the user picks OAuth"
                    instruction the token field already followed
                    implicitly. */}
                <div>
                  <p className="mb-1 font-mono text-[10px] uppercase tracking-widest text-gray-500">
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
                  <Field label="token">
                    <Input
                      type="password"
                      value={customToken}
                      onChange={(e) => setCustomToken(e.target.value)}
                      required
                    />
                  </Field>
                )}

                {customAuthMode === "oauth" && (
                  <div className="space-y-3 border border-black/10 bg-black/[0.02] p-3">
                    {callbackUrl && (
                      <div>
                        <p className="mb-1 font-mono text-[10px] uppercase tracking-widest text-gray-500">
                          redirect uri
                        </p>
                        <div className="flex items-center gap-2">
                          <code className="flex-1 break-all border border-black/20 bg-white px-2 py-1.5 font-mono text-xs">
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
                        <p className="mt-1 font-mono text-[11px] leading-relaxed text-gray-500">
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
                    {/* Progressive form (Aug 2026): the URL was probed as
                        soon as it was typed (the effect above), so by the
                        time this section is visible the answer is usually
                        already in. A server that publishes its own scopes
                        makes the free-text field pointless - it would be
                        overridden at connect time regardless (KB §8.7) - so
                        show what was discovered, read-only, instead of
                        asking for input that can't take effect. */}
                    {probingScopes ? (
                      <p className="font-mono text-xs text-gray-500">Checking supported scopes…</p>
                    ) : probedScopes && probedScopes.length > 0 ? (
                      <div>
                        <p className="mb-1 font-mono text-[10px] uppercase tracking-widest text-gray-500">
                          scopes (set by this server)
                        </p>
                        <p className="border border-black/20 bg-white px-2 py-1.5 font-mono text-xs">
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
                  <p role="alert" className="font-mono text-xs text-red-700">
                    {customError}
                  </p>
                )}
                <Button type="submit" size="sm" disabled={customSubmitting}>
                  {customSubmitting ? "Connecting…" : "Connect"}
                </Button>
              </form>
            </Card>
          </section>
        </div>
      )}
    </AppShell>
  );
}
