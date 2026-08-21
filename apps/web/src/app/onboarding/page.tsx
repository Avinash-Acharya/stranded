"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Task 8 of the onboarding redesign: `llm` and `tool` used to be their own
// Stepper entries; they're now two sub-forms of one "Calibration" phase
// (brief item 1) - same forms, same live-validation behavior, just one
// fewer step visually. `meet` replaces the old `run` step's canned WS
// message (brief item 3). Internal state still tracks `llm`/`tool`
// separately (unchanged submit/skip logic per sub-form) - only the
// Stepper's *display* collapses them into one box, via stepperKey() below.
type Step = "llm" | "tool" | "meet";
type StepperKey = "calibration" | "meet";
type LlmProvider = "anthropic" | "openai" | "openrouter";

// The seeded default task row this step displays and can trigger - only the
// fields the "Meet your agent" card needs (apps/agent's AgentTaskRow has
// more; see apps/web/src/app/agents/[name]/page.tsx for the full shape).
type SeededTask = { id: string; name: string; schedule: string; timezone: string };

// Mirrors apps/agent/src/server.ts's LLM_PROVIDERS defaults - only used here
// to pre-fill the model field before "Load models" is ever clicked.
const DEFAULT_MODELS: Record<LlmProvider, string> = {
  anthropic: "claude-sonnet-5",
  openai: "gpt-5.6-terra",
  openrouter: "openai/gpt-oss-20b:free",
};

// Mirrors apps/agent/src/agent-destroy.ts's PRIMARY_AGENT_NAME (also
// hardcoded independently in apps/web/src/app/chat/page.tsx's
// CURRENT_AGENT_NAME, same reasoning as that file's comment: per-agent
// routing doesn't exist yet, so every team's one zero-config agent is
// always this name).
const PRIMARY_AGENT_NAME = "agent_default";

const STEPS: { key: StepperKey; label: string }[] = [
  { key: "calibration", label: "Calibration" },
  { key: "meet", label: "Meet your agent" },
];

function stepperKey(step: Step): StepperKey {
  return step === "meet" ? "meet" : "calibration";
}

function fireFunnelEvent(kind: string) {
  void fetch("/api/team/funnel", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind }),
  });
}

