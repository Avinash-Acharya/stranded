"use client";

import { useState } from "react";
import { SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { patchAgentConfig } from "@/lib/agent-config";

// MUST A CUSTOMER APPROVE WHAT THIS AGENT DOES? (23 Sep 2026)
//
// On by default. A customer connects their own Gmail or calendar to somebody
// else's agent; asking them before each send, write or booking is what makes
// that a reasonable thing to do. Each customer can still choose "always
// allow" for themselves in their chat. Turning this off is for an agent whose
// actions are harmless - and it writes immediately, outside the settings
// form, like every other capability grant on this page.
export function EndUserApprovalToggle({
  agentName,
  enabled,
  canManage,
  onSaved,
}: {
  agentName: string;
  enabled: boolean;
  canManage: boolean;
  onSaved: () => void;
}) {
  const [value, setValue] = useState(enabled);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(next: boolean) {
    setValue(next);
    setSaving(true);
    setError(null);
    const result = await patchAgentConfig(agentName, { endUserApproval: next });
    setSaving(false);
    if (!result.ok) {
      setValue(!next);
      setError(result.error);
      return;
    }
    onSaved();
  }

  return (
    <Card className="p-6">
      <SectionHeader
        label="Customer approvals"
        action={value ? <Badge tone="ok">On</Badge> : <Badge tone="neutral">Off</Badge>}
      />
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 accent-black dark:accent-white"
          checked={value}
          disabled={!canManage || saving}
          onChange={(e) => toggle(e.target.checked)}
        />
        <span>
          <span className="block text-[13px] font-semibold text-foreground">
            Ask customers before the agent acts on their accounts
          </span>
          <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
            When the agent is about to use a connected account, send something, drive a browser or
            run code, the customer sees what it wants to do in their chat and chooses Allow or
            Deny. Searching your knowledge and reading pages you allowed never asks.
          </span>
          <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
            Each customer can pick &ldquo;Always allow&rdquo; for this agent. Runs nobody is
            watching - schedules, webhooks, Slack, email and MCP - never ask, because nobody is
            there to answer; the customer set those up themselves.
          </span>
        </span>
      </label>
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
        >
          {error}
        </p>
      )}
    </Card>
  );
}
