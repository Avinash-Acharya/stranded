"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { PageToc } from "@/components/app/page-toc";
import { VendorConnections } from "@/components/app/vendor-connections";
import { ConnectionGuide, PerAgentConnectionNote } from "@/components/app/connection-guide";
import { WebhookTrigger } from "@/components/app/webhook-trigger";
import { EmailTrigger } from "@/components/app/email-trigger";
import { MailboxTool } from "@/components/app/mailbox-tool";
import { SlackTrigger } from "@/components/app/slack-trigger";
import { BrandMark } from "@/components/ui/brand-mark";
import { PromptFootprint } from "@/components/app/prompt-footprint";
import { AgentAnalytics } from "@/components/app/agent-analytics";
import { AgentKnowledge } from "@/components/app/agent-knowledge";
import { AgentPublicLink } from "@/components/app/agent-public-link";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Skeleton, SkeletonEntries } from "@/components/ui/skeleton";
import { AGENT_STAGE_POLL_MS, TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";

// Task 6 of the onboarding redesign: the plain-form edit page for one
// agent's row - name (read-only), display name, instructions, tools
// (checkbox list against the known catalog), and its full task list
// (schedule/timezone/prompt/enable toggle). Submitting calls the PATCH
// route added to apps/agent's server.ts in this same task.
//
// Open decision #19, closed: "Open chat" below now links to
// `/chat?agent=:name`, which threads this agent's real name through
// /api/agent-token's signed `agentName` claim to apps/agent's WS upgrade
// handler - editing an already-created agent by chatting with it (not just
// this form) finally works, closing the gap b7bb3e8's comment described.

type AgentTaskRow = {
  id: string;
  name: string;
  schedule: string;
  timezone: string;
  prompt: string;
  enabled: number; // SQLite boolean: 0 or 1, matches apps/agent's AgentTaskRow
};
// Per-agent model selection (Aug 2026): one of the team's stored LLM
// credentials this agent could run on - the always-present default (id
// "llm") or a named one, each a full {provider, key, model} bundle, so
// picking one config already picks both which key and which model.
type LlmConfigEntry = {
  id: string;
  name: string;
  provider: string;
  model: string;
  baseURL?: string;
  /** Absent means "provider default" - see apps/agent/src/llm-effort.ts.
   *  Shown in the option label because a team running the same model at two
   *  effort levels has two configs whose names are the only other thing
   *  telling them apart. */
  effort?: string;
};
type ConfigResponse = {
  instructions: string;
  tools: string[];
  tasks: AgentTaskRow[];
  llmConfigs: LlmConfigEntry[];
  llmCredentialId: string;
  chatRetentionDays: number;
  // Build order item 4's listing metadata (14 Sep 2026) - lives on the team
  // registry, not this agent's own DO, but bundled into this same GET so
  // the edit form doesn't need a second round-trip (same reasoning
  // llmConfigs is already bundled here for).
  category: string | null;
  description: string | null;
  pricingNote: string | null;
  error?: string;
};

// The form's own task shape: `enabled` as a real boolean (the UI's natural
// type, vs. the DB's 0/1), plus a `_key` for React list identity that
// survives a brand-new (not-yet-saved, id-less) row.
type EditableTask = {
  _key: string;
  id?: string;
  name: string;
  schedule: string;
  timezone: string;
  prompt: string;
  enabled: boolean;
};

// Matches the `id`s on the sections below in document order - this page has
// grown to eight cards (settings, tasks, three trigger kinds, vendor
// connections, prompt footprint), long enough that "scroll and hope" stopped
// being a reasonable way to get back to one of them.
const AGENT_TOC_ITEMS = [
  { id: "live", label: "Live at" },
  { id: "settings", label: "Settings" },
  { id: "analytics", label: "Analytics" },
  { id: "knowledge", label: "Knowledge" },
  { id: "listing", label: "Listing" },
  { id: "tasks", label: "Tasks" },
  { id: "webhook", label: "Webhook" },
  { id: "email", label: "Email" },
  { id: "slack", label: "Slack" },
  { id: "vendors", label: "Vendors" },
  { id: "prompt-footprint", label: "Prompt" },
];

function newTask(): EditableTask {
  return {
    _key: crypto.randomUUID(),
    name: "New task",
    schedule: "every day at 09:00",
    timezone: "UTC",
    prompt: "",
    enabled: true,
  };
}

export default function AgentEditPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useParams<{ name: string }>();
  const name = params.name;

  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const { data: agentSummaries } = useQuery({
    queryKey: TEAM_AGENTS_QUERY_KEY,
    queryFn: fetchTeamAgents,
    enabled: !!org,
    refetchInterval: AGENT_STAGE_POLL_MS,
  });
  const currentStage = agentSummaries?.find((a) => a.name === name)?.currentStage ?? null;
  // Same role lookup /org, /connections and the app shell use. Everything
  // this page writes is owner/admin only server-side already; this stops it
  // rendering those controls to a member at all.
  const role = org?.members?.find((m) => m.userId === session?.user?.id)?.role;
  const canManage = role === "owner" || role === "admin";

  // The form's own load: cached by react-query (queryKey includes `name`),
  // so revisiting an agent already seen this session shows its form
  // instantly instead of a blank "Loading…" while it refetches - the same
  // fix as the other list pages, just for a detail route.
  const configQuery = useQuery({
    queryKey: ["agent-config", name],
    queryFn: async () => {
      const res = await fetch(`/api/team/agent/${encodeURIComponent(name)}/config`);
      const data = (await res.json()) as ConfigResponse;
      if (data.error) throw new Error(data.error);
      return data;
    },
    enabled: !!org && !!name,
  });
  const loading = configQuery.isPending;
  const loadError = configQuery.error instanceof Error ? configQuery.error.message : null;

  const [isPrimary, setIsPrimary] = useState(false);

  const [displayName, setDisplayName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [pricingNote, setPricingNote] = useState("");
  const [tasks, setTasks] = useState<EditableTask[]>([]);
  const [llmConfigs, setLlmConfigs] = useState<LlmConfigEntry[]>([]);
  const [selectedLlmId, setSelectedLlmId] = useState("");

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Seeds the form's editable state from the query above - but only once
  // per agent name, not on every render or background refetch. This is a
  // form, not a read-only view: react-query's cache (and its periodic
  // revalidation) is what makes the initial load fast on a revisit, but
  // letting a background refetch re-run this would silently overwrite
  // whatever the person is mid-typing. `agentSummaries` (already fetched for
  // `currentStage` above) supplies displayName/isPrimary here too, on the
  // same one-shot basis - reusing it instead of a third fetch of
  // /api/team/agents for the same data.
  const seededForRef = useRef<string | null>(null);
  useEffect(() => {
    const config = configQuery.data;
    if (!config || !agentSummaries || seededForRef.current === name) return;
    seededForRef.current = name;
    const summary = agentSummaries.find((a) => a.name === name);
    setDisplayName(summary?.displayName ?? name);
    setIsPrimary(Boolean(summary?.isPrimary));
    setInstructions(config.instructions);
    setCategory(config.category ?? "");
    setDescription(config.description ?? "");
    setPricingNote(config.pricingNote ?? "");
    // A stored tools id outside the real catalog (e.g. a hallucinated
    // "bash" from a since-rejected propose_config proposal, back when
    // the write path didn't check catalog membership yet) has no
    // checkbox to uncheck below - silently drop it here so this form
    // can still save. Without this, re-submitting the untouched Set
    // just resends the same invalid id forever and the save keeps
    // failing with no way out of the form itself.
    setLlmConfigs(config.llmConfigs);
    // Same "an orphaned id has no option to select" lesson KB §14 item 7
    // already drew for the tools checkboxes above: if the stored
    // llmCredentialId no longer matches a real config (renamed/deleted
    // since), fall back to whatever the default resolves to rather than
    // leaving the picker on a value it can't render - re-saving other
    // fields would otherwise silently resend the same dangling id.
    setSelectedLlmId(
      config.llmConfigs.some((c) => c.id === config.llmCredentialId)
        ? config.llmCredentialId
        : (config.llmConfigs[0]?.id ?? ""),
    );
    setTasks(
      config.tasks.map((t) => ({
        _key: t.id,
        id: t.id,
        name: t.name,
        schedule: t.schedule,
        timezone: t.timezone,
        prompt: t.prompt,
        enabled: Boolean(t.enabled),
      })),
    );
  }, [configQuery.data, agentSummaries, name]);


  function updateTask(key: string, patch: Partial<EditableTask>) {
    setTasks((prev) => prev.map((t) => (t._key === key ? { ...t, ...patch } : t)));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    const res = await fetch(`/api/team/agent/${encodeURIComponent(name)}/config`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        displayName,
        // `tools` is deliberately absent: the mailbox toggle
        // (mailbox-tool.tsx) writes it directly, and sending a copy loaded
        // when this form mounted would undo a toggle made since.
        profile: { instructions },
        category: category.trim() || null,
        description: description.trim() || null,
        pricingNote: pricingNote.trim() || null,
        tasks: tasks.map((t) => ({
          id: t.id,
          name: t.name,
          schedule: t.schedule,
          timezone: t.timezone,
          prompt: t.prompt,
          enabled: t.enabled,
        })),
        // Omitted entirely (not just an empty string) when there's nothing
        // to pick from yet - same "leave the field out, not a placeholder
        // value" idea `tasks` already follows one level up.
        ...(selectedLlmId ? { llmCredentialId: selectedLlmId } : {}),
      }),
    });
    const data = (await res.json()) as { error?: string };
    setSaving(false);
    if (!res.ok || data.error) {
      setSaveError(data.error ?? "Something went wrong — try again.");
      return;
    }
    setSaved(true);
    // Both caches now disagree with the server: this agent's own config (a
    // background refetch is harmless here - the form already shows what was
    // just saved) and the shared agents list, which renders displayName.
    void queryClient.invalidateQueries({ queryKey: ["agent-config", name] });
    void queryClient.invalidateQueries({ queryKey: TEAM_AGENTS_QUERY_KEY });
  }

  async function onDelete() {
    if (
      !confirm(
        `Delete "${displayName}"? Its instructions, tasks and chat history go with it. ` +
          `Team memory and Activity are kept. This can't be undone.`,
      )
    )
      return;
    setDeleting(true);
    setDeleteError(null);
    const res = await fetch(`/api/team/agent/${encodeURIComponent(name)}`, { method: "DELETE" });
    const data = (await res.json()) as { error?: string };
    setDeleting(false);
    if (!res.ok || data.error) {
      setDeleteError(data.error ?? "Something went wrong — try again.");
      return;
    }
    void queryClient.invalidateQueries({ queryKey: TEAM_AGENTS_QUERY_KEY });
    router.push("/agents");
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

  return (
    <AppShell>
      <PageHeader
        eyebrow="Agent"
        title={displayName || name}
        action={
          <div className="flex items-center gap-3">
            {isPrimary && <Badge tone="neutral">Primary</Badge>}
            {currentStage && <Badge tone="wait">{currentStage}</Badge>}
            <LinkButton href={`/chat?agent=${encodeURIComponent(name)}`} variant="outline" size="sm">
              Open chat
            </LinkButton>
          </div>
        }
      />

      {loading && (
        <PageBody width="narrow">
          <div className="space-y-6" role="status" aria-label="Loading">
            {/* Name / display name / instructions / tools / model - the same
                field-by-field shape as the loaded form below, not a generic
                paragraph block. */}
            <div className="rounded-lg space-y-5 border border-border bg-card p-6">
              <div>
                <Skeleton className="mb-2 h-2.5 w-24" />
                <Skeleton className="h-9 w-full" />
              </div>
              <div>
                <Skeleton className="mb-2 h-2.5 w-28" />
                <Skeleton className="h-9 w-full" />
              </div>
              <div>
                <Skeleton className="mb-2 h-2.5 w-24" />
                <Skeleton className="h-24 w-full" />
              </div>
              <div>
                <Skeleton className="mb-2 h-2.5 w-16" />
                <Skeleton className="mb-1.5 h-3 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
            <SkeletonEntries count={2} />
          </div>
        </PageBody>
      )}
      {loadError && (
        <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
          {loadError}
        </p>
      )}

      {!loading && !loadError && !isPrimary && !instructions && tasks.length === 0 && (
        <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
          Use the form below, or{" "}
          <Link href={`/chat?agent=${encodeURIComponent(name)}`} className="text-foreground underline-offset-4 hover:underline">
            open chat
          </Link>{" "}
          and describe the job you want this agent to do.
        </p>
      )}

      {!loading && !loadError && (
        <PageBody width="narrow">
        <PageToc items={AGENT_TOC_ITEMS} />
        <div className="space-y-6">
        {/* First card on the page, above the configuration form. The address
            an agent is reachable at is the most important thing about it once
            publishing is the product, and it was the one thing this page never
            said. */}
        <section id="live" className="scroll-mt-24">
          <AgentPublicLink agentName={name} />
        </section>
        {!canManage && (
          <p className="rounded-lg border border-border bg-foreground/[0.03] px-4 py-3 text-[13px] leading-relaxed text-foreground/70">
            You can see how this agent is set up. Changing its configuration, model, or
            connections is owner/admin only.
          </p>
        )}
        <form onSubmit={onSubmit} className="space-y-6">
          <Card id="settings" className="scroll-mt-24 space-y-5 p-6">
            <Field label="Name (permanent)">
              <Input value={name} disabled />
            </Field>
            <Field label="Display name">
              <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
            </Field>
            <Field label="Instructions">
              <Textarea
                rows={6}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="This agent's own operating instructions, alongside the team-wide soul."
              />
            </Field>
            <div>
              <SectionHeader
                label="Model"
                action={
                  <LinkButton href="/connections" variant="ghost" size="sm">
                    Manage keys
                  </LinkButton>
                }
              />
              {llmConfigs.length === 0 ? (
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  No LLM key connected yet — add one from Connections.
                </p>
              ) : (
                <Select value={selectedLlmId} onChange={(e) => setSelectedLlmId(e.target.value)}>
                  {llmConfigs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.provider} / {c.model}
                      {c.effort ? ` (effort ${c.effort})` : ""}
                    </option>
                  ))}
                </Select>
              )}
            </div>

            <div>
              <SectionHeader label="Chat history" />
              {/* Fixed at a week for every agent since 9 Sep 2026 - this was
                  a dropdown, defaulting to "keep forever", which made the
                  unbounded case the default nobody chose. Stated rather than
                  offered: it is a product policy now, and a policy shown as
                  a control invites someone to look for the option to change
                  it. The number is CHAT_RETENTION_DAYS in the agent Worker;
                  this copy is the one hand-maintained quote of it. */}
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                This agent&apos;s chat transcript is kept for{" "}
                <span className="text-foreground">7 days</span>, then deleted automatically -
                and the agent stops seeing those messages as context. Swept once a day, so the
                window is a minimum rather than an exact expiry. Deleted messages
                can&apos;t be recovered.
              </p>
            </div>
          </Card>

          <Card id="analytics" className="scroll-mt-24 p-6">
            <SectionHeader label="Analytics" />
            <AgentAnalytics agentName={name} />
          </Card>

          {/* Knowledge ingestion (Tier 1, pivot doc §9). Placed directly under
              Settings and above Tasks because it is part of what the agent
              KNOWS, like its instructions - not part of what it DOES, which is
              everything from Tasks down. */}
          <Card id="knowledge" className="scroll-mt-24 p-6">
            <SectionHeader label="Knowledge" />
            <AgentKnowledge agentName={name} canManage={canManage} />
          </Card>

          <Card id="listing" className="scroll-mt-24 space-y-5 p-6">
            <SectionHeader label="Listing" />
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Shown when this agent is listed on Stranded (stage 2 — not live yet). Optional for
              now.
            </p>
            <Field label="Category">
              <Input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. customer support, research, coding"
              />
            </Field>
            <Field label="Description">
              <Textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What this agent does, for someone who isn't you."
              />
            </Field>
            <Field
              label="Pricing note"
              hint="Descriptive only — Stranded doesn't process payments or enforce this. You bill your own users through your own processor."
            >
              <Input
                value={pricingNote}
                onChange={(e) => setPricingNote(e.target.value)}
                placeholder="e.g. Free, or $5/mo via my own Stripe"
              />
            </Field>
          </Card>

          <Card id="tasks" className="scroll-mt-24 p-6">
            <SectionHeader
              label="Scheduled tasks"
              action={
                <Button type="button" variant="outline" size="sm" onClick={() => setTasks((p) => [...p, newTask()])}>
                  Add task
                </Button>
              }
            />
            <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
              Schedule accepts one of: &ldquo;every N minutes&rdquo;, &ldquo;every N hours&rdquo;,
              &ldquo;every day at HH:mm&rdquo;, &ldquo;every weekday at HH:mm&rdquo;, or &ldquo;every week
              on &lt;day[,day...]&gt; at HH:mm&rdquo;.
            </p>
            {tasks.length === 0 && (
              <p className="text-[13px] leading-relaxed text-muted-foreground">No tasks configured.</p>
            )}
            <div className="space-y-4">
              {tasks.map((t) => (
                <div key={t._key} className="rounded-lg border border-border p-4">
                  <div className="mb-3 grid gap-3 sm:grid-cols-2">
                    <Field label="Task name">
                      <Input
                        value={t.name}
                        onChange={(e) => updateTask(t._key, { name: e.target.value })}
                        required
                      />
                    </Field>
                    <Field label="Timezone">
                      <Input
                        value={t.timezone}
                        onChange={(e) => updateTask(t._key, { timezone: e.target.value })}
                        required
                      />
                    </Field>
                  </div>
                  <Field label="Schedule" className="mb-3">
                    <Input
                      value={t.schedule}
                      onChange={(e) => updateTask(t._key, { schedule: e.target.value })}
                      required
                    />
                  </Field>
                  <Field label="Prompt" className="mb-3">
                    <Textarea
                      rows={3}
                      value={t.prompt}
                      onChange={(e) => updateTask(t._key, { prompt: e.target.value })}
                      required
                    />
                  </Field>
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-black dark:accent-white"
                        checked={t.enabled}
                        onChange={(e) => updateTask(t._key, { enabled: e.target.checked })}
                      />
                      Enabled
                    </label>
                    <button
                      type="button"
                      onClick={() => setTasks((p) => p.filter((x) => x._key !== t._key))}
                      className="font-mono text-xs uppercase tracking-widest text-err underline-offset-4 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {saveError && (
            <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
              {saveError}
            </p>
          )}
          {saved && <p className="text-[13px] text-ok">Saved.</p>}
          <div className="flex flex-wrap items-center gap-3">
            {/* PATCH /api/team/agent/:name/config and DELETE
                /api/team/agent/:name are both owner/admin gated server-side
                (the agent Worker re-derives role from the capability token),
                so for a member these were buttons that could only 403. The
                notice above the form explains the absence. */}
            {canManage && (
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save changes"}
              </Button>
            )}
            <LinkButton href="/agents" variant="outline">
              Back
            </LinkButton>
          </div>

          {canManage && !isPrimary && (
            <Card className="border-err-line p-6">
              {/* Called "Delete", not "Archive" (9 Sep 2026). The button
                  always ran a hard teardown - destroyAgent() writes a
                  snapshot to R2, then calls the DO's own destroy(), which
                  is storage.deleteAll(). Nothing in the codebase ever reads
                  that snapshot back: env.ARCHIVE has two .put() call sites
                  and zero .get(), there is no restore route and no download.
                  It is operator insurance (KB §9c.5, "destroy() is
                  permanent - archive to R2 first"), not a feature, and it
                  captures 3 of the agent DO's 17 tables - not the profile,
                  not the tasks, not the transcript. Calling that "archive"
                  told people their agent was recoverable. It is not. */}
              <p className="mb-1 font-sans text-lg font-bold">Delete agent</p>
              <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
                Permanently tears this agent down — its instructions, scheduled tasks, chat
                history and trigger setup are destroyed. This can&apos;t be undone. What your
                team keeps: everything this agent wrote to team memory, and its rows in
                Activity. Its plan slot is freed immediately.
              </p>
              {deleteError && (
                <p role="alert" className="mb-3 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                  {deleteError}
                </p>
              )}
              <Button
                type="button"
                variant="danger"
                disabled={deleting}
                onClick={onDelete}
              >
                {deleting ? "Deleting…" : "Delete agent"}
              </Button>
            </Card>
          )}

          {/* The primary agent has no standalone archive/delete: every chat,
              approval, and MCP route addresses it by its fixed name, so
              removing it on its own would leave the team logged in to a
              product with no agent behind it. This card exists so that fact
              is visible here, not just an absent button a user has to
              puzzle out - the only way to remove this agent is offboarding
              the whole team. */}
          {isPrimary && (
            <Card className="border-border bg-sunken p-6">
              <p className="mb-1 font-sans text-lg font-bold">Can&apos;t be deleted on its own</p>
              <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
                This is the team&apos;s primary agent - chat, approvals, and scheduled tasks all
                run through it, so it can&apos;t be deleted individually. Removing it means
                offboarding the whole team, from your team&apos;s Danger zone.
              </p>
              <LinkButton href="/org" variant="outline" size="sm">
                Go to team settings
              </LinkButton>
            </Card>
          )}
        </form>

        {/* Per-agent vendor connections (Aug 2026): moved here from the
            team-wide Connections page, since a vendor MCP connection is
            always this agent's own DO state, not something a human should
            have to guess is "shared" or not. A sibling of the form above,
            not nested inside it - this card renders its own <form> elements
            (custom-server registration, paste-your-OAuth-app), and nested
            <form> tags are invalid HTML. Registering a brand-new custom
            server here still writes team-wide metadata/credentials, so any
            other agent's own card can connect the same one with a single
            click - see vendor-connections.tsx's own comment. */}
        {/* Outside the edit <form> for the same reason vendor connections is:
            its buttons act immediately rather than on Save. */}
        <Card id="webhook" className="scroll-mt-24 p-6">
          <SectionHeader label="Webhook trigger" />
          <WebhookTrigger agentName={name} canManage={canManage} />
        </Card>

        <Card id="email" className="scroll-mt-24 p-6">
          <SectionHeader label="Email trigger" />
          <EmailTrigger agentName={name} canManage={canManage} />
          {/* The other half of email, in the same card on purpose - both are
              read-only, one arrives and one is polled. See mailbox-tool.tsx
              for why it stopped being a "tool" on two other screens. */}
          <MailboxTool agentName={name} canManage={canManage} />
        </Card>

        <Card id="slack" className="scroll-mt-24 p-6">
          <SectionHeader
            label={
              <>
                <BrandMark brand="slack" className="h-3.5 w-3.5" />
                Slack
              </>
            }
          />
          <SlackTrigger agentName={name} canManage={canManage} />
        </Card>

        <Card id="vendors" className="scroll-mt-24 p-6">
          <SectionHeader label="Vendor connections" />
          {/* The two explainers sit here rather than only on /connections
              because this is where connecting actually happens - a guide on
              the page someone is not on is a guide nobody reads. */}
          <PerAgentConnectionNote agentName={name} className="mb-3" />
          <ConnectionGuide className="mb-4" />
          <VendorConnections agentName={name} canManage={canManage} />
        </Card>

        <Card id="prompt-footprint" className="scroll-mt-24 p-6">
          <SectionHeader label="Prompt footprint" />
          <PromptFootprint agentName={name} />
        </Card>
        </div>
        </PageBody>
      )}
    </AppShell>
  );
}
