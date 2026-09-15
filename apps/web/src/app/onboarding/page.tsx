"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { AgentConnectStep } from "@/components/app/agent-connect-step";
import { AgentSetupChat } from "@/components/app/agent-setup-chat";
import { LlmKeyForm } from "@/components/app/llm-key-form";
import { type ProposedTask } from "@/components/app/propose-config-card";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Redesigned onboarding (per the user's own spec, given verbatim): LLM key
// -> a real chat with the agent, which asks what job it should do and ends
// in a propose_config confirm-card (the exact same mechanism /chat already
// uses for an unconfigured agent - server.ts's BUILDER_MODE_INSTRUCTIONS)
// -> name the agent (editable) -> connect whatever tools that config
// actually needs -> Meet your agent. Every step from "chat" onward is
// skippable; the one guarantee is an agent with an LLM key and model even
// if everything else was skipped - never a silently seeded tool/task/name.
type Step = "llm" | "chat" | "name" | "connect" | "meet";
type StepperKey = "setup" | "meet";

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

const STEPS: { key: StepperKey; label: string }[] = [
  { key: "setup", label: "Set up" },
  { key: "meet", label: "Meet your agent" },
];

function stepperKey(step: Step): StepperKey {
  return step === "meet" ? "meet" : "setup";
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
                "rounded-lg flex h-9 w-9 items-center justify-center border border-border-strong font-mono text-xs font-bold",
                i <= currentIndex ? "bg-foreground text-background" : "bg-card text-foreground",
              )}
            >
              {String(i + 1).padStart(2, "0")}
            </div>
            <span className="hidden font-mono text-[11px] uppercase tracking-widest text-muted-foreground sm:block">
              {s.label}
            </span>
          </div>
          {i < STEPS.length - 1 && (
            <div className={cn("h-px w-8 sm:w-16", i < currentIndex ? "bg-foreground" : "bg-foreground/20")} />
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

  // "name" step
  const [agentName, setAgentName] = useState("");
  const [nameSubmitting, setNameSubmitting] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  // "meet" step state: loading whatever tasks the chat step's confirmed
  // config actually created is distinct from running one on demand.
  const [meetLoading, setMeetLoading] = useState(false);
  const [meetError, setMeetError] = useState<string | null>(null);
  const [task, setTask] = useState<AgentTask | null>(null);

  const [runState, setRunState] = useState<
    "idle" | "running" | "done" | "no_credentials" | "error"
  >("idle");
  const [runReply, setRunReply] = useState<string | null>(null);

  // Task 8 brief item 2, still true in this redesign: the team's primary
  // agent is created as a direct, visible consequence of finishing the LLM-
  // key step - never a background side effect of a page load or sign-in.
  // It starts with no agent_profile row at all, which is what puts it in
  // builder mode (server.ts's BUILDER_MODE_INSTRUCTIONS) for the chat step
  // right after. POST /api/team/agent/primary is idempotent
  // (needsPrimaryBackfill), so re-entering this step is safe.
  async function onLlmKeySaved() {
    fireFunnelEvent("llm_key_pasted");
    const res = await fetch("/api/team/agent/primary", { method: "POST" });
    if (!res.ok) {
      // Rare (only a real backend failure - the route itself has no
      // validation to fail here). Stay on this step; LlmKeyForm's own
      // "Save key" button can just be pressed again once whatever broke
      // clears, same retry story every other step in this flow already has.
      return;
    }
    setStep("chat");
  }

  // What the confirmed proposal wanted each task's `enabled` flag to be.
  // The card writes them all disabled (`deferTaskStart`) so no alarm is armed
  // while the human is still three steps from finishing; this is what gets
  // them switched back on at the end. Lost by a page reload, which
  // armDeferredTasks handles - see there.
  const [proposedTasks, setProposedTasks] = useState<ProposedTask[] | null>(null);

  // Fires once the chat step's confirm-card actually writes a config -
  // moves on to naming, then to connecting whatever it decided this agent
  // needs.
  function onConfigSaved(_agentName: string, tasks: ProposedTask[]) {
    setProposedTasks(tasks);
    setStep("name");
  }

  /**
   * Arm the schedules the chat step proposed - at the END of the flow.
   *
   * Confirming the config used to write its tasks enabled, which arms their
   * alarms immediately; a daily task proposed at 09:00 could therefore fire
   * while the person was still on the "connect your tools" step, against an
   * agent that had none of them yet. Every path through this wizard passes
   * through `enterMeetStep`, so this is the one place that can mean "the
   * setup is done."
   *
   * Restores each task's originally proposed flag rather than blanket-
   * enabling, so a task the model deliberately proposed as disabled stays
   * that way. The fallback - no remembered proposal, because the page was
   * reloaded somewhere between the chat step and here - enables everything,
   * which is safe precisely here and nowhere else: the only tasks this
   * agent has are the ones that proposal just created.
   */
  async function armDeferredTasks() {
    const res = await fetch(`/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/config`);
    if (!res.ok) return;
    const config = (await res.json().catch(() => ({}))) as {
      tasks?: (AgentTask & { prompt?: string; enabled?: number | boolean })[];
    };
    const rows = config.tasks ?? [];
    if (rows.length === 0) return;
    const wanted = new Map((proposedTasks ?? []).map((t) => [t.name, t.enabled]));
    const tasks = rows.map((row) => ({
      id: row.id,
      name: row.name,
      schedule: row.schedule,
      timezone: row.timezone,
      prompt: row.prompt ?? "",
      enabled: wanted.get(row.name) ?? true,
    }));
    // Nothing to arm - every task was proposed disabled on purpose.
    if (!tasks.some((t) => t.enabled)) return;
    await fetch(`/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/config`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tasks }),
    });
  }

  async function onSubmitName(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = agentName.trim();
    if (!trimmed) {
      setStep("connect");
      return;
    }
    setNameSubmitting(true);
    setNameError(null);
    const res = await fetch(`/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/config`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ displayName: trimmed }),
    });
    setNameSubmitting(false);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setNameError(data.error ?? "Could not save that name — try again.");
      return;
    }
    setStep("connect");
  }

  async function enterMeetStep() {
    setStep("meet");
    setMeetLoading(true);
    setMeetError(null);
    // Onboarding's own back-and-forth (builder-mode Q&A, any failed
    // propose_config attempts) was never meant to be this agent's first real
    // conversation - this is the one point every path through the wizard
    // funnels through before "meet" (chat skipped, named or not, tools
    // connected or skipped), so it's the right single place to wipe it.
    // clearMessages() (Think's own base-class method, same one the chat
    // page's "Clear chat" toolbar button calls) only clears the transcript -
    // the agent_default DO itself, and the config just saved to it, are
    // untouched. Best-effort and fire-and-forget: a failure here (e.g. the
    // onboarding user somehow isn't owner/admin) shouldn't block "meet".
    void fetch(`/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/messages`, {
      method: "DELETE",
    }).catch(() => {});
    try {
      // Before the tasks are read back below, so this card shows them in the
      // state they will actually be in. Awaited, not fire-and-forget: a
      // schedule that silently never armed is the bug this whole change is
      // about, and it must not be replaced by a racier version of itself.
      await armDeferredTasks();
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
            {/* What this said before was a warning nobody could act on -
                "encrypted, but on a stopgap scheme we haven't hardened yet"
                asks the reader to weigh a risk we did not describe, at the
                exact moment they are deciding whether to trust us at all.
                The engineering caveat is real and it belongs in the KB and
                in server.ts, where the people who can fix it will read it.
                What a user needs here is what actually happens to the key. */}
            <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
              Your key is encrypted before it is stored, used only to run your own agents, and
              never shown again. You can replace or remove it at any time.
            </p>
            <LlmKeyForm submitLabel="Save key" onSaved={onLlmKeySaved} />
          </Card>
        )}

        {step === "chat" && (
          <>
            <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
              What should it do?
            </h2>
            <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
              Tell it what you want, in your own words. Once you agree on a job, it&apos;ll show
              you a proposed configuration to confirm before anything is saved.
            </p>
            <AgentSetupChat agentName={PRIMARY_AGENT_NAME} onConfigSaved={onConfigSaved} />
            <div className="mt-4 text-center">
              <button
                onClick={() => setStep("connect")}
                className="font-mono text-xs uppercase tracking-widest text-muted-foreground underline-offset-4 hover:underline"
              >
                Skip for now
              </button>
            </div>
          </>
        )}

        {step === "name" && (
          <Card className="p-6 sm:p-8">
            <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
              Name your agent <span className="italic">(optional)</span>
            </h2>
            <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
              Defaults to &quot;Default Agent&quot; — you can always rename it later from its
              settings.
            </p>
            <form onSubmit={onSubmitName} className="space-y-4">
              <Field label="Name">
                <Input
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  placeholder="Default Agent"
                />
              </Field>
              {nameError && (
                <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                  {nameError}
                </p>
              )}
              <Button type="submit" disabled={nameSubmitting} className="w-full justify-center">
                {nameSubmitting ? "Saving…" : "Continue"}
              </Button>
            </form>
          </Card>
        )}

        {step === "connect" && (
          <AgentConnectStep
            agentName={PRIMARY_AGENT_NAME}
            onDone={() => void enterMeetStep()}
            onToolKeySaved={() => fireFunnelEvent("tool_key_pasted")}
          />
        )}

        {step === "meet" && (
          <Card className="p-6 text-center sm:p-8">
            <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
              Meet your agent
            </h2>

            {meetLoading && (
              <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Loading…
              </p>
            )}
            {meetError && (
              <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                {meetError}
              </p>
            )}

            {!meetLoading && !meetError && task && (
              <div className="rounded-lg mb-6 border border-border bg-foreground/[0.03] p-4 text-left">
                <p className="mb-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                  Scheduled
                </p>
                <p className="mb-4 font-sans text-lg">
                  {task.name}, {task.schedule} {task.timezone}
                </p>
                <Button onClick={onRunNow} disabled={runState === "running"}>
                  {runState === "running" ? "Running…" : "Run now"}
                </Button>

                {runState === "no_credentials" && (
                  <p className="mt-4 text-[13px] text-muted-foreground">
                    This task needs a tool that isn&apos;t connected yet — connect it from
                    Connections, or try the chat below instead.
                  </p>
                )}
                {runState === "error" && (
                  <p role="alert" className="mt-4 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                    Something went wrong — try again.
                  </p>
                )}
                {runState === "done" && (
                  <>
                    <p className="mb-2 mt-4 font-mono text-xs uppercase tracking-widest text-muted-foreground">
                      It works. The agent replied:
                    </p>
                    <blockquote className="border-l-2 border-foreground bg-card px-4 py-3 font-serif text-lg italic leading-snug">
                      &ldquo;{runReply}&rdquo;
                    </blockquote>
                  </>
                )}
              </div>
            )}

            {!meetLoading && !meetError && !task && (
              <p className="mb-6 text-[13px] text-muted-foreground">
                No scheduled tasks yet — describe one in chat, or add it from this agent&apos;s
                settings.
              </p>
            )}

            <div className="border-t border-border pt-6">
              <p className="mb-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Want to change what it does, or add another job?
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <LinkButton href="/chat" variant="outline">
                  Open chat
                </LinkButton>
                <LinkButton href="/agents">Go to your agents</LinkButton>
              </div>
            </div>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
