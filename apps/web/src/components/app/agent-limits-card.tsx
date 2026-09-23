"use client";

import { useState } from "react";
import { SectionHeader } from "@/components/app/app-shell";
import { Card } from "@/components/ui/card";
import { patchAgentConfig } from "@/lib/agent-config";

// THE BUILDER'S LIMITS (23 Sep 2026). Both spend the builder's own model key,
// so the builder sets them. The choices mirror TURN_TOKEN_BUDGETS and
// CUSTOMER_RUNS_PER_HOUR_CHOICES in the agent Worker, which rejects anything
// else. Writes immediately and outside the settings form, like the grants
// beside it, so a limit never rides along on an unrelated save.
const TOKEN_BUDGETS = [50_000, 100_000, 250_000, 500_000, 1_000_000, 2_000_000];
const RUNS_PER_HOUR = [30, 60, 120, 200, 500, 1000];

function tokens(n: number) {
  return n >= 1_000_000 ? `${n / 1_000_000}M tokens` : `${n / 1000}k tokens`;
}

export function AgentLimitsCard({
  agentName,
  turnTokenBudget,
  customerRunsPerHour,
  canManage,
  onSaved,
}: {
  agentName: string;
  turnTokenBudget: number;
  customerRunsPerHour: number;
  canManage: boolean;
  onSaved: () => void;
}) {
  const [budget, setBudget] = useState(turnTokenBudget);
  const [runs, setRuns] = useState(customerRunsPerHour);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(patch: { turnTokenBudget?: number; customerRunsPerHour?: number }) {
    const before = { budget, runs };
    if (patch.turnTokenBudget !== undefined) setBudget(patch.turnTokenBudget);
    if (patch.customerRunsPerHour !== undefined) setRuns(patch.customerRunsPerHour);
    setSaving(true);
    setError(null);
    const result = await patchAgentConfig(agentName, patch);
    setSaving(false);
    if (!result.ok) {
      setBudget(before.budget);
      setRuns(before.runs);
      setError(result.error);
      return;
    }
    onSaved();
  }

  const select =
    "h-9 rounded-md bg-card px-2 text-[13px] text-foreground shadow-raise outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-60";

  return (
    <Card className="p-6">
      <SectionHeader label="Limits" />
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <label htmlFor="limit-turn-budget" className="max-w-md">
            <span className="block text-[13px] font-semibold text-foreground">Budget per message</span>
            <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
              How many tokens one message may spend on your model key, across every tool call it
              makes. When it runs out the agent stops using tools and answers with what it has.
            </span>
          </label>
          <select
            id="limit-turn-budget"
            className={select}
            value={budget}
            disabled={!canManage || saving}
            onChange={(e) => save({ turnTokenBudget: Number(e.target.value) })}
          >
            {TOKEN_BUDGETS.map((n) => (
              <option key={n} value={n}>
                {tokens(n)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <label htmlFor="limit-customer-runs" className="max-w-md">
            <span className="block text-[13px] font-semibold text-foreground">Runs per customer, per hour</span>
            <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
              A safety net against one customer spending your key in a loop. Past it their messages
              are refused until the hour rolls over. Below 120, a busy Slack channel can hit it.
            </span>
          </label>
          <select
            id="limit-customer-runs"
            className={select}
            value={runs}
            disabled={!canManage || saving}
            onChange={(e) => save({ customerRunsPerHour: Number(e.target.value) })}
          >
            {RUNS_PER_HOUR.map((n) => (
              <option key={n} value={n}>
                {n} runs
              </option>
            ))}
          </select>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
          {error}
        </p>
      )}
    </Card>
  );
}
