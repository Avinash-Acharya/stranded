"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { AgentSaveBar, AgentTabShell } from "@/components/app/agent-tab";
import { SectionHeader } from "@/components/app/app-shell";
import { AgentLimitsCard } from "@/components/app/agent-limits-card";
import { EndUserUploadsToggle } from "@/components/app/end-user-uploads-toggle";
import { EndUserApprovalToggle } from "@/components/app/end-user-approval-toggle";
import { PromptFootprint } from "@/components/app/prompt-footprint";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { patchAgentConfig } from "@/lib/agent-config";
import { TEAM_AGENTS_QUERY_KEY } from "@/lib/team-agents";

// What this agent IS: its name, what it is told to do, what it thinks with,
// and how to get rid of it. Everything about what it DOES lives on the other
// six tabs.
//
// Prompt footprint is here rather than on its own tab because it is not a
// thing a builder configures - it is the receipt for what they configured on
// this page (instructions) and the Connections one (tools). It answers "why
// is this agent expensive", which is a question about the settings above it.

export default function AgentSettingsPage() {
  return (
    <AgentTabShell tab="Settings">
      {(ctx) => <SettingsForm key={ctx.name} {...ctx} />}
    </AgentTabShell>
  );
}

function SettingsForm({
  name,
  displayName: initialDisplayName,
  isPrimary,
  canManage,
  config,
  invalidate,
}: Parameters<
  Parameters<typeof AgentTabShell>[0]["children"]
>[0]) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [instructions, setInstructions] = useState(config.instructions);
  const [selectedLlmId, setSelectedLlmId] = useState(
    // Same "an orphaned id has no option to select" lesson KB §14 item 7 drew
    // for the tools checkboxes: if the stored id no longer matches a real
    // config (renamed or deleted since), fall back to whatever the default
    // resolves to rather than leaving the picker on a value it cannot render.
    config.llmConfigs.some((c) => c.id === config.llmCredentialId)
      ? config.llmCredentialId
      : // "llm" is the default slot, which is what the agent actually
        // runs on when its pointer dangles (resolveLlmCredential). The
        // first row was a named config it was not using (26 Sep 2026).
        (config.llmConfigs.find((c) => c.id === "llm")?.id ?? config.llmConfigs[0]?.id ?? ""),
  );

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Seeds from the query ONCE per agent, never on a background refetch: this
  // is a form, and letting react-query's revalidation re-run this would
  // silently overwrite whatever the person is mid-typing. `key={ctx.name}` on
  // the component above is what makes "once per agent" work - switching
  // agents remounts rather than re-seeding.
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current) return;
    seeded.current = true;
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    const result = await patchAgentConfig(name, {
      displayName,
      // ONLY the fields this tab owns. `tools` is absent because the mailbox
      // toggle writes it directly; `tasks` because the Schedule tab does;
      // listing metadata because the Listing tab does. Sending a copy loaded
      // when this form mounted would undo a change made on another tab.
      profile: { instructions },
      ...(selectedLlmId ? { llmCredentialId: selectedLlmId } : {}),
    });
    setSaving(false);
    if (!result.ok) {
      setSaveError(result.error);
      return;
    }
    setSaved(true);
    invalidate();
  }

  async function onDelete() {
    if (
      !confirm(
        `Delete "${displayName}"? Its instructions, schedules and chat history go with it, ` +
          `along with every customer's own copy of it. This can't be undone.`,
      )
    )
      return;
    setDeleting(true);
    setDeleteError(null);
    const res = await fetch(`/api/team/agent/${encodeURIComponent(name)}`, { method: "DELETE" });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setDeleting(false);
    if (!res.ok || data.error) {
      setDeleteError(data.error ?? "Something went wrong — try again.");
      return;
    }
    void queryClient.invalidateQueries({ queryKey: TEAM_AGENTS_QUERY_KEY });
    router.push("/overview");
  }

  return (
    <div className="space-y-6">
      <form onSubmit={onSubmit} className="space-y-6">
        <Card className="space-y-5 p-6">
          <Field
            label="Name (permanent)"
            hint="This is the address your customers use and the key this agent's storage is filed under, so it can never change."
          >
            <Input value={name} disabled />
          </Field>
          <Field label="Display name">
            <Input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              disabled={!canManage}
              required
            />
          </Field>
          <Field label="Instructions">
            <Textarea
              rows={10}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              disabled={!canManage}
              placeholder="This agent's own operating instructions."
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
            {config.llmConfigs.length === 0 ? (
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                No LLM key connected yet — add one from Keys.
              </p>
            ) : (
              <Select
                value={selectedLlmId}
                onChange={(e) => setSelectedLlmId(e.target.value)}
                disabled={!canManage}
              >
                {config.llmConfigs.map((c) => (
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
            {/* Fixed at a week for every agent since 9 Sep 2026 - this was a
                dropdown defaulting to "keep forever", which made the unbounded
                case the default nobody chose. Stated rather than offered: it
                is a product policy, and a policy shown as a control invites
                someone to look for the option to change it. The number is
                CHAT_RETENTION_DAYS in the agent Worker; this copy is the one
                hand-maintained quote of it. */}
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              This agent&apos;s chat transcript is kept for{" "}
              <span className="text-foreground">7 days</span>, then deleted automatically - and
              the agent stops seeing those messages as context. Swept once a day, so the window
              is a minimum rather than an exact expiry. Deleted messages can&apos;t be recovered.
            </p>
          </div>
        </Card>

        <AgentSaveBar canManage={canManage} saving={saving} saved={saved} error={saveError} />
      </form>

      {/* OUTSIDE THE FORM ABOVE, deliberately. This is a capability grant and
          it writes immediately on its own PATCH, so it can never ride along
          on a save somebody made to change their instructions - the same
          separation `EndUserMcpToggle` keeps on the Connections tab, and the
          same reason `end_user_uploads` is absent from `AgentProfileWrite`
          agent-side. Placed here rather than further down because it is a
          claim about the model picker two cards up. */}
      <EndUserUploadsToggle
        agentName={name}
        enabled={config.endUserUploads}
        canManage={canManage}
        onSaved={invalidate}
      />

      <EndUserApprovalToggle
        agentName={name}
        enabled={config.endUserApproval}
        canManage={canManage}
        onSaved={invalidate}
      />

      <AgentLimitsCard
        agentName={name}
        turnTokenBudget={config.turnTokenBudget ?? 100_000}
        customerRunsPerHour={config.customerRunsPerHour ?? 120}
        canManage={canManage}
        onSaved={invalidate}
      />

      <Card className="p-6">
        <SectionHeader label="Prompt footprint" />
        <PromptFootprint agentName={name} />
      </Card>

      {canManage && !isPrimary && (
        <Card className="border-err-line p-6">
          {/* Called "Delete", not "Archive" (9 Sep 2026). The button always ran
              a hard teardown - destroyAgent() writes a snapshot to R2, then
              calls the DO's own destroy(), which is storage.deleteAll().
              Nothing in the codebase ever reads that snapshot back: env.ARCHIVE
              has two .put() call sites and zero .get(), there is no restore
              route and no download. It is operator insurance (KB §9c.5), not a
              feature. Calling that "archive" told people their agent was
              recoverable. It is not. */}
          <p className="mb-1 font-sans text-lg font-bold">Delete agent</p>
          <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
            Permanently tears this agent down — its instructions, schedules, chat history and
            trigger setup are destroyed, along with every customer&apos;s own instance of it and
            the accounts they connected to it. This can&apos;t be undone. What your org keeps:
            its rows in Activity. Its plan slot is freed immediately.
          </p>
          {deleteError && (
            <p
              role="alert"
              className="mb-3 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
            >
              {deleteError}
            </p>
          )}
          <Button type="button" variant="danger" disabled={deleting} onClick={onDelete}>
            {deleting ? "Deleting…" : "Delete agent"}
          </Button>
        </Card>
      )}

      {/* The primary agent has no standalone delete: every chat, approval and
          MCP route can address it by name when none is given, so removing it
          on its own would leave the org logged in to a product with no agent
          behind it. This card exists so that fact is visible rather than an
          absent button somebody has to puzzle out. */}
      {isPrimary && (
        <Card className="border-border bg-sunken p-6">
          <p className="mb-1 font-sans text-lg font-bold">Can&apos;t be deleted on its own</p>
          <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
            This is your org&apos;s primary agent - chat, approvals and scheduled tasks fall back
            to it, so it can&apos;t be deleted individually. Removing it means offboarding the
            whole org, from your org&apos;s Danger zone.
          </p>
          <LinkButton href="/org" variant="outline" size="sm">
            Go to org settings
          </LinkButton>
        </Card>
      )}
    </div>
  );
}
