"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { TeamNav } from "../team-nav";

type Step = "llm" | "tool" | "run";
type LlmProvider = "anthropic" | "openai" | "openrouter";
type ChatMessage = { id: string; role: string; parts: { type: string; text?: string }[] };

// Mirrors apps/agent/src/server.ts's LLM_PROVIDERS defaults - only used here
// to pre-fill the model field before "Load models" is ever clicked.
const DEFAULT_MODELS: Record<LlmProvider, string> = {
  anthropic: "claude-sonnet-5",
  openai: "gpt-5.6-terra",
  openrouter: "openai/gpt-oss-20b:free",
};

function fireFunnelEvent(kind: string) {
  void fetch("/api/team/funnel", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind }),
  });
}

export default function OnboardingPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [step, setStep] = useState<Step>("llm");

  const [provider, setProvider] = useState<LlmProvider>("anthropic");
  const [apiKey, setApiKey] = useState("");
  const [models, setModels] = useState<string[] | null>(null);
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODELS.anthropic);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);
  const [showAllOpenRouterModels, setShowAllOpenRouterModels] = useState(false);
  const [llmError, setLlmError] = useState<string | null>(null);
  const [llmSubmitting, setLlmSubmitting] = useState(false);

  const [sentryToken, setSentryToken] = useState("");
  const [sentryOrg, setSentryOrg] = useState("");
  const [sentryProject, setSentryProject] = useState("");
  const [toolError, setToolError] = useState<string | null>(null);
  const [toolSubmitting, setToolSubmitting] = useState(false);

  const [runStatus, setRunStatus] = useState<"idle" | "connecting" | "sent" | "done" | "error">(
    "idle",
  );
  const [runReply, setRunReply] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  async function submitCredential(payload: Record<string, unknown>) {
    const res = await fetch("/api/team/credential", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) return { ok: false as const, error: data.error ?? "request failed" };
    return { ok: true as const };
  }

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

  async function onSubmitLlmKey(e: React.FormEvent) {
    e.preventDefault();
    setLlmError(null);
    setLlmSubmitting(true);
    const result = await submitCredential({ provider, apiKey, model: selectedModel });
    setLlmSubmitting(false);
    if (!result.ok) {
      setLlmError(result.error);
      return;
    }
    fireFunnelEvent("llm_key_pasted");
    setStep("tool");
  }

  async function onSubmitToolKey(e: React.FormEvent) {
    e.preventDefault();
    setToolError(null);
    setToolSubmitting(true);
    const result = await submitCredential({
      provider: "sentry",
      token: sentryToken,
      org: sentryOrg,
      project: sentryProject,
    });
    setToolSubmitting(false);
    if (!result.ok) {
      setToolError(result.error);
      return;
    }
    fireFunnelEvent("tool_key_pasted");
    setStep("run");
  }

  async function onRunIt() {
    setRunStatus("connecting");
    const res = await fetch("/api/agent-token");
    if (!res.ok) {
      setRunStatus("error");
      return;
    }
    const { token, agentUrl } = (await res.json()) as { token: string; agentUrl: string };
    const ws = new WebSocket(`${agentUrl.replace(/^http/, "ws")}/?token=${encodeURIComponent(token)}`);
    wsRef.current = ws;
    ws.addEventListener("open", () => {
      setRunStatus("sent");
      ws.send(
        JSON.stringify({
          type: "cf_agent_use_chat_request",
          id: crypto.randomUUID(),
          init: {
            method: "POST",
            body: JSON.stringify({
              messages: [
                {
                  id: crypto.randomUUID(),
                  role: "user",
                  parts: [{ type: "text", text: "Say hello and confirm you're working." }],
                },
              ],
            }),
          },
        }),
      );
    });
    ws.addEventListener("error", () => setRunStatus("error"));
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type !== "cf_agent_chat_messages") return;
      const messages = msg.messages as ChatMessage[];
      const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
      if (!lastAssistant) return;
      const text = lastAssistant.parts
        .filter((p) => p.type === "text")
        .map((p) => p.text)
        .join("");
      if (!text) return;
      setRunReply(text);
      setRunStatus("done");
      fireFunnelEvent("first_successful_run");
      ws.close();
    });
  }

  if (isPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }

  const visibleModels =
    provider === "openrouter" && !showAllOpenRouterModels
      ? (models ?? []).filter((m) => m.endsWith(":free"))
      : (models ?? []);

  return (
    <main>
      <TeamNav />
      <h1>Get started</h1>

      {step === "llm" && (
        <>
          <h2>1. Add your LLM key</h2>
          <p>
            This is an early build — your key is encrypted at rest, but on a stopgap scheme we
            haven&apos;t hardened yet. Fine for trying this out, not yet something we&apos;d ask
            a paying customer to trust.
          </p>
          <form onSubmit={onSubmitLlmKey}>
            <div>
              <label>
                Provider
                <select
                  value={provider}
                  onChange={(e) => onProviderChange(e.target.value as LlmProvider)}
                >
                  <option value="anthropic">Anthropic</option>
                  <option value="openai">OpenAI</option>
                  <option value="openrouter">OpenRouter</option>
                </select>
              </label>
            </div>
            <div>
              <label>
                API key
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  required
                />
              </label>
            </div>
            {provider === "openrouter" && (
              <p>
                Free to test, no card needed — a no-card OpenRouter key is capped at 50
                requests/day, so you may see a 429 if you run a lot of turns in one sitting.
                Some free models don&apos;t support tool calls: if the agent doesn&apos;t use
                your connected Sentry key, try a different model from the list.
              </p>
            )}
            <div>
              <button
                type="button"
                onClick={onLoadModels}
                disabled={loadingModels || apiKey.length < 10}
              >
                {loadingModels ? "Loading…" : "Load models"}
              </button>
            </div>
            <div>
              <label>
                Model
                {models ? (
                  <select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)}>
                    {visibleModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    required
                  />
                )}
              </label>
            </div>
            {provider === "openrouter" && models && (
              <label>
                <input
                  type="checkbox"
                  checked={showAllOpenRouterModels}
                  onChange={(e) => setShowAllOpenRouterModels(e.target.checked)}
                />
                Show all models
              </label>
            )}
            {modelsError && <p role="alert">{modelsError}</p>}
            {llmError && <p role="alert">{llmError}</p>}
            <button type="submit" disabled={llmSubmitting}>
              {llmSubmitting ? "Checking…" : "Save key"}
            </button>
          </form>
        </>
      )}

      {step === "tool" && (
        <>
          <h2>2. Connect Sentry (optional)</h2>
          <form onSubmit={onSubmitToolKey}>
            <div>
              <label>
                Sentry token
                <input
                  type="password"
                  value={sentryToken}
                  onChange={(e) => setSentryToken(e.target.value)}
                  required
                />
              </label>
            </div>
            <div>
              <label>
                Org
                <input value={sentryOrg} onChange={(e) => setSentryOrg(e.target.value)} required />
              </label>
            </div>
            <div>
              <label>
                Project
                <input
                  value={sentryProject}
                  onChange={(e) => setSentryProject(e.target.value)}
                  required
                />
              </label>
            </div>
            {toolError && <p role="alert">{toolError}</p>}
            <button type="submit" disabled={toolSubmitting}>
              {toolSubmitting ? "Checking…" : "Save key"}
            </button>
          </form>
          <p>
            <a
              href="#"
              onClick={(e) => {
                e.preventDefault();
                setStep("run");
              }}
            >
              Skip for now
            </a>
          </p>
        </>
      )}

      {step === "run" && (
        <>
          <h2>3. See it work</h2>
          {runStatus === "idle" && <button onClick={onRunIt}>Send a test message</button>}
          {(runStatus === "connecting" || runStatus === "sent") && <p>Working…</p>}
          {runStatus === "error" && <p role="alert">Something went wrong — try again.</p>}
          {runStatus === "done" && (
            <>
              <p>It works. The agent replied:</p>
              <p>{runReply}</p>
              <p>
                <a href="/chat">Go to chat</a> · <a href="/org">Go to your team</a>
              </p>
            </>
          )}
        </>
      )}
    </main>
  );
}
