"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// "groq" is still in the union, and still accepted by the agent Worker, but
// is no longer offered below. Dropping it from the type instead would break
// the one thing that still needs it: rotating the key on a Groq config
// somebody already saved, which opens this form with `providerLocked` and
// that stored provider. You cannot pick it any more; an existing one keeps
// working.
export type LlmProvider = "anthropic" | "openai" | "openrouter" | "groq" | "custom";

const SELECTABLE_PROVIDERS: LlmProvider[] = ["anthropic", "openai", "openrouter", "custom"];

// Which model to land on once a real list comes back, when the provider has
// an obvious answer. This used to pre-fill the model field *before* any list
// was fetched, which meant the form showed a hardcoded model name as though
// it were a fact about the key you had just typed - and it could be one that
// account cannot actually call. Now it is only ever a preference applied to
// models the provider itself just returned; if it is not among them, the
// first real entry wins. No entry for "custom": there is no sensible default
// across arbitrary OpenAI-compatible servers (Together, Fireworks, DeepSeek,
// Mistral, a self-hosted vLLM/Ollama, ...).
const PREFERRED_MODELS: Partial<Record<LlmProvider, string>> = {
  anthropic: "claude-sonnet-5",
  openai: "gpt-5.6-terra",
  openrouter: "openai/gpt-oss-20b:free",
  groq: "openai/gpt-oss-20b",
};

