"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type LlmProvider = "anthropic" | "openai" | "openrouter" | "groq";

// Mirrors apps/agent/src/server.ts's LLM_PROVIDERS defaults - only used here
// to pre-fill the model field before "Load models" is ever clicked.
const DEFAULT_MODELS: Record<LlmProvider, string> = {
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
export function LlmKeyForm({
  initialProvider = "anthropic",
  submitLabel = "Save key",
  onSaved,
}: {
  initialProvider?: LlmProvider;
  submitLabel?: string;
  onSaved: () => void;
}) {
  const [provider, setProvider] = useState<LlmProvider>(initialProvider);
  const [apiKey, setApiKey] = useState("");
  const [models, setModels] = useState<string[] | null>(null);
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODELS[initialProvider]);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);
  const [showAllOpenRouterModels, setShowAllOpenRouterModels] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function onProviderChange(next: LlmProvider) {
    setProvider(next);
    setModels(null);
    setModelsError(null);
    setSelectedModel(DEFAULT_MODELS[next]);
    setShowAllOpenRouterModels(false);
  }

  // Fetches a real model list for the key someone just typed, before it's
  // ever stored - so "which model" is a choice, not a hardcoded guess. If
  // the pre-filled default isn't in the returned list, fall back to the
  // first entry rather than leaving an invalid selection in place.
  async function onLoadModels() {
    setModelsError(null);
    setLoadingModels(true);
    const res = await fetch(`/api/team/models?provider=${provider}`, {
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
    const res = await fetch("/api/team/credential", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider, apiKey, model: selectedModel }),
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
      <div>
        <span className="mb-1 block font-mono text-[10px] uppercase tracking-widest text-gray-500">
          Provider
        </span>
        <div className="grid grid-cols-4 gap-2">
          {(["anthropic", "openai", "openrouter", "groq"] as LlmProvider[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onProviderChange(p)}
              className={cn(
                "border-2 border-black px-2 py-2 font-mono text-[11px] uppercase tracking-widest transition-colors",
                provider === p ? "bg-black text-white" : "bg-white text-black hover:bg-black/5",
              )}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <Field label="API key">
        <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} required />
      </Field>

      {provider === "openrouter" && (
        <p className="border border-black/10 bg-black/[0.03] px-3 py-2 font-mono text-[11px] leading-relaxed text-gray-600">
          Free to test, no card needed — a no-card OpenRouter key is capped at 50 requests/day,
          so you may see a 429 if you run a lot of turns in one sitting. Some free models don&apos;t
          support tool calls: if the agent doesn&apos;t use your connected Sentry key, or a chat
          just stops responding, try a different model from the list.
        </p>
      )}

      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onLoadModels}
          disabled={loadingModels || apiKey.length < 10}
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
        <label className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-gray-600">
          <input
            type="checkbox"
            checked={showAllOpenRouterModels}
            onChange={(e) => setShowAllOpenRouterModels(e.target.checked)}
            className="h-4 w-4 accent-black"
          />
          Show all models
        </label>
      )}

      {modelsError && (
        <p role="alert" className="font-mono text-xs text-red-700">
          {modelsError}
        </p>
      )}
      {error && (
        <p role="alert" className="font-mono text-xs text-red-700">
          {error}
        </p>
      )}
      <Button type="submit" disabled={submitting} className="w-full justify-center">
        {submitting ? "Checking…" : submitLabel}
      </Button>
    </form>
  );
}
