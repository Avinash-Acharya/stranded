"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { LlmKeyForm } from "@/components/app/llm-key-form";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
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

// The task row the "Meet your agent" card displays and can trigger, once a
// human has created one - only the fields that card needs (apps/agent's
// AgentTaskRow has more; see apps/web/src/app/agents/[name]/page.tsx for the
// full shape).
type AgentTask = { id: string; name: string; schedule: string; timezone: string };

// Mirrors apps/agent/src/agent-destroy.ts's PRIMARY_AGENT_NAME. Per-agent
// chat routing exists now (KB open decision #19, closed) - this stays a
// literal, not a lookup, because onboarding always sets up a team's first,
// zero-config agent specifically, never an arbitrary one.
const PRIMARY_AGENT_NAME = "agent_default";

// The bucket-A catalog entry shape GET /api/team/connections returns -
// mirrors apps/web/src/app/connections/page.tsx's own BucketAEntry (page-
// local, not a shared type, same convention every other response shape in
// this app already follows).
type BucketAEntry = {
  id: string;
  label: string;
  fields: string[];
  connected: boolean;
  details: Record<string, string> | null;
  warning: string | null;
};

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

  // Catalog-driven bucket-A tool step (was hardcoded to Sentry - this page
  // predates IMAP's addition to bucketACredentialProviders and never got
  // updated to match, even though the backend (server.ts's
  // resolveBucketACredential) and /connections have been provider-agnostic
  // since Task 9). Fetched fresh each time this step is entered so a
  // provider connected via another tab/session mid-onboarding drops out of
  // the list rather than being offered again.
  const [toolCatalog, setToolCatalog] = useState<BucketAEntry[] | null>(null);
  const [toolCatalogError, setToolCatalogError] = useState<string | null>(null);
  const [toolFormValues, setToolFormValues] = useState<Record<string, Record<string, string>>>({});
  const [toolError, setToolError] = useState<Record<string, string>>({});
  const [toolSubmitting, setToolSubmitting] = useState<string | null>(null);

  function setToolField(providerId: string, field: string, value: string) {
    setToolFormValues((prev) => ({ ...prev, [providerId]: { ...prev[providerId], [field]: value } }));
  }

  function loadToolCatalog() {
    setToolCatalogError(null);
    fetch("/api/team/connections")
      .then((res) => res.json() as Promise<{ bucketA?: BucketAEntry[]; error?: string }>)
      .then((data) => {
        if (data.error) {
          setToolCatalogError(data.error);
          return;
        }
        setToolCatalog((data.bucketA ?? []).filter((p) => !p.connected));
      })
      .catch(() => setToolCatalogError("Something went wrong — try again."));
  }

  useEffect(() => {
    if (step === "tool" && toolCatalog === null && !toolCatalogError) loadToolCatalog();
  }, [step, toolCatalog, toolCatalogError]);

  // "Meet your agent" step state: setting up (creating agent_default +
  // loading its seeded task) is distinct from running that task on demand.
  const [meetLoading, setMeetLoading] = useState(false);
  const [meetError, setMeetError] = useState<string | null>(null);
  const [task, setTask] = useState<AgentTask | null>(null);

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

  async function onSubmitToolKey(provider: BucketAEntry, e: React.FormEvent) {
    e.preventDefault();
    setToolError((prev) => ({ ...prev, [provider.id]: "" }));
    setToolSubmitting(provider.id);
    const values = toolFormValues[provider.id] ?? {};
    const result = await submitCredential({ provider: provider.id, ...values });
    setToolSubmitting(null);
    if (!result.ok) {
      setToolError((prev) => ({ ...prev, [provider.id]: result.error }));
      return;
    }
    fireFunnelEvent("tool_key_pasted");
    void enterMeetStep();
  }

  // Task 8 brief item 2: on successful calibration (whether a tool was
  // connected or skipped - both submit and skip call this), create the
  // team's primary agent. POST /api/team/agent/primary is idempotent on the
  // agent side (needsPrimaryBackfill), so a slow-network retry or
  // back-navigation into this step again is safe. No default task is seeded
  // - the config fetched here will normally come back empty right after
  // creation - loaded via the same GET /api/team/agent/:name/config route
  // the agent edit page uses (Task 6), since the plain team-agents list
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
      const config = (await configRes.json()) as { tasks?: AgentTask[]; error?: string };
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

  // Brief item 3: the "Run now" button - manually triggers whatever task the
  // human has since created here, through the same credential-guard rule its
  // real scheduled run would hit (apps/agent's runTaskNow). Its `ok`/`error`
  // response shape is what lets this distinguish a real reply from a missing
  // credential cleanly, rather than both looking like a generic failure.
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

  return (
    <AppShell hideNav>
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
            <LlmKeyForm
              submitLabel="Save key"
              onSaved={() => {
                fireFunnelEvent("llm_key_pasted");
                setStep("tool");
              }}
            />
          </Card>
        )}

        {step === "tool" && (
          <Card className="p-6 sm:p-8">
            <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
              Connect a tool <span className="italic">(optional)</span>
            </h2>
            <p className="mb-6 font-mono text-xs leading-relaxed text-gray-500">
              Connect a tool now, or skip this and connect one later from Connections.
            </p>

            {toolCatalog === null && !toolCatalogError && (
              <p className="font-mono text-xs uppercase tracking-widest text-gray-500">Loading…</p>
            )}
            {toolCatalogError && (
              <p role="alert" className="font-mono text-xs text-red-700">
                {toolCatalogError}
              </p>
            )}
            {toolCatalog?.length === 0 && (
              <p className="font-mono text-xs text-gray-500">
                Every available tool is already connected.
              </p>
            )}

            <div className="space-y-5">
              {toolCatalog?.map((provider) => (
                <div key={provider.id} className="border border-black/10 p-4">
                  <p className="mb-3 font-sans text-base font-bold">{provider.label}</p>
                  {provider.warning && (
                    <p className="mb-3 border border-black/10 bg-black/[0.03] px-3 py-2 font-mono text-[11px] leading-relaxed text-gray-600">
                      {provider.warning}
                    </p>
                  )}
                  <form onSubmit={(e) => onSubmitToolKey(provider, e)} className="space-y-3">
                    {provider.fields.map((field) => (
                      <Field key={field} label={field}>
                        <Input
                          type={/token|password|secret/i.test(field) ? "password" : "text"}
                          placeholder={provider.id === "imap" && field === "port" ? "993" : undefined}
                          value={toolFormValues[provider.id]?.[field] ?? ""}
                          onChange={(e) => setToolField(provider.id, field, e.target.value)}
                          required
                        />
                      </Field>
                    ))}
                    {toolError[provider.id] && (
                      <p role="alert" className="font-mono text-xs text-red-700">
                        {toolError[provider.id]}
                      </p>
                    )}
                    <Button
                      type="submit"
                      disabled={toolSubmitting === provider.id}
                      className="w-full justify-center"
                    >
                      {toolSubmitting === provider.id ? "Checking…" : `Save ${provider.label} key`}
                    </Button>
                  </form>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between">
              <button
                onClick={() => void enterMeetStep()}
                className="font-mono text-xs uppercase tracking-widest text-gray-500 underline-offset-4 hover:underline"
              >
                Skip for now
              </button>
              {/* Task 9 brief item 4: onboarding's tool step is one of the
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
              Your agent is set up with no tools or scheduled tasks yet — add them from chat
              or its settings.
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
                    This task needs a tool that isn&apos;t connected yet — connect it from
                    Connections, or try the chat below instead.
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
              <p className="mb-6 font-mono text-xs text-gray-500">
                No scheduled tasks yet — describe one in chat, or add it from this agent&apos;s
                settings.
              </p>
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
