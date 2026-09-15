"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import { EmptyState, SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { relativeTime } from "@/lib/my-agents-client";

// A CUSTOMER'S OWN SCHEDULES, on their own instance of somebody else's agent.
//
// This is the first thing on the customer side that SPENDS - every other page
// there reads. So it is the one place the dashboard has to be honest about
// whose money it is: the runs happen on the operator's model key, unattended,
// until the customer turns them off. That sentence is in the UI, not just in
// this comment.
//
// THREE STATES, AND THE FIRST ONE IS THE IMPORTANT ONE:
//   - the builder has not granted this -> the section does not render at all.
//     Not a disabled form and not an upsell: whether this agent offers
//     schedules is the operator's product decision, and a greyed-out control
//     invites a customer to go asking for something the operator deliberately
//     did not offer.
//   - granted, nothing scheduled yet -> an empty state that says what a
//     schedule is for.
//   - granted, with schedules -> the editor.
//
// Every rule that matters is enforced on the agent Worker
// (`end-user-schedules.ts`), re-read at save time so a revocation lands
// immediately. Nothing here is a security boundary; the cap and the grammar
// are repeated in the UI only so a refusal is rare rather than surprising.

type EndUserTask = {
  id?: string;
  name: string;
  schedule: string;
  timezone: string;
  prompt: string;
  enabled: boolean;
  lastRunAt?: string | null;
  lastRunStatus?: string | null;
};

type SchedulesResponse = {
  allowed: boolean;
  maxTasks: number;
  tasks: EndUserTask[];
  error?: string;
};

type Editable = EndUserTask & { _key: string };

export function endUserSchedulesKey(team: string, agent: string) {
  return ["my-schedules", team, agent] as const;
}

async function fetchSchedules(team: string, agent: string): Promise<SchedulesResponse> {
  const res = await fetch(
    `/api/me/schedules?team=${encodeURIComponent(team)}&agent=${encodeURIComponent(agent)}`,
  );
  const data = (await res.json()) as SchedulesResponse;
  if (data.error) throw new Error(data.error);
  return data;
}

/** The browser's own zone, so a new schedule defaults to the time the person
 *  means rather than to UTC. Falls back to UTC where Intl is unavailable or
 *  refuses, which is the same value the field used to be hardcoded to. */
function localTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function newTask(): Editable {
  return {
    _key: crypto.randomUUID(),
    name: "Morning digest",
    schedule: "every day at 09:00",
    timezone: localTimezone(),
    prompt: "",
    enabled: true,
  };
}

