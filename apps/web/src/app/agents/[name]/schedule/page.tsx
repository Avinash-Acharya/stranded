"use client";

import { useState } from "react";
import { AgentSaveBar, AgentTabShell } from "@/components/app/agent-tab";
import { SectionHeader } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { patchAgentConfig, type AgentTaskRow } from "@/lib/agent-config";

// When this agent wakes up on its own, and who else is allowed to decide that.
//
// The second half is new (15 Sep 2026) and is a capability grant, not a
// preference: switching it on lets every CUSTOMER of this agent arm recurring
// turns that run unattended on the builder's own model key. It is off until
// somebody deliberately turns it on, and turning it off again stops existing
// customer schedules firing without deleting them - see `end_user_schedules`
// on the agent Worker for why revoking does not destroy.

type EditableTask = {
  _key: string;
  id?: string;
  name: string;
  schedule: string;
  timezone: string;
  prompt: string;
  enabled: boolean;
};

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

function toEditable(rows: AgentTaskRow[]): EditableTask[] {
  return rows.map((t) => ({
    _key: t.id,
    id: t.id,
    name: t.name,
    schedule: t.schedule,
    timezone: t.timezone,
    prompt: t.prompt,
    enabled: Boolean(t.enabled),
  }));
}

export default function AgentSchedulePage() {
  return (
    <AgentTabShell
      tab="Schedule"
      description="Work this agent does without anyone asking. Each task is a prompt on a repeating schedule — the thing a chat window cannot do."
    >
      {(ctx) => <ScheduleForm key={ctx.name} {...ctx} />}
    </AgentTabShell>
  );
}

function ScheduleForm({
  name,
  canManage,
  config,
  invalidate,
}: Parameters<Parameters<typeof AgentTabShell>[0]["children"]>[0]) {
  const [tasks, setTasks] = useState<EditableTask[]>(() => toEditable(config.tasks));
  const [endUserSchedules, setEndUserSchedules] = useState(config.endUserSchedules);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function updateTask(key: string, patch: Partial<EditableTask>) {
    setTasks((prev) => prev.map((t) => (t._key === key ? { ...t, ...patch } : t)));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    const result = await patchAgentConfig(name, {
      tasks: tasks.map((t) => ({
        id: t.id,
        name: t.name,
        schedule: t.schedule,
        timezone: t.timezone,
        prompt: t.prompt,
        enabled: t.enabled,
      })),
      // Its own top-level field, never inside `profile`: `profile` is the
      // shape `propose_config` patches, and a capability grant in there would
      // let the model propose widening what its own customers may make it do.
      endUserSchedules,
    });
    setSaving(false);
    if (!result.ok) {
      setSaveError(result.error);
      return;
    }
    setSaved(true);
    invalidate();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <Card className="p-6">
        <SectionHeader
          label="Scheduled tasks"
          count={tasks.length}
          action={
            canManage && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTasks((p) => [...p, newTask()])}
              >
                Add task
              </Button>
            )
          }
        />
        <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
          Schedule accepts one of: &ldquo;every N minutes&rdquo;, &ldquo;every N hours&rdquo;,
          &ldquo;every day at HH:mm&rdquo;, &ldquo;every weekday at HH:mm&rdquo;, or &ldquo;every
          week on &lt;day[,day...]&gt; at HH:mm&rdquo;.
        </p>
        {tasks.length === 0 && (
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            Nothing scheduled. This agent only runs when someone talks to it or a trigger fires.
          </p>
        )}
        <div className="space-y-4">
          {tasks.map((t) => (
            <div key={t._key} className="rounded-lg border border-border p-4">
              <div className="mb-3 grid gap-3 sm:grid-cols-2">
                <Field label="Task name">
                  <Input
                    value={t.name}
                    onChange={(e) => updateTask(t._key, { name: e.target.value })}
                    disabled={!canManage}
                    required
                  />
                </Field>
                <Field label="Timezone">
                  <Input
                    value={t.timezone}
                    onChange={(e) => updateTask(t._key, { timezone: e.target.value })}
                    disabled={!canManage}
                    required
                  />
                </Field>
              </div>
              <Field label="Schedule" className="mb-3">
                <Input
                  value={t.schedule}
                  onChange={(e) => updateTask(t._key, { schedule: e.target.value })}
                  disabled={!canManage}
                  required
                />
              </Field>
              <Field label="Prompt" className="mb-3">
                <Textarea
                  rows={3}
                  value={t.prompt}
                  onChange={(e) => updateTask(t._key, { prompt: e.target.value })}
                  disabled={!canManage}
                  required
                />
              </Field>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-black dark:accent-white"
                    checked={t.enabled}
                    disabled={!canManage}
                    onChange={(e) => updateTask(t._key, { enabled: e.target.checked })}
                  />
                  Enabled
                </label>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setTasks((p) => p.filter((x) => x._key !== t._key))}
                    className="font-mono text-xs uppercase tracking-widest text-err underline-offset-4 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-6">
        <SectionHeader label="Customer schedules" />
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-black dark:accent-white"
            checked={endUserSchedules}
            disabled={!canManage}
            onChange={(e) => setEndUserSchedules(e.target.checked)}
          />
          <span>
            <span className="block text-[13px] font-semibold text-foreground">
              Let customers schedule their own work
            </span>
            {/* Says what it costs the builder, in the builder's terms. A
                permission whose consequence is invisible is one that gets
                switched on to see what happens. */}
            <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
              Each customer gets their own schedules, running on their own copy of this agent with
              the accounts they connected — you never see their prompts. Every run spends your
              model key, unattended, until they turn it off. Up to 5 schedules each.
            </span>
            <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
              Turning this off stops their schedules firing but doesn&apos;t delete them, so
              turning it back on restores what they had.
            </span>
            {/* WHERE IT SHOWS UP, said here because it did not used to show
                up anywhere (17 Sep 2026). This grant spent a day as a toggle
                whose only visible effect was a section at the foot of a
                customer's Setup page, which meant a builder could switch it
                on and reasonably conclude nothing had happened. A permission
                nobody can see the result of is one that gets switched on to
                find out. */}
            <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
              Once saved, a Schedule tab appears in each customer&apos;s own dashboard for this
              agent, and their About tab says you offer it. With this off, neither exists.
            </span>
          </span>
        </label>
      </Card>

      <AgentSaveBar canManage={canManage} saving={saving} saved={saved} error={saveError} />
    </form>
  );
}
