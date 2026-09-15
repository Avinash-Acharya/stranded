"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import {
  EffortField,
  LlmKeyForm,
  type LlmProvider,
  type ModelEntry,
} from "@/components/app/llm-key-form";
import { RequestConnection } from "@/components/app/request-connection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/input";
import { Skeleton, SkeletonEntries } from "@/components/ui/skeleton";
import {
  LLM_CONFIGS_QUERY_KEY,
  fetchLlmConfigsList,
  type LlmConfigEntry,
} from "@/lib/llm-configs";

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
// is unambiguous because you're already looking at that agent.
//
// **THIS IS "KEYS" NOW (15 Sep 2026), AND ONLY KEYS.** The last two sections
// went the same way and for the same reason: "Connected" and the by-agent
// overview both described per-agent state from a team-wide screen. The one
// bucket-A credential that exists (a mailbox) is pasted, toggled and
// disconnected on the agent's own Triggers tab, beside the email trigger it
// belongs with (mailbox-tool.tsx) - which left this page fetching
// /api/team/connections on every visit to render nothing, and the sidebar
// with two rows called Connections meaning two different scopes. The nav
// calls this Keys; so does the header below.

// Per-agent model selection (Aug 2026): one team can now hold more than one
// LLM credential - the always-present default (id "llm") plus any named
// ones added from this page - so this is a list, not the single `LlmEntry`
// it replaces. Fed by GET /api/team/llm-configs. The type, query key and
// fetcher live in lib/llm-configs.ts, shared with the empty-state check on
// overview/activity and the "+ New agent" card's own key step.
//
// GET /api/team/connections is no longer read here at all: with bucket-A
// moved to the Triggers tab there was nothing left on this page for it to
// render, and a page-load request whose result is never displayed is a cost
// with no reader.

