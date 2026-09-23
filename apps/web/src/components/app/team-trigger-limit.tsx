"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { SectionHeader } from "@/components/app/app-shell";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/input";

// THE TEAM'S HOURLY TRIGGER BUDGET (23 Sep 2026). Webhooks, email, Slack, MCP
// and schedules across every agent share it, and each fire spends the
// builder's model key, so the builder picks it. Mirrors
// TEAM_TRIGGER_FIRES_CHOICES in the agent Worker, which rejects anything else.
const CHOICES = [500, 2000, 5000, 10000, 20000];

export function TeamTriggerLimit({ canManage }: { canManage: boolean }) {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["team-limits"],
    queryFn: async () => {
      const res = await fetch("/api/team/limits");
      if (!res.ok) throw new Error("Could not load limits.");
      return (await res.json()) as { triggerFiresPerHour: number };
    },
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(n: number) {
    setSaving(true);
    setError(null);
    const res = await fetch("/api/team/limits", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ triggerFiresPerHour: n }),
    });
    setSaving(false);
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setError(body.error ?? "Could not save — try again.");
      return;
    }
    queryClient.setQueryData(["team-limits"], { triggerFiresPerHour: n });
  }

  return (
    <section id="limits" className="scroll-mt-24">
      <SectionHeader label="Limits" />
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <label htmlFor="team-trigger-limit" className="max-w-md">
            <span className="block text-[13px] font-semibold text-foreground">
              Automatic runs per hour
            </span>
            <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
              Every webhook, email, Slack message, editor call and schedule across all your agents
              shares this budget. Each one spends your model key. Past it, automatic runs wait for
              the next hour; customer chat is not affected.
            </span>
          </label>
          <Select
            id="team-trigger-limit"
            className="w-auto"
            value={data?.triggerFiresPerHour ?? 2000}
            disabled={!canManage || saving || !data}
            onChange={(e) => save(Number(e.target.value))}
          >
            {CHOICES.map((n) => (
              <option key={n} value={n}>
                {n.toLocaleString()} runs
              </option>
            ))}
          </Select>
        </div>
        {error && (
          <p role="alert" className="mt-3 rounded-md bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
            {error}
          </p>
        )}
      </Card>
    </section>
  );
}