export function EndUserSchedules({ team, agent }: { team: string; agent: string }) {
  const queryClient = useQueryClient();
  const [tasks, setTasks] = useState<Editable[] | null>(null);
  const [saved, setSaved] = useState(false);

  const query = useQuery({
    queryKey: endUserSchedulesKey(team, agent),
    queryFn: () => fetchSchedules(team, agent),
  });

  // Seeded from the server once per load. A background refetch must not
  // overwrite what somebody is mid-typing - the same rule the builder's own
  // forms follow, for the same reason.
  useEffect(() => {
    if (!query.data || tasks !== null) return;
    setTasks(query.data.tasks.map((t) => ({ ...t, _key: t.id ?? crypto.randomUUID() })));
  }, [query.data, tasks]);

  const save = useMutation({
    mutationFn: async (rows: Editable[]) => {
      const res = await fetch("/api/me/schedules", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          team,
          agent,
          tasks: rows.map(({ _key, lastRunAt, lastRunStatus, ...row }) => row),
        }),
      });
      const body = (await res.json()) as { error?: string; tasks?: EndUserTask[] };
      if (!res.ok || body.error) throw new Error(body.error ?? "That did not save.");
      return body.tasks ?? [];
    },
    onSuccess: (rows) => {
      setSaved(true);
      setTasks(rows.map((t) => ({ ...t, _key: t.id ?? crypto.randomUUID() })));
      void queryClient.invalidateQueries({ queryKey: endUserSchedulesKey(team, agent) });
    },
  });

  if (query.isPending) return <Skeleton className="h-28 w-full" />;
  // A failed read says nothing rather than claiming the feature is off: "this
  // operator does not offer schedules" and "we could not reach the server" are
  // different facts and only one of them is this component's to assert.
  if (query.error || !query.data) return null;
  // The builder has not granted it. Renders nothing at all - see the header.
  if (!query.data.allowed) return null;

  const rows = tasks ?? [];
  const atCap = rows.length >= query.data.maxTasks;

  function update(key: string, patch: Partial<Editable>) {
    setSaved(false);
    setTasks((prev) => (prev ?? []).map((t) => (t._key === key ? { ...t, ...patch } : t)));
  }

  return (
    <section className="mb-10">
      <SectionHeader
        label="Your schedules"
        count={rows.length}
        action={
          !atCap && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSaved(false);
                setTasks([...(rows ?? []), newTask()]);
              }}
            >
              Add a schedule
            </Button>
          )
        }
      />
      <p className="mb-4 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
        Work this agent does for you without you asking. It runs on your own copy of the agent,
        with the accounts you connected, and nobody else sees it — not the operator, not other
        customers. Each run costs the operator model credits, so keep to what you will read.
      </p>

      {rows.length === 0 && (
        <EmptyState
          title="Nothing scheduled"
          message="A schedule is a message you would otherwise send every morning. Write it once, pick when, and the agent does it on its own."
          icon={<CalendarClock className="h-8 w-8" />}
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => setTasks([newTask()])}>
              Add a schedule
            </Button>
          }
        />
      )}

      {rows.length > 0 && (
        <div className="space-y-4">
          {rows.map((t) => (
            <Card key={t._key} className="p-5">
              <div className="mb-3 grid gap-3 sm:grid-cols-2">
                <Field label="Name">
                  <Input value={t.name} onChange={(e) => update(t._key, { name: e.target.value })} />
                </Field>
                <Field label="Timezone">
                  <Input
                    value={t.timezone}
                    onChange={(e) => update(t._key, { timezone: e.target.value })}
                  />
                </Field>
              </div>
              <Field
                label="When"
                hint="“every day at 09:00”, “every weekday at 08:30”, “every week on mon at 17:00”, or “every N hours”."
                className="mb-3"
              >
                <Input
                  value={t.schedule}
                  onChange={(e) => update(t._key, { schedule: e.target.value })}
                />
              </Field>
              <Field label="What to ask it" className="mb-3">
                <Textarea
                  rows={3}
                  value={t.prompt}
                  onChange={(e) => update(t._key, { prompt: e.target.value })}
                  placeholder="Summarise anything that came in overnight and flag what needs me."
                />
              </Field>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-black dark:accent-white"
                    checked={t.enabled}
                    onChange={(e) => update(t._key, { enabled: e.target.checked })}
                  />
                  On
                </label>
                <div className="flex items-center gap-3">
                  {/* Whether it actually ran, which is the thing a schedule
                      silently fails at. */}
                  {t.lastRunAt && (
                    <span className="font-mono text-[11px] text-muted-foreground">
                      last run {relativeTime(t.lastRunAt)}
                      {t.lastRunStatus === "error" && (
                        <span className="text-err"> · failed</span>
                      )}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSaved(false);
                      setTasks(rows.filter((x) => x._key !== t._key));
                    }}
                    className="font-mono text-xs uppercase tracking-widest text-err underline-offset-4 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {atCap && (
        <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
          You have all {query.data.maxTasks} of your schedules on this agent. Remove one to add
          another.
        </p>
      )}

      {save.error && (
        <p
          role="alert"
          className="mt-4 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
        >
          {save.error instanceof Error ? save.error.message : "That did not save."}
        </p>
      )}

      <div className="mt-4 flex items-center gap-3">
        <Button type="button" disabled={save.isPending} onClick={() => save.mutate(rows)}>
          {save.isPending ? "Saving…" : "Save schedules"}
        </Button>
        {saved && !save.isPending && <Badge tone="ok">Saved</Badge>}
      </div>
    </section>
  );
}