// Extracted from the onboarding "Add your LLM key" step so the same
// paste-a-key / load-models / pick-a-model flow works both there and on the
// Connections screen (POST /api/team/credential has no "already set" guard -
// it's always an update, whether this is the team's first key or its
// fifth). `onSaved` is the one point of divergence: onboarding advances its
// step and fires a funnel event, Connections just reloads and closes the
// form.
//
// Per-agent model selection (Aug 2026): `endpoint`/`method` let this same
// card also PATCH an *existing* named or default config (key rotation -
// Connections' "Change key" action) instead of always POSTing to the
// always-present default slot, and `showNameField` adds the one extra input
// (`name`) creating a brand-new named config needs that rotating an
// existing one doesn't - both still go through this one form, never a
// second bespoke one, per the request that drove this change ("show them
// the same card").
export function LlmKeyForm({
  initialProvider = "anthropic",
  initialBaseURL = "",
  submitLabel = "Save key",
  onSaved,
  endpoint = "/api/team/credential",
  method = "POST",
  showNameField = false,
  initialName = "",
  providerLocked = false,
}: {
  initialProvider?: LlmProvider;
  initialBaseURL?: string;
  submitLabel?: string;
  onSaved: () => void;
  endpoint?: string;
  method?: "POST" | "PATCH";
  showNameField?: boolean;
  initialName?: string;
  // Live-caught (Aug 2026): PATCH /api/team/llm-configs/:id (rotating an
  // existing config's key) re-validates against the credential's own
  // *stored* provider (server.ts's own comment: "against the credential's
  // own (unchangeable) provider") - it never reads a `provider` field off
  // the PATCH body at all. Before this, the provider buttons below stayed
  // clickable in that mode anyway: "Load models" would validate against
  // whatever the user just clicked (client-side, no such restriction), Save
  // would then silently re-validate the same key against the *original*
  // provider instead and fail with a confusing generic 401 - a live user
  // hit exactly this switching a Groq config toward an OpenRouter key. Set
  // by the one call site that PATCHes an existing config (Connections'
  // "Change key").
  providerLocked?: boolean;
}) {
  const [provider, setProvider] = useState<LlmProvider>(initialProvider);
  const [name, setName] = useState(initialName);
  const [apiKey, setApiKey] = useState("");
  const [baseURL, setBaseURL] = useState(initialBaseURL);
  const [models, setModels] = useState<string[] | null>(null);
  // Empty until a real list is loaded - see PREFERRED_MODELS.
  const [selectedModel, setSelectedModel] = useState("");
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);
  const [showAllOpenRouterModels, setShowAllOpenRouterModels] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function onProviderChange(next: LlmProvider) {
    setProvider(next);
    setModels(null);
    setModelsError(null);
    // A model list belongs to one provider's key. Keeping the old selection
    // across a provider switch would submit a name the new key has never
    // heard of.
    setSelectedModel("");
    setShowAllOpenRouterModels(false);
  }

  // Fetches a real model list for the key someone just typed, before it's
  // ever stored - so "which model" is a choice, not a hardcoded guess. This
  // is also the only way the model field appears at all: nothing is shown
  // until a provider has answered for this specific key.
  async function onLoadModels() {
    setModelsError(null);
    setLoadingModels(true);
    const query =
      provider === "custom"
        ? `provider=${provider}&baseURL=${encodeURIComponent(baseURL)}`
        : `provider=${provider}`;
    const res = await fetch(`/api/team/models?${query}`, {
      headers: { "X-Llm-Api-Key": apiKey },
    });
    setLoadingModels(false);
    const data = (await res.json()) as { models?: string[]; error?: string };
    if (!res.ok || !data.models) {
      setModelsError(data.error ?? "could not load models");
      return;
    }
    setModels(data.models);
    const pool =
      provider === "openrouter" && !showAllOpenRouterModels
        ? data.models.filter((m) => m.endsWith(":free"))
        : data.models;
    if (!pool.includes(selectedModel)) {
      const preferred = PREFERRED_MODELS[provider];
      setSelectedModel(
        (preferred && pool.includes(preferred) ? preferred : undefined) ??
          pool[0] ??
          data.models[0] ??
          "",
      );
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const fields =
      provider === "custom"
        ? { provider, apiKey, model: selectedModel, baseURL }
        : { provider, apiKey, model: selectedModel };
    const res = await fetch(endpoint, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(showNameField ? { name, ...fields } : fields),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    setSubmitting(false);
    if (!res.ok || !data.ok) {
      setError(data.error ?? "request failed");
      return;
    }
    onSaved();
  }

  const visibleModels =
    provider === "openrouter" && !showAllOpenRouterModels
      ? (models ?? []).filter((m) => m.endsWith(":free"))
      : (models ?? []);

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {/* Lives here rather than in onboarding's copy so it appears at every
          point a key is chosen or changed - onboarding, the Connections
          page, and the add-another-model flow - instead of only the first
          one. It is the single most load-bearing fact about how well any of
          this works, and nothing in the product said it anywhere: a team
          that picks a cheap, small model and then finds the agent
          "unreliable" has diagnosed the wrong component. */}
      <p className="rounded-lg border border-border bg-foreground/[0.03] px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground/70">
        <span className="font-bold uppercase tracking-widest">Worth knowing.</span> How well your
        agents actually work — how reliably they use tools, follow instructions, and finish a job
        unattended — depends far more on the model you pick here than on anything else in
        Stranded. A smaller or older model will be cheaper and noticeably less capable at the
        same task. You can change this later, per agent.
      </p>
      {showNameField && (
        <Field label="Name">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Cheap drafting model"
            required
          />
        </Field>
      )}
      <div>
        <span className="mb-1 block font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
          Provider
        </span>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {/* The stored provider is appended when it is one we no longer
              offer (Groq), so rotating that config's key still shows what it
              is instead of a row of buttons with nothing selected. */}
          {(SELECTABLE_PROVIDERS.includes(provider)
            ? SELECTABLE_PROVIDERS
            : [...SELECTABLE_PROVIDERS, provider]
          ).map((p) => (
            <button
              key={p}
              type="button"
              disabled={providerLocked}
              onClick={() => onProviderChange(p)}
              className={cn(
                "rounded-lg border border-border-strong px-2 py-2 font-mono text-[11px] uppercase tracking-widest transition-colors",
                provider === p ? "bg-foreground text-background" : "bg-card text-foreground hover:bg-muted",
                providerLocked && provider !== p && "cursor-not-allowed opacity-40",
              )}
            >
              {p}
            </button>
          ))}
        </div>
        {providerLocked && (
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">
            This key belongs to a {provider} config and can&apos;t switch providers here - add a
            separate key for a different provider instead (a named one, if this is your default -
            it can&apos;t be removed, but any agent can point its Model setting at a different key).
          </p>
        )}
      </div>

      <Field label="API key">
        <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} required />
      </Field>

      {provider === "custom" && (
        <>
          <Field label="Base URL">
            <Input
              type="url"
              placeholder="https://api.example.com/v1"
              value={baseURL}
              onChange={(e) => setBaseURL(e.target.value)}
              required
            />
          </Field>
          <p className="rounded-lg border border-border bg-foreground/[0.03] px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground/70">
            Any OpenAI-compatible endpoint (Together, Fireworks, DeepSeek, Mistral, xAI, ...) - the
            base URL your provider&apos;s own docs give for their Chat Completions API, e.g.{" "}
            <code className="bg-muted px-1">https://api.provider.com/v1</code>. A local server
            (Ollama, LM Studio) only works while running this app locally too - Cloudflare&apos;s
            production edge can&apos;t reach your machine&apos;s <code className="bg-muted px-1">localhost</code>.
          </p>
        </>
      )}

      {/* Groq is no longer selectable; this only ever renders for an existing
          Groq config being rotated, where the limit is still worth knowing. */}
      {provider === "groq" && (
        <p className="rounded-lg border border-border bg-foreground/[0.03] px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground/70">
          Free Groq keys are capped per-model on tokens-per-minute, not just requests/day — a
          turn that pulls back a lot of tool data (e.g. a long issue list) can trip a
          smaller model&apos;s limit outright (&quot;Request too large&quot;). Limits vary by
          model — check <code className="bg-muted px-1">console.groq.com/settings/limits</code>{" "}
          for your key, or try a different model from the list if you hit this.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onLoadModels}
          disabled={
            loadingModels || apiKey.length < 10 || (provider === "custom" && baseURL.length < 8)
          }
        >
          {loadingModels ? "Loading…" : "Load models"}
        </Button>
        {!models && !modelsError && (
          <span className="font-mono text-[11px] text-muted-foreground">
            Then pick which one your agents use.
          </span>
        )}
      </div>

      {/* The model picker does not exist until the provider has listed what
          this key can actually call. Always mounted, so the reveal is a
          transition on grid-template-rows rather than a jump; the contents
          are only rendered once there is a list, so there is nothing
          focusable inside the collapsed state. */}
      <div
        className={cn(
          "grid transition-all duration-300 ease-out motion-reduce:transition-none",
          models ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="overflow-hidden">
          {models && (
            <div className="min-h-0 space-y-3">
              <Field label="Model">
                <Select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)}>
                  {visibleModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </Field>
              {provider === "openrouter" && (
                <label className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-foreground/70">
                  <input
                    type="checkbox"
                    checked={showAllOpenRouterModels}
                    onChange={(e) => setShowAllOpenRouterModels(e.target.checked)}
                    className="h-4 w-4 accent-black dark:accent-white"
                  />
                  Show all models
                </label>
              )}
            </div>
          )}
        </div>
      </div>

      {/* An escape hatch, not a default: an OpenAI-compatible server that
          does not implement /models would otherwise be impossible to save at
          all, now that nothing is pre-filled. Empty, so it is still the
          person's own answer and never a hardcoded guess. */}
      {!models && modelsError && (
        <Field label="Model">
          <Input
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            placeholder="Model name, exactly as your provider writes it"
            required
          />
        </Field>
      )}

      {modelsError && (
        <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 font-mono text-xs leading-relaxed text-err">
          {modelsError}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 font-mono text-xs leading-relaxed text-err">
          {error}
        </p>
      )}
      {/* Nothing to save until a model has been chosen from a real list (or
          typed, in the fallback above) - there is no default to fall back
          on any more. */}
      <Button
        type="submit"
        disabled={submitting || !selectedModel}
        className="w-full justify-center"
      >
        {submitting ? "Checking…" : submitLabel}
      </Button>
    </form>
  );
}
