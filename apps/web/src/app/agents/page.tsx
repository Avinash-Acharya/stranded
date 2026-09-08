"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { AppShell, EmptyState, PageBody, PageHeader } from "@/components/app/app-shell";
import { AgentConnectStep } from "@/components/app/agent-connect-step";
import { AgentSetupChat } from "@/components/app/agent-setup-chat";
import { LlmKeyForm } from "@/components/app/llm-key-form";
import { type ProposedTask } from "@/components/app/propose-config-card";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Button, LinkButton } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { SkeletonCardGrid } from "@/components/ui/skeleton";
import { fetchTeamPlan, isUnlimited } from "@/lib/plan-client";
import { AGENT_STAGE_POLL_MS, TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";
import { LLM_CONFIGS_QUERY_KEY, fetchLlmConfigsList } from "@/lib/llm-configs";
import { cn } from "@/lib/utils";

export default function AgentsPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const queryClient = useQueryClient();
  const {
    data: agents,
    error: queryError,
    refetch,
  } = useQuery({
    queryKey: TEAM_AGENTS_QUERY_KEY,
    queryFn: fetchTeamAgents,
    enabled: !!org,
    refetchInterval: AGENT_STAGE_POLL_MS,
  });
  const error = queryError instanceof Error ? queryError.message : null;
  // The team's agent ceiling. Enforced in apps/agent (planAgentCreation,
  // reading the maxAgents claim on the capability token) - this is only so
  // the page can say how much room is left and stop offering a create it
  // knows will be refused. Not polled with the agent list: a plan changes on
  // a billing event, not on a five-second timer.
  const { data: teamPlan } = useQuery({
    queryKey: ["team-plan"],
    queryFn: fetchTeamPlan,
    enabled: !!org,
    staleTime: 60_000,
  });
  // Task 6 step 6: tracks which "Retry cleanup" button is mid-flight, so a
  // double-click can't fire the retry-destroy RPC twice for the same row.
  const [retrying, setRetrying] = useState<string | null>(null);

  // Task 9 of the onboarding redesign: the "+ New agent" card's own state -
  // separate from the load/error state above so a failed creation doesn't
  // clobber the card list's own error banner.
  const [showNewAgent, setShowNewAgent] = useState(false);
  const [newAgentName, setNewAgentName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  // A brand-new agent used to be a bare form: pick a name, hit Create, land
  // on its empty edit page with no instructions, no tools, nothing - the
  // same "figure it out yourself" gap onboarding closed for the team's
  // first agent months ago, just never carried over to every agent after
  // it. This wizard now runs the identical steps onboarding does once a
  // key's chosen: create the (still-empty) agent, chat with it in builder
  // mode until a propose_config confirm-card writes real instructions/
  // tools/tasks, then offer to connect whatever that proposal asked for.
  // `createdAgentName` doubles as "has this wizard actually created the
  // agent yet" - once it's set, Cancel (below) stops being a safe no-op and
  // becomes Finish instead, since there's a real row to leave rather than
  // discard.
  const [newAgentStep, setNewAgentStep] = useState<"setup" | "chat" | "connect">("setup");
  const [createdAgentName, setCreatedAgentName] = useState<string | null>(null);
  // Distinct from the query's own `error` above (that one reflects the last
  // GET /api/team/agents itself) - this is for the retry-destroy action's
  // own outcome, so a failed retry doesn't get silently overwritten the next
  // time the poll above refetches successfully.
  const [actionError, setActionError] = useState<string | null>(null);

  // Creating an agent used to skip the model question entirely - it always
  // landed on the team's default "llm" key with no chance to say otherwise,
  // and the only way to point it at a different key or add a new one was a
  // second trip through the edit page after the fact. This is the onboarding
  // flow's own "which key" question, asked here instead: pick one of the
  // team's stored keys, or add a new one, before the agent is created.
  const llmConfigsQuery = useQuery({
    queryKey: LLM_CONFIGS_QUERY_KEY,
    queryFn: fetchLlmConfigsList,
    enabled: !!org,
  });
  const llmConfigs = llmConfigsQuery.data ?? [];
  const hasKeys = llmConfigs.length > 0;
  // "existing" only makes sense once there's at least one key to pick from -
  // a team with none is dropped straight into the add-a-key form below, same
  // as Connections' own "No LLM key connected yet" empty state.
  const [keyMode, setKeyMode] = useState<"existing" | "new">("existing");
  const [selectedConfigId, setSelectedConfigId] = useState("");

  // Lands on the team's default key the first time a real list arrives, so
  // the select never opens on a blank option - same "pick a real default,
  // not a placeholder" idea llm-key-form.tsx's own model picker follows.
  useEffect(() => {
    if (selectedConfigId || llmConfigs.length === 0) return;
    setSelectedConfigId(llmConfigs.find((c) => c.id === "llm")?.id ?? llmConfigs[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llmConfigs.length]);

  function retryCleanup(name: string) {
    setRetrying(name);
    fetch(`/api/team/agent/${encodeURIComponent(name)}/retry-destroy`, { method: "POST" })
      .then((res) => res.json() as Promise<{ error?: string }>)
      .then((data) => {
        if (data.error) setActionError(data.error);
        return queryClient.invalidateQueries({ queryKey: TEAM_AGENTS_QUERY_KEY });
      })
      .catch(() => setActionError("Something went wrong — try again."))
      .finally(() => setRetrying(null));
  }

  // Task 9 brief item 1, extended into the onboarding-style wizard above:
  // POST /api/team/agent (Task 3) -> the chosen key, if any, PATCHed on ->
  // the chat step, against that now-real agent. A rejection at the team's
  // plan agent-cap surfaces the exact blocked message Task 3's route already
  // returns, rather than a generic failure - no separate pre-check is
  // needed since that message is already the right one to show.
  async function createAgent(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    const res = await fetch("/api/team/agent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ displayName: newAgentName }),
    });
    const data = (await res.json()) as { name?: string; error?: string };
    if (!res.ok || data.error || !data.name) {
      setCreating(false);
      setCreateError(data.error ?? "Something went wrong — try again.");
      return;
    }
    // The chosen key only needs a PATCH when it isn't the team's default
    // "llm" slot - a brand-new agent already starts on that slot, and
    // omitting a no-op PATCH means a rejected/unknown config id (this list
    // going stale between load and submit) can't strand a freshly-created
    // agent in a fixup the chat step below can't reach either way (it's an
    // agent_profile field, not a model choice).
    if (selectedConfigId && selectedConfigId !== "llm") {
      await fetch(`/api/team/agent/${encodeURIComponent(data.name)}/config`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ llmCredentialId: selectedConfigId }),
      });
      // Not fatal either way - "Model" on the edit page shows every stored
      // key and can be changed in one more click, and the wizard shouldn't
      // dead-end over a model PATCH when the agent itself was created fine.
    }
    void queryClient.invalidateQueries({ queryKey: TEAM_AGENTS_QUERY_KEY });
    setCreating(false);
    setCreatedAgentName(data.name);
    setNewAgentStep("chat");
  }

  // Fires once the chat step's confirm-card actually writes a config, or
  // once a human skips either step - the wizard's one exit that always
  // lands on the real edit page, same "meet your agent" idea onboarding's
  // own last step has, just without a separate screen for it: this agent's
  // edit page already shows its tasks and can run one on demand.
  function onNewAgentConfigSaved(_agentName: string, _tasks: ProposedTask[]) {
    setNewAgentStep("connect");
  }
  function finishNewAgentWizard() {
    if (!createdAgentName) return;
    router.push(`/agents/${encodeURIComponent(createdAgentName)}`);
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

  // Task 6 step 3: primary pinned first, everything else in whatever order
  // the registry already returns (created_at ASC, per team-agents.ts).
  const sorted = agents
    ? [...agents].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
    : null;

  // Only `active` agents count against the plan - the same predicate
  // apps/agent's planAgentCreation uses, so archiving one really does free a
  // slot and this page agrees with the server about that.
  const activeAgents = agents?.filter((a) => a.status === "active").length ?? 0;
  const maxAgents = teamPlan?.limits.maxAgents;
  const agentsCapped = maxAgents !== undefined && !isUnlimited(maxAgents);
  const atAgentLimit = agentsCapped && activeAgents >= maxAgents;

  return (
    <AppShell>
      <PageHeader
        eyebrow="Fleet"
        title="Agents"
        action={
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Refresh
            </Button>
            <Button
              size="sm"
              onClick={() => {
                // Past "setup" the agent is a real, already-created row -
                // Cancel would just hide the card and strand it with no way
                // back except finding it in the list below, so the button
                // becomes the wizard's other exit instead.
                if (createdAgentName) {
                  finishNewAgentWizard();
                  return;
                }
                setShowNewAgent((v) => !v);
              }}
              disabled={atAgentLimit && !showNewAgent}
              title={
                atAgentLimit
                  ? `This team's plan allows ${maxAgents} agents — archive one to add another.`
                  : undefined
              }
            >
              {createdAgentName ? "Finish" : showNewAgent ? "Cancel" : "+ New agent"}
            </Button>
          </div>
        }
      />

      <PageBody>
      {agentsCapped && (
        <p className="mb-6 font-mono text-[11px] text-muted-foreground">
          {activeAgents} of {maxAgents} agents used
          {atAgentLimit && " — archive one to add another"}.
        </p>
      )}
      {showNewAgent && newAgentStep === "setup" && (
        <Card className="mb-6 max-w-md p-6">
          {/* The onboarding-style "which key" question, asked here instead
              of only after the fact on the edit page - see the state
              comment above. Sits above the name/create form rather than
              inside it: LlmKeyForm renders its own <form>, and this card
              only ever shows one <form> at a time (nested forms are invalid
              HTML and the submit event doesn't reliably stay scoped to the
              right one). */}
          <div className="mb-5">
            <span className="mb-1 block font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
              Model
            </span>
            {hasKeys ? (
              <>
                <div className="mb-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setKeyMode("existing")}
                    className={cn(
                      "rounded-lg border border-border-strong px-2 py-2 font-mono text-[11px] uppercase tracking-widest transition-colors",
                      keyMode === "existing"
                        ? "bg-foreground text-background"
                        : "bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    Use an existing key
                  </button>
                  <button
                    type="button"
                    onClick={() => setKeyMode("new")}
                    className={cn(
                      "rounded-lg border border-border-strong px-2 py-2 font-mono text-[11px] uppercase tracking-widest transition-colors",
                      keyMode === "new"
                        ? "bg-foreground text-background"
                        : "bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    Add a new key
                  </button>
                </div>
                {keyMode === "existing" && (
                  <Select
                    value={selectedConfigId}
                    onChange={(e) => setSelectedConfigId(e.target.value)}
                  >
                    {llmConfigs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {c.provider} / {c.model}
                      </option>
                    ))}
                  </Select>
                )}
              </>
            ) : (
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                This team has no LLM key yet — add one below to create an agent.
              </p>
            )}
          </div>

          {!hasKeys || keyMode === "new" ? (
            <div className="rounded-lg border border-border p-4">
              <LlmKeyForm
                submitLabel="Save key"
                endpoint="/api/team/llm-configs"
                method="POST"
                showNameField
                onSaved={(id) => {
                  void queryClient.invalidateQueries({ queryKey: LLM_CONFIGS_QUERY_KEY });
                  if (id) setSelectedConfigId(id);
                  setKeyMode("existing");
                }}
              />
            </div>
          ) : (
            <form onSubmit={createAgent} className="space-y-4">
              <Field label="Name">
                <Input
                  value={newAgentName}
                  onChange={(e) => setNewAgentName(e.target.value)}
                  placeholder="e.g. Invoice Watcher"
                  required
                />
              </Field>
              {createError && (
                <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                  {createError}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" size="sm" disabled={creating || !selectedConfigId}>
                  {creating ? "Creating…" : "Continue"}
                </Button>
              </div>
            </form>
          )}
        </Card>
      )}

      {/* Everything past "setup" is onboarding's own two steps, reused
          verbatim (components/app/agent-setup-chat.tsx,
          agent-connect-step.tsx) against the agent this wizard just
          created instead of the team's primary one - the same chat-driven
          "say what you want, confirm the proposal" flow, not a second,
          bespoke one. Wider than the setup card: both steps are built for
          onboarding's own max-w-xl column, and a chat pane cramped into
          max-w-md reads as an afterthought. */}
      {showNewAgent && newAgentStep === "chat" && createdAgentName && (
        <div className="mb-6 max-w-2xl">
          <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
            What should it do?
          </h2>
          <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
            Tell it what you want, in your own words. Once you agree on a job, it&apos;ll show
            you a proposed configuration to confirm before anything is saved.
          </p>
          <AgentSetupChat agentName={createdAgentName} onConfigSaved={onNewAgentConfigSaved} />
          <div className="mt-4 text-center">
            <button
              onClick={() => setNewAgentStep("connect")}
              className="font-mono text-xs uppercase tracking-widest text-muted-foreground underline-offset-4 hover:underline"
            >
              Skip for now
            </button>
          </div>
        </div>
      )}

      {showNewAgent && newAgentStep === "connect" && createdAgentName && (
        <div className="mb-6 max-w-2xl">
          <AgentConnectStep agentName={createdAgentName} onDone={finishNewAgentWizard} />
        </div>
      )}

      {(error || actionError) && (
        <p role="alert" className="mb-4 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
          {actionError ?? error}
        </p>
      )}
      {!sorted && !error && <SkeletonCardGrid count={3} />}
      {sorted?.length === 0 && (
        <EmptyState
          message="No agents yet."
          action={
            hasKeys ? (
              <Button size="sm" onClick={() => setShowNewAgent(true)}>
                + New agent
              </Button>
            ) : (
              <LinkButton href="/onboarding">Add your keys</LinkButton>
            )
          }
        />
      )}

      {sorted && sorted.length > 0 && (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {sorted?.map((a) => {
          // Task 6 step 6: a row mid-teardown gets a "Retry cleanup" action
          // instead of its normal card body - it isn't safe to link into
          // /agents/:name for a row this state (its DO may not exist).
          if (a.status === "destroying") {
            return (
              <Card key={a.name} className="border-warn-line p-6">
                <p className="font-sans text-lg font-bold">{a.displayName}</p>
                <p className="mb-3 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                  {a.name}
                </p>
                <Badge tone="wait" className="mb-4">
                  Cleanup stuck
                </Badge>
                <p className="mb-4 text-[13px] leading-relaxed text-foreground/70">
                  This agent didn&apos;t finish being archived. Its record is safe, but the
                  teardown needs to be retried.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={retrying === a.name}
                  onClick={() => retryCleanup(a.name)}
                >
                  {retrying === a.name ? "Retrying…" : "Retry cleanup"}
                </Button>
              </Card>
            );
          }

          return (
            <Card key={a.name} hover className="p-6">
              {/* Chat entry point moved to /chat itself (its own agent-picker
                  cards, same shape as this one) - this card's only action is
                  now editing the agent's config, not also starting a chat. */}
              <button
                onClick={() => router.push(`/agents/${encodeURIComponent(a.name)}`)}
                className="w-full text-left"
              >
                <div className="mb-1 flex items-center gap-2">
                  <p className="font-sans text-lg font-bold">{a.displayName}</p>
                  {a.isPrimary && <Badge tone="neutral">Primary</Badge>}
                </div>
                <p className="mb-3 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                  {a.name}
                </p>
                <p className="font-mono text-xs text-foreground/70">
                  {a.taskCount} {a.taskCount === 1 ? "task" : "tasks"}
                  {a.scheduleSummary ? ` · ${a.scheduleSummary}` : ""}
                </p>
                {a.currentStage && (
                  <Badge tone="wait" className="mt-3">
                    {a.currentStage}
                  </Badge>
                )}
              </button>
            </Card>
          );
        })}
      </div>
      )}
      </PageBody>
    </AppShell>
  );
}
