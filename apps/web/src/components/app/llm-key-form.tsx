"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type LlmProvider = "anthropic" | "openai" | "openrouter" | "groq" | "custom";

// Mirrors apps/agent/src/server.ts's LLM_PROVIDERS defaults - only used here
// to pre-fill the model field before "Load models" is ever clicked. No entry
// for "custom" - there's no sensible default across arbitrary OpenAI-
// compatible servers (Together, Fireworks, DeepSeek, Mistral, a self-hosted
// vLLM/Ollama, ...).
const DEFAULT_MODELS: Record<Exclude<LlmProvider, "custom">, string> = {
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
  const [selectedModel, setSelectedModel] = useState(
    initialProvider === "custom" ? "" : DEFAULT_MODELS[initialProvider],
  );
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);
  const [showAllOpenRouterModels, setShowAllOpenRouterModels] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function onProviderChange(next: LlmProvider) {
    setProvider(next);
    setModels(null);
    setModelsError(null);
    setSelectedModel(next === "custom" ? "" : DEFAULT_MODELS[next]);
    setShowAllOpenRouterModels(false);
  }

  // Fetches a real model list for the key someone just typed, before it's
  // ever stored - so "which model" is a choice, not a hardcoded guess. If
  // the pre-filled default isn't in the returned list, fall back to the
  // first entry rather than leaving an invalid selection in place.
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
      setSelectedModel(pool[0] ?? data.models[0] ?? selectedModel);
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
      <p className="border border-foreground/20 bg-foreground/[0.03] px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground/70">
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
            placeholder="e.g. Fast Groq"
            required
          />
        </Field>
      )}
      <div>
        <span className="mb-1 block font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
          Provider
        </span>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {(["anthropic", "openai", "openrouter", "groq", "custom"] as LlmProvider[]).map((p) => (
            <button
              key={p}
              type="button"
              disabled={providerLocked}
              onClick={() => onProviderChange(p)}
              className={cn(
                "border-2 border-foreground px-2 py-2 font-mono text-[11px] uppercase tracking-widest transition-colors",
                provider === p ? "bg-foreground text-background" : "bg-card text-foreground hover:bg-foreground/5",
                providerLocked && provider !== p && "cursor-not-allowed opacity-40",
              )}
            >
              {p}
            </button>
          ))}
        </div>
        {providerLocked && (
          <p className="mt-1 font-mono text-[10px] text-muted-foreground">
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
          <p className="border border-foreground/10 bg-foreground/[0.03] px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground/70">
            Any OpenAI-compatible endpoint (Together, Fireworks, DeepSeek, Mistral, xAI, ...) - the
            base URL your provider&apos;s own docs give for their Chat Completions API, e.g.{" "}
            <code className="bg-foreground/5 px-1">https://api.provider.com/v1</code>. A local server
            (Ollama, LM Studio) only works while running this app locally too - Cloudflare&apos;s
            production edge can&apos;t reach your machine&apos;s <code className="bg-foreground/5 px-1">localhost</code>.
          </p>
        </>
      )}

      {provider === "openrouter" && (
        <p className="border border-foreground/10 bg-foreground/[0.03] px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground/70">
          Free to test, no card needed — a no-card OpenRouter key is capped at 50 requests/day,
          so you may see a 429 if you run a lot of turns in one sitting. Some free models don&apos;t
          support tool calls: if the agent doesn&apos;t use a connected tool, or a chat
          just stops responding, try a different model from the list.
        </p>
      )}

      {provider === "groq" && (
        <p className="border border-foreground/10 bg-foreground/[0.03] px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground/70">
          Free Groq keys are capped per-model on tokens-per-minute, not just requests/day — a
          turn that pulls back a lot of tool data (e.g. a long issue list) can trip a
          smaller model&apos;s limit outright (&quot;Request too large&quot;). Limits vary by
          model — check <code className="bg-foreground/5 px-1">console.groq.com/settings/limits</code>{" "}
          for your key, or try a different model from the list if you hit this.
        </p>
      )}

      <div>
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
      </div>

      <Field label="Model">
        {models ? (
          <Select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)}>
            {visibleModels.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
        ) : (
          <Input value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)} required />
        )}
      </Field>

      {provider === "openrouter" && models && (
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

      {modelsError && (
        <p role="alert" className="font-mono text-xs text-red-700 dark:text-red-400">
          {modelsError}
        </p>
      )}
      {error && (
        <p role="alert" className="font-mono text-xs text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <Button type="submit" disabled={submitting} className="w-full justify-center">
        {submitting ? "Checking…" : submitLabel}
      </Button>
    </form>
  );
}