function Stepper({ current }: { current: StepperKey }) {
  const currentIndex = STEPS.findIndex((s) => s.key === current);
  return (
    <div className="mb-10 flex items-center justify-center gap-2 sm:gap-4">
      {STEPS.map((s, i) => (
        <div key={s.key} className="flex items-center gap-2 sm:gap-4">
          <div className="flex flex-col items-center gap-2">
            <div
              className={cn(
                "flex h-9 w-9 items-center justify-center border-2 border-black font-mono text-xs font-bold",
                i <= currentIndex ? "bg-black text-white" : "bg-white text-black",
              )}
            >
              {String(i + 1).padStart(2, "0")}
            </div>
            <span className="hidden font-mono text-[10px] uppercase tracking-widest text-gray-500 sm:block">
              {s.label}
            </span>
          </div>
          {i < STEPS.length - 1 && (
            <div className={cn("h-px w-8 sm:w-16", i < currentIndex ? "bg-black" : "bg-black/20")} />
          )}
        </div>
      ))}
    </div>
  );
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

  // "Meet your agent" step state: setting up (creating agent_default +
  // loading its seeded task) is distinct from running that task on demand.
  const [meetLoading, setMeetLoading] = useState(false);
  const [meetError, setMeetError] = useState<string | null>(null);
  const [task, setTask] = useState<SeededTask | null>(null);

  const [runState, setRunState] = useState<
    "idle" | "running" | "done" | "no_credentials" | "error"
  >("idle");
  const [runReply, setRunReply] = useState<string | null>(null);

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
    void enterMeetStep();
  }

  // Task 8 brief item 2: on successful calibration (whether Sentry was
  // connected or skipped - both submit and skip call this), create the
  // team's primary agent. POST /api/team/agent/primary is idempotent on the
  // agent side (needsPrimaryBackfill), so a slow-network retry or
  // back-navigation into this step again is safe. Once created, its DO has
  // already seeded the default Sentry-digest task (Task 1's seed-on-empty
  // path, triggered by registerAndTouchAgent's DO touch) - loaded here via
  // the same GET /api/team/agent/:name/config route the agent edit page
  // uses (Task 6), since the plain team-agents list
  // (GET /api/team/agents) only carries a schedule *summary* string, not
  // the task row's id the Run now button needs to address it.
  async function enterMeetStep() {
    setStep("meet");
    setMeetLoading(true);
    setMeetError(null);
    try {
      const createRes = await fetch("/api/team/agent/primary", { method: "POST" });
      if (!createRes.ok) {
        const created = (await createRes.json().catch(() => ({}))) as { error?: string };
        setMeetError(created.error ?? "Could not set up your agent — try again.");
        return;
      }
      const configRes = await fetch(
        `/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/config`,
      );
      const config = (await configRes.json()) as { tasks?: SeededTask[]; error?: string };
      if (!configRes.ok || config.error) {
        setMeetError(config.error ?? "Could not load your agent's tasks — try again.");
        return;
      }
      setTask(config.tasks?.[0] ?? null);
    } catch {
      setMeetError("Something went wrong — try again.");
    } finally {
      setMeetLoading(false);
    }
  }

  // Brief item 3: the "Run now" button - manually triggers the seeded task
  // through the same credential-guard rule the real 09:00 UTC run would hit
  // (apps/agent's runTaskNow). Its `ok`/`error` response shape is what lets
  // this distinguish a real digest reply from "Sentry was skipped" cleanly,
  // rather than both looking like a generic failure.
  async function onRunNow() {
    if (!task) return;
    setRunState("running");
    const res = await fetch(
      `/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/tasks/${encodeURIComponent(task.id)}/run`,
      { method: "POST" },
    );
    const data = (await res.json()) as { ok?: boolean; reply?: string | null; error?: string };
    if (!res.ok || !data.ok) {
      setRunState(data.error === "missing_credentials" ? "no_credentials" : "error");
      return;
    }
    setRunReply(data.reply ?? null);
    setRunState("done");
    fireFunnelEvent("first_successful_run");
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
    <AppShell>
      <PageHeader eyebrow="First run" title="Get started" />
      <Stepper current={stepperKey(step)} />

      <div className="mx-auto max-w-xl">
        {step === "llm" && (
          <Card className="p-6 sm:p-8">
            <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
              Add your LLM key
            </h2>
            <p className="mb-6 font-mono text-xs leading-relaxed text-gray-500">
              This is an early build — your key is encrypted at rest, but on a stopgap scheme
              we haven&apos;t hardened yet. Fine for trying this out, not yet something
              we&apos;d ask a paying customer to trust.
            </p>
            <form onSubmit={onSubmitLlmKey} className="space-y-5">
              <div>
                <span className="mb-1 block font-mono text-[10px] uppercase tracking-widest text-gray-500">
                  Provider
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(["anthropic", "openai", "openrouter"] as LlmProvider[]).map((p) => (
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
                <Input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  required
                />
              </Field>

              {provider === "openrouter" && (
                <p className="border border-black/10 bg-black/[0.03] px-3 py-2 font-mono text-[11px] leading-relaxed text-gray-600">
                  Free to test, no card needed — a no-card OpenRouter key is capped at 50
                  requests/day, so you may see a 429 if you run a lot of turns in one sitting.
                  Some free models don&apos;t support tool calls: if the agent doesn&apos;t use
                  your connected Sentry key, try a different model from the list.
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
                  <Input
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    required
                  />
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
              {llmError && (
                <p role="alert" className="font-mono text-xs text-red-700">
                  {llmError}
                </p>
              )}
              <Button type="submit" disabled={llmSubmitting} className="w-full justify-center">
                {llmSubmitting ? "Checking…" : "Save key"}
              </Button>
            </form>
          </Card>
        )}

        {step === "tool" && (
          <Card className="p-6 sm:p-8">
            <h2 className="mb-6 font-sans text-2xl font-thin uppercase tracking-tight">
              Connect Sentry <span className="italic">(optional)</span>
            </h2>
            <form onSubmit={onSubmitToolKey} className="space-y-5">
              <Field label="Sentry token">
                <Input
                  type="password"
                  value={sentryToken}
                  onChange={(e) => setSentryToken(e.target.value)}
                  required
                />
              </Field>
              <Field label="Org">
                <Input value={sentryOrg} onChange={(e) => setSentryOrg(e.target.value)} required />
              </Field>
              <Field label="Project">
                <Input
                  value={sentryProject}
                  onChange={(e) => setSentryProject(e.target.value)}
                  required
                />
              </Field>
              {toolError && (
                <p role="alert" className="font-mono text-xs text-red-700">
                  {toolError}
                </p>
              )}
              <Button type="submit" disabled={toolSubmitting} className="w-full justify-center">
                {toolSubmitting ? "Checking…" : "Save key"}
              </Button>
            </form>
            <div className="mt-4 flex items-center justify-between">
              <button
                onClick={() => void enterMeetStep()}
                className="font-mono text-xs uppercase tracking-widest text-gray-500 underline-offset-4 hover:underline"
              >
                Skip for now
              </button>
              {/* Task 9 brief item 4: onboarding's Sentry step is one of the
                  two places the Connections screen must be reachable from. */}
              <LinkButton href="/connections" variant="ghost" size="sm">
                More tools →
              </LinkButton>
            </div>
          </Card>
        )}

        {step === "meet" && (
          <Card className="p-6 text-center sm:p-8">
            <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
              Meet your agent
            </h2>
            <p className="mb-6 font-mono text-xs leading-relaxed text-gray-500">
              Every team starts with one agent, already scheduled to do something useful.
            </p>

            {meetLoading && (
              <p className="font-mono text-xs uppercase tracking-widest text-gray-500">
                Setting up…
              </p>
            )}
            {meetError && (
              <p role="alert" className="font-mono text-xs text-red-700">
                {meetError}
              </p>
            )}

            {!meetLoading && !meetError && task && (
              <div className="mb-6 border border-black/10 bg-black/[0.03] p-4 text-left">
                <p className="mb-1 font-mono text-[10px] uppercase tracking-widest text-gray-500">
                  Scheduled
                </p>
                <p className="mb-4 font-sans text-lg">
                  {task.name}, {task.schedule} {task.timezone}
                </p>
                <Button onClick={onRunNow} disabled={runState === "running"}>
                  {runState === "running" ? "Running…" : "Run now"}
                </Button>

                {runState === "no_credentials" && (
                  <p className="mt-4 font-mono text-xs text-gray-500">
                    No Sentry connected yet — connect it from this agent&apos;s settings, or try
                    the chat below instead.
                  </p>
                )}
                {runState === "error" && (
                  <p role="alert" className="mt-4 font-mono text-xs text-red-700">
                    Something went wrong — try again.
                  </p>
                )}
                {runState === "done" && (
                  <>
                    <p className="mb-2 mt-4 font-mono text-xs uppercase tracking-widest text-gray-500">
                      It works. The agent replied:
                    </p>
                    <blockquote className="border-l-2 border-black bg-white px-4 py-3 font-serif text-lg italic leading-snug">
                      &ldquo;{runReply}&rdquo;
                    </blockquote>
                  </>
                )}
              </div>
            )}

            {!meetLoading && !meetError && !task && (
              <p className="mb-6 font-mono text-xs text-gray-500">No scheduled tasks yet.</p>
            )}

            <div className="border-t border-black/10 pt-6">
              <p className="mb-3 font-mono text-xs uppercase tracking-widest text-gray-500">
                Want to change what it does, or add another job?
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <LinkButton href="/chat" variant="outline">
                  Open chat
                </LinkButton>
                <LinkButton href="/org">Go to your team</LinkButton>
              </div>
            </div>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
