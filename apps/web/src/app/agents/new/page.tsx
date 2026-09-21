"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageBody, PageHeader } from "@/components/app/app-shell";
import { AgentConnectStep } from "@/components/app/agent-connect-step";
import { AgentListingStep } from "@/components/app/agent-listing-step";
import { AgentSetupChat } from "@/components/app/agent-setup-chat";
import { LlmKeyForm } from "@/components/app/llm-key-form";
import { type ProposedTask } from "@/components/app/propose-config-card";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { InfoHint } from "@/components/ui/info-hint";
import { StepProgress, type Step } from "@/components/ui/step-progress";
import { SuccessNote } from "@/components/ui/success-tick";
import { agentTabHref } from "@/lib/agent-nav";
import { fetchTeamPlan, isUnlimited } from "@/lib/plan-client";
import { TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";
import { LLM_CONFIGS_QUERY_KEY, fetchLlmConfigsList } from "@/lib/llm-configs";
import { cn } from "@/lib/utils";

// Creating an agent used to happen in a card wedged into the top of /agents,
// above the list of agents you already had, growing from a name field into a
// chat pane into a connect step while the fleet grid sat underneath it. Asked
// for directly: "the cards and the whole workflow should be in new page."
//
// It is a better fit as a route for reasons beyond the ask. The flow creates a
// real, billable row partway through, so it needs a URL you can return to and a
// Back that means something; it is four steps deep, which is more than a card
// at the top of a list can carry; and it wants the whole page, which it now has.
//
// The second brief this page answers is the hand-holding one. Every step says
// what it is for before it asks for anything, states what the step will
// *unlock*, and pushes everything that is merely useful into an InfoHint - so
// the visible copy stays down to what someone needs to press the next button.

// "Listing" IS THE FIFTH STEP AND NOBODY MAY SKIP IT (21 Sep 2026), the same
// as onboarding's. Every agent made here gets a public listing, and a team's
// SECOND agent is made here rather than in onboarding - leaving this flow
// alone would have meant "every agent is listed" being true only of the first
// one each team ever built, which is the sort of rule that quietly stops being
// true and nobody notices.
const STEPS: Step[] = [
  { id: "model", label: "Model" },
  { id: "name", label: "Name" },
  { id: "brief", label: "Brief" },
  { id: "tools", label: "Tools" },
  { id: "listing", label: "Listing" },
];

export default function NewAgentPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const queryClient = useQueryClient();

  const { data: agents } = useQuery({
    queryKey: TEAM_AGENTS_QUERY_KEY,
    queryFn: fetchTeamAgents,
    enabled: !!org,
  });
  const { data: teamPlan } = useQuery({
    queryKey: ["team-plan"],
    queryFn: fetchTeamPlan,
    enabled: !!org,
    staleTime: 60_000,
  });

  const llmConfigsQuery = useQuery({
    queryKey: LLM_CONFIGS_QUERY_KEY,
    queryFn: fetchLlmConfigsList,
    enabled: !!org,
  });
  const llmConfigs = llmConfigsQuery.data ?? [];
  const hasKeys = llmConfigs.length > 0;

  const [keyMode, setKeyMode] = useState<"existing" | "new">("existing");
  const [selectedConfigId, setSelectedConfigId] = useState("");
  const [justSavedKey, setJustSavedKey] = useState(false);

  const [step, setStep] = useState<"model" | "name" | "brief" | "tools" | "listing">("model");
  const [newAgentName, setNewAgentName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdAgentName, setCreatedAgentName] = useState<string | null>(null);
  const [savedTaskCount, setSavedTaskCount] = useState<number | null>(null);

  // Lands on the team's default key the first time a real list arrives, so the
  // select never opens on a blank option.
  useEffect(() => {
    if (selectedConfigId || llmConfigs.length === 0) return;
    setSelectedConfigId(llmConfigs.find((c) => c.id === "llm")?.id ?? llmConfigs[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llmConfigs.length]);

  // `=== "active"`, matching apps/agent's planAgentCreation exactly. This
  // read `!== "archived"` until 9 Sep 2026, which counted a row stuck in
  // 'destroying' (the Agents page's "Cleanup stuck" card) against the plan
  // here while the server would have allowed the creation - a wizard
  // refusing to start over an agent the server does not count. Nothing ever
  // writes 'archived' at all, so the two predicates otherwise agree.
  const activeAgents = (agents ?? []).filter((a) => a.status === "active").length;
  const maxAgents = teamPlan?.limits.maxAgents;
  const agentsCapped = maxAgents !== undefined && !isUnlimited(maxAgents);
  const atAgentLimit = agentsCapped && activeAgents >= maxAgents;

  const stepIndex = STEPS.findIndex((s) => s.id === step);

  // POST /api/team/agent -> the chosen key PATCHed on if it isn't the default
  // slot -> the brief step, against that now-real agent. A rejection at the
  // plan's agent cap surfaces the route's own blocked message, which is
  // already the right one to show.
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
    // Only needed when it isn't the team's default "llm" slot: a new agent
    // already starts there, and skipping the no-op means a stale config id
    // can't strand a freshly-created agent in a fixup this flow can't reach.
    if (selectedConfigId && selectedConfigId !== "llm") {
      await fetch(`/api/team/agent/${encodeURIComponent(data.name)}/config`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ llmCredentialId: selectedConfigId }),
      });
      // Not fatal either way - Model on the edit page shows every stored key
      // and changes in one click, and this shouldn't dead-end over a model
      // PATCH when the agent itself was created fine.
    }
    void queryClient.invalidateQueries({ queryKey: TEAM_AGENTS_QUERY_KEY });
    setCreating(false);
    setCreatedAgentName(data.name);
    setStep("brief");
  }

  function onConfigSaved(_agentName: string, tasks: ProposedTask[]) {
    setSavedTaskCount(tasks.length);
    setStep("tools");
  }

  function finish() {
    if (!createdAgentName) return;
    router.push(agentTabHref(createdAgentName));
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

  // Once the row exists, leaving is "Finish", never "Cancel" - there is a real
  // agent to go and look at rather than a draft to discard.
  const created = createdAgentName !== null;
  const selectedConfig = llmConfigs.find((c) => c.id === selectedConfigId);

  return (
    <AppShell>
      <PageHeader
        eyebrow="Agent"
        title="New agent"
        description="Four steps. You can change every one of them afterwards."
        action={
          created ? (
            <Button size="sm" onClick={finish}>
              Finish
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={() => router.push("/overview")}>
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Back
            </Button>
          )
        }
      />

      <PageBody width="narrow">
        <StepProgress steps={STEPS} currentIndex={stepIndex} className="mb-8" />

        {atAgentLimit && !created && (
          <Card className="mb-6 border-warn-line bg-warn-soft p-4">
            <p className="text-[13px] leading-relaxed text-foreground">
              This team is using all {maxAgents} of its agents. Delete one on the Agents page
              to free a slot. What that agent wrote to team memory stays with the team, and its
              rows stay in Activity — its own instructions, tasks and chat history do not.
            </p>
          </Card>
        )}

        {/* ------------------------------------------------------ 1. model */}
        {step === "model" && (
          <Card className="p-6">
            <h2 className="mb-1 text-lg font-semibold">Which model should it think with?</h2>
            <p className="mb-1 text-[13px] leading-relaxed text-muted-foreground">
              Agents run on <span className="text-foreground">your</span> provider key, so you
              pay the provider directly and we never mark it up.
            </p>
            <p className="mb-5 flex items-center gap-1.5 text-[13px] leading-relaxed text-muted-foreground">
              A key is saved once and reused by every agent.
              <InfoHint label="More about model keys">
                Each saved key is a named config — provider, model and reasoning effort
                together. &ldquo;Sonnet at low&rdquo; and &ldquo;Sonnet at max&rdquo; are two
                configs, so you can put an expensive one on the hard job and a cheap one on a
                daily digest. Keys are encrypted per team and never copied into an agent.
              </InfoHint>
            </p>

            {hasKeys ? (
              <>
                <div className="mb-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setKeyMode("existing")}
                    className={cn(
                      "rounded-lg border border-border-strong px-2 py-2 text-[13px] transition-colors",
                      keyMode === "existing"
                        ? "bg-foreground text-background"
                        : "bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    Use a saved key
                  </button>
                  <button
                    type="button"
                    onClick={() => setKeyMode("new")}
                    className={cn(
                      "rounded-lg border border-border-strong px-2 py-2 text-[13px] transition-colors",
                      keyMode === "new"
                        ? "bg-foreground text-background"
                        : "bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    Add another
                  </button>
                </div>

                {keyMode === "existing" && (
                  <>
                    <Field label="Model">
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
                    </Field>

                    {justSavedKey && (
                      <SuccessNote
                        className="mt-4"
                        title="Key saved"
                        unlocked={
                          <>
                            Every agent on this team can think with it now — and it is the last
                            time you&rsquo;ll be asked for it.
                          </>
                        }
                      />
                    )}

                    <div className="mt-5 flex items-center gap-3">
                      <Button
                        size="sm"
                        disabled={!selectedConfigId || atAgentLimit}
                        onClick={() => setStep("name")}
                      >
                        Continue
                      </Button>
                      {selectedConfig && (
                        <span className="text-[13px] text-muted-foreground">
                          Using {selectedConfig.provider} / {selectedConfig.model}
                        </span>
                      )}
                    </div>
                  </>
                )}
              </>
            ) : (
              <p className="mb-4 rounded-md border border-border bg-sunken px-3 py-2 text-[13px] leading-relaxed text-muted-foreground">
                This team has no key yet. Add one below — it takes a paste, and it is the only
                thing standing between you and a working agent.
              </p>
            )}

            {(!hasKeys || keyMode === "new") && (
              <div className="mt-4 rounded-lg border border-border p-4">
                <LlmKeyForm
                  submitLabel="Save key"
                  endpoint="/api/team/llm-configs"
                  method="POST"
                  showNameField
                  onSaved={(id) => {
                    void queryClient.invalidateQueries({ queryKey: LLM_CONFIGS_QUERY_KEY });
                    if (id) setSelectedConfigId(id);
                    setKeyMode("existing");
                    setJustSavedKey(true);
                  }}
                />
              </div>
            )}
          </Card>
        )}

        {/* ------------------------------------------------------- 2. name */}
        {step === "name" && (
          <Card className="p-6">
            <h2 className="mb-1 text-lg font-semibold">What should we call it?</h2>
            <p className="mb-5 flex items-center gap-1.5 text-[13px] leading-relaxed text-muted-foreground">
              Name it after the job, not the model.
              <InfoHint label="More about agent names">
                The name shows up wherever this agent acts — in the activity log, in approval
                requests, and as the sender of its Slack and email messages. &ldquo;Invoice
                Watcher&rdquo; reads better in all three than &ldquo;Agent 2&rdquo;. You can
                rename it later.
              </InfoHint>
            </p>

            <form onSubmit={createAgent} className="space-y-4">
              <Field label="Name">
                <Input
                  value={newAgentName}
                  onChange={(e) => setNewAgentName(e.target.value)}
                  placeholder="e.g. Invoice Watcher"
                  autoFocus
                  required
                />
              </Field>
              {createError && (
                <p
                  role="alert"
                  className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
                >
                  {createError}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" size="sm" disabled={creating || atAgentLimit}>
                  {creating ? "Creating…" : "Create agent"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setStep("model")}
                >
                  Back
                </Button>
              </div>
            </form>
          </Card>
        )}

        {/* ------------------------------------------------------ 3. brief */}
        {step === "brief" && createdAgentName && (
          <div>
            <SuccessNote
              className="mb-6"
              title={`${newAgentName || createdAgentName} exists`}
              unlocked={
                <>
                  It has its own memory and shares your team&rsquo;s. Next: tell it what job it
                  has.
                </>
              }
            />

            <Card className="p-6">
              <h2 className="mb-1 text-lg font-semibold">What should it do?</h2>
              <p className="mb-5 flex items-center gap-1.5 text-[13px] leading-relaxed text-muted-foreground">
                Describe the job in your own words. Nothing is saved until you confirm.
                <InfoHint label="More about the brief">
                  This is a real conversation with the agent, not a form. Talk until you agree
                  on the job, and it will hand you a proposed configuration — instructions,
                  tools and a schedule — as a card you confirm or reject. It cannot write its
                  own config without that confirmation.
                </InfoHint>
              </p>

              <AgentSetupChat agentName={createdAgentName} onConfigSaved={onConfigSaved} />
            </Card>

            <div className="mt-4 text-center">
              <button
                onClick={() => setStep("tools")}
                className="text-[13px] text-muted-foreground underline-offset-4 hover:underline"
              >
                Skip — I&rsquo;ll write its instructions myself
              </button>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------ 4. tools */}
        {step === "tools" && createdAgentName && (
          <div>
            {savedTaskCount !== null && (
              <SuccessNote
                className="mb-6"
                title="Configured"
                unlocked={
                  savedTaskCount > 0 ? (
                    <>
                      {savedTaskCount} {savedTaskCount === 1 ? "task is" : "tasks are"} on its
                      schedule. It will run without you from here.
                    </>
                  ) : (
                    <>Its instructions are saved. Give it a trigger and it runs without you.</>
                  )
                }
              />
            )}

            <AgentConnectStep agentName={createdAgentName} onDone={() => setStep("listing")} />
          </div>
        )}

        {step === "listing" && createdAgentName && (
          <AgentListingStep agentName={createdAgentName} onDone={finish} />
        )}
      </PageBody>
    </AppShell>
  );
}
