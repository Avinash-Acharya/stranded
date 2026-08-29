"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { LlmKeyForm, type LlmProvider } from "@/components/app/llm-key-form";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";

// Task 9 of the onboarding redesign: the Connections screen (brief item 4) -
// what's connected (bucket-A, with disconnect), what bucket-A tools are
// still available (a paste-a-key form built from step 2's generalized
// catalog, not a hardcoded Sentry form), plus every team LLM key. Reachable
// from onboarding's tool-connect step and from /agents/[name]'s tools
// section (both link here) and from the chat confirm-card when a proposed
// task needs a tool that isn't connected yet (propose-config-card.tsx).
//
// Per-agent vendor connections (Aug 2026): bucket-B (vendor MCP servers,
// GitHub/Sentry/custom paste-a-URL) used to live on this page too, but it
// was always per-agent-DO state underneath - every "Connect" here silently
// only ever addressed agent_default, with no way to connect a second agent
// at all. That whole section (Connected/Available vendors, the custom-server
// form) moved to each agent's own edit page instead
// (components/app/vendor-connections.tsx), where "which agent is this for"
// is unambiguous because you're already looking at that agent. Bucket-A
// (paste-a-key credentials) stays here since it really is team-shared, not
// per-agent.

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
// Per-agent model selection (Aug 2026): one team can now hold more than one
// LLM credential - the always-present default (id "llm") plus any named
// ones added from this page - so this is a list, not the single `LlmEntry`
// it replaces. Fed by GET /api/team/llm-configs, not
// /api/team/connections (which still returns bucketA/callbackUrl - bucketB
// moved off this page's read entirely, see the module comment above).
type LlmConfigEntry = { id: string; name: string; provider: string; model: string; baseURL?: string };
type ConnectionsResponse = {
  bucketA?: BucketAEntry[];
  error?: string;
};

export default function ConnectionsPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();

  const [bucketA, setBucketA] = useState<BucketAEntry[] | null>(null);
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

  function load() {
    fetch("/api/team/connections", { cache: "no-store" })
      .then((res) => res.json() as Promise<ConnectionsResponse>)
      .then((data) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        setBucketA(data.bucketA ?? []);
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
  const loaded = bucketA !== null && llmConfigs !== null;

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
                        providerLocked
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
            {connectedA.length === 0 && (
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
              Vendor connections (GitHub, Sentry, custom MCP servers)
            </h2>
            <p className="mb-3 font-mono text-xs leading-relaxed text-gray-500">
              These connect per agent now, from that agent&apos;s own page - open an agent and use
              its &ldquo;Vendor connections&rdquo; card. Once a vendor or custom server is
              registered for one agent, connecting the same one to another agent is a single
              click, no credentials to re-enter.
            </p>
            <LinkButton href="/agents" variant="outline" size="sm">
              Go to agents
            </LinkButton>
          </section>
        </div>
      )}
    </AppShell>
  );
}