export default function ConnectionsPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const queryClient = useQueryClient();

  // Cached, not fetched fresh on every visit - a team's keys change rarely,
  // so this page used to reload its whole state, "Loading…" and all, on every
  // sidebar click back to it. See query-provider.tsx's default staleTime.
  const llmConfigsQuery = useQuery({
    queryKey: LLM_CONFIGS_QUERY_KEY,
    queryFn: fetchLlmConfigsList,
    enabled: !!org,
  });
  const llmConfigs = llmConfigsQuery.data ?? null;
  const error = llmConfigsQuery.error instanceof Error ? llmConfigsQuery.error.message : null;

  function invalidateLlmConfigs() {
    void queryClient.invalidateQueries({ queryKey: LLM_CONFIGS_QUERY_KEY });
  }

  // Per-agent model selection: every stored LLM credential, default first.
  // `editingLlmKey` (an id, or "new" for the add-another-model flow, or
  // null) opens the full LlmKeyForm card - the "empty box, must validate
  // before the old one is touched" flow, same as onboarding. `editingLlmId`
  // opens the lighter "change model only" card instead - mutually exclusive
  // per row, so a card never shows both forms at once.
  const [editingLlmKey, setEditingLlmKey] = useState<string | "new" | null>(null);
  const [editingLlmModelId, setEditingLlmModelId] = useState<string | null>(null);
  const [modelChoices, setModelChoices] = useState<Record<string, ModelEntry[]>>({});
  const [modelChoiceLoading, setModelChoiceLoading] = useState<string | null>(null);
  const [modelChoiceError, setModelChoiceError] = useState<Record<string, string>>({});
  const [selectedModelChoice, setSelectedModelChoice] = useState<Record<string, string>>({});
  // Reasoning effort, keyed by config id like every other per-row bit of
  // state here. "" is Provider default (the field is left out of the PATCH).
  const [selectedEffortChoice, setSelectedEffortChoice] = useState<Record<string, string>>({});
  const [modelSaving, setModelSaving] = useState<string | null>(null);
  const [llmDeleting, setLlmDeleting] = useState<string | null>(null);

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
    const data = (await res.json()) as { models?: ModelEntry[]; error?: string };
    setModelChoiceLoading(null);
    if (!res.ok || !data.models) {
      setModelChoiceError((prev) => ({ ...prev, [config.id]: data.error ?? "could not load models" }));
      return;
    }
    const models = data.models;
    const stillListed = models.some((m) => m.id === config.model);
    const nextModel = stillListed ? config.model : (models[0]?.id ?? "");
    setModelChoices((prev) => ({ ...prev, [config.id]: models }));
    setSelectedModelChoice((prev) => ({ ...prev, [config.id]: nextModel }));
    // The stored effort is only carried into the form while the model it was
    // chosen against is still the selection - the same rule the PATCH route
    // enforces server-side, so what the form shows and what a save produces
    // cannot disagree.
    setSelectedEffortChoice((prev) => ({
      ...prev,
      [config.id]: stillListed ? (config.effort ?? "") : "",
    }));
  }

  async function saveModelChoice(id: string, e: React.FormEvent) {
    e.preventDefault();
    setModelSaving(id);
    setModelChoiceError((prev) => ({ ...prev, [id]: "" }));
    const res = await fetch(`/api/team/llm-configs/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      // `effort` is always sent from this card, never omitted: the route
      // clears a stored level when `model` changes without one, and this
      // form has the fresh capability list, so it is the side that knows.
      body: JSON.stringify({
        model: selectedModelChoice[id],
        effort: selectedEffortChoice[id] || null,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    setModelSaving(null);
    if (!res.ok || !data.ok) {
      setModelChoiceError((prev) => ({ ...prev, [id]: data.error ?? "request failed" }));
      return;
    }
    setEditingLlmModelId(null);
    invalidateLlmConfigs();
  }

  async function deleteLlmConfig(id: string) {
    if (!confirm("Remove this LLM config? Any agent using it falls back to the default key.")) return;
    setLlmDeleting(id);
    await fetch(`/api/team/llm-configs/${encodeURIComponent(id)}`, { method: "DELETE" });
    setLlmDeleting(null);
    invalidateLlmConfigs();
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

  const loaded = llmConfigs !== null;

  // Every mutating route behind this page - POST/PATCH/DELETE
  // /api/team/llm-configs - is already owner/admin gated on the agent side,
  // which re-derives role from the verified capability token and is the real
  // enforcement point. This page rendered all of it to members anyway, so
  // "Remove" was a live button that could only ever return 403: a member
  // could take a team's model keys away, as far as the UI let on, and got an
  // error for their trouble. Same role lookup /org and the app shell use.
  const role = org?.members?.find((m) => m.userId === session?.user?.id)?.role;
  const canManage = role === "owner" || role === "admin";

  return (
    <AppShell>
      <PageHeader
        eyebrow="Org"
        title="Keys"
        description="The model keys your agents think with. They are yours — you pay the provider directly and nothing here is rented or resold. What an agent can reach is on that agent's own Connections tab."
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              llmConfigsQuery.refetch();
            }}
          >
            Refresh
          </Button>
        }
      />

      {error && (
        <p role="alert" className="mb-4 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
          {error}
        </p>
      )}
      <PageBody width="narrow">
      {!loaded && !error && (
        <div className="space-y-10">
          <section>
            <Skeleton className="mb-4 h-3 w-24" />
            <SkeletonEntries count={2} />
          </section>
        </div>
      )}

      {loaded && !canManage && (
        <p className="rounded-lg mb-8 border border-border bg-foreground/[0.03] px-4 py-3 text-[13px] leading-relaxed text-foreground/70">
          You can see what this team has connected. Adding, changing, or removing a connection
          or model key is owner/admin only.
        </p>
      )}

      {loaded && (
        <div className="space-y-10">
          <section id="llm-keys" className="scroll-mt-24">
            <SectionHeader label="LLM keys" />
            <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
              Every agent uses the default key unless its own Settings tab points it at a
              different one — a different model off the same key, or a different key
              entirely.
            </p>

            {llmConfigs.length === 0 && editingLlmKey !== "new-default" && (
              <Card className="p-6">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] leading-relaxed text-muted-foreground">No LLM key connected yet.</p>
                  {canManage && (
                    <Button variant="outline" size="sm" onClick={() => setEditingLlmKey("new-default")}>
                      Add key
                    </Button>
                  )}
                </div>
              </Card>
            )}
            {llmConfigs.length === 0 && editingLlmKey === "new-default" && (
              <Card className="p-6">
                <LlmKeyForm
                  submitLabel="Save key"
                  onSaved={() => {
                    setEditingLlmKey(null);
                    invalidateLlmConfigs();
                  }}
                />
              </Card>
            )}

            <div className="space-y-4">
              {llmConfigs.map((config) => (
                <Card key={config.id} className="p-6">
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
                          invalidateLlmConfigs();
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setEditingLlmKey(null)}
                        className="mt-3 font-mono text-xs uppercase tracking-widest text-muted-foreground underline-offset-4 hover:underline"
                      >
                        Cancel
                      </button>
                    </>
                  ) : editingLlmModelId === config.id ? (
                    <>
                      <p className="mb-3 font-sans text-base font-bold">{config.name}</p>
                      {modelChoiceLoading === config.id && (
                        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                          Loading models…
                        </p>
                      )}
                      {modelChoices[config.id] && (
                        <form onSubmit={(e) => saveModelChoice(config.id, e)} className="space-y-3">
                          <Field label="Model">
                            <Select
                              value={selectedModelChoice[config.id] ?? ""}
                              onChange={(e) => {
                                setSelectedModelChoice((prev) => ({
                                  ...prev,
                                  [config.id]: e.target.value,
                                }));
                                // An effort is only known-good for the model
                                // it was picked against.
                                setSelectedEffortChoice((prev) => ({ ...prev, [config.id]: "" }));
                              }}
                            >
                              {modelChoices[config.id].map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.id}
                                </option>
                              ))}
                            </Select>
                          </Field>
                          <EffortField
                            entry={modelChoices[config.id].find(
                              (m) => m.id === selectedModelChoice[config.id],
                            )}
                            value={selectedEffortChoice[config.id] ?? ""}
                            onChange={(next) =>
                              setSelectedEffortChoice((prev) => ({ ...prev, [config.id]: next }))
                            }
                          />
                          {modelChoiceError[config.id] && (
                            <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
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
                              className="font-mono text-xs uppercase tracking-widest text-muted-foreground underline-offset-4 hover:underline"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                      {!modelChoiceLoading && !modelChoices[config.id] && modelChoiceError[config.id] && (
                        <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                          {modelChoiceError[config.id]}
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-sans text-base font-bold">{config.name}</p>
                        <p className="mt-1 font-mono text-xs text-muted-foreground">
                          {config.provider} · {config.model}
                          {config.effort ? ` · effort ${config.effort}` : ""}
                        </p>
                        {config.baseURL && (
                          <p className="mt-1 font-mono text-xs text-muted-foreground/70">{config.baseURL}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {canManage && (
                          <>
                            <Button variant="outline" size="sm" onClick={() => openChangeModel(config)}>
                              Change model
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => setEditingLlmKey(config.id)}>
                              Change key
                            </Button>
                          </>
                        )}
                        {canManage && config.id !== "llm" && (
                          <button
                            type="button"
                            disabled={llmDeleting === config.id}
                            onClick={() => deleteLlmConfig(config.id)}
                            className="font-mono text-xs uppercase tracking-widest text-err underline-offset-4 hover:underline"
                          >
                            {llmDeleting === config.id ? "Removing…" : "Remove"}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </Card>
              ))}

              {canManage &&
                llmConfigs.length > 0 &&
                (editingLlmKey === "new-named" ? (
                  <Card className="p-6">
                    <LlmKeyForm
                      submitLabel="Save"
                      endpoint="/api/team/llm-configs"
                      method="POST"
                      showNameField
                      onSaved={() => {
                        setEditingLlmKey(null);
                        invalidateLlmConfigs();
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setEditingLlmKey(null)}
                      className="mt-3 font-mono text-xs uppercase tracking-widest text-muted-foreground underline-offset-4 hover:underline"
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

          {/* Outside the canManage gate on purpose. Connecting a tool is
              owner/admin work; *asking* for one we have not built is not -
              the member who hit the missing integration is usually the person
              who knows what it was needed for. */}
          <RequestConnection />

        </div>
      )}
      </PageBody>
    </AppShell>
  );
}
