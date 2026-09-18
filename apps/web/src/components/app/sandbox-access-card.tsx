"use client";

import { useState } from "react";
import { Terminal } from "lucide-react";
import { SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { patchAgentConfig } from "@/lib/agent-config";

// MAY THIS AGENT RUN CODE? (18 Sep 2026)
//
// The builder's half of a two-party gate. The other half is the team's
// sandbox add-on, which only an operator can switch on - so this card is
// not drawn at all unless the team already holds it.
//
// NOT DRAWN, RATHER THAN DRAWN AND DISABLED. A greyed-out switch with
// "upgrade to unlock" beside it is the disabled-control-as-upsell this
// product has refused to draw since `end-user-schedules.tsx`, and there is
// a second reason here: a builder who granted it without the add-on would
// have an agent carrying a tool that always refuses, which reads as our bug
// rather than as a thing they have not bought.
//
// WHAT THE COPY OWES THEM. Code execution is the one capability where the
// interesting facts are the limits: no network, nothing persists, thirty
// seconds. A builder who does not know those will write an agent whose job
// is to fetch a URL in Python and wonder why it never works. Saying it here
// is cheaper than saying it in a support conversation.

export function SandboxAccessCard({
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
    const result = await patchAgentConfig(agentName, { sandboxAccess: next });
    setSaving(false);
    if (!result.ok) {
      setValue(!next);
      setError(result.error);
      return;
    }
    onSaved();
  }

  return (
    <Card className="mb-6 p-6">
      <SectionHeader
        label="Running code"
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
          <span className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
            <Terminal className="h-4 w-4" aria-hidden />
            Let this agent run Python or JavaScript
          </span>
          <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
            It gets a private Linux sandbox for work that is easier to compute than to reason
            about — arithmetic over a lot of numbers, reshaping data, checking a calculation,
            drawing a chart. Python has pandas, numpy and matplotlib.
          </span>
          <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
            The sandbox has <strong className="font-semibold">no internet access</strong> and
            cannot reach any of your connected accounts — it only sees what the agent puts in the
            program. Nothing it writes survives the run, and a program is stopped after thirty
            seconds.
          </span>
        </span>
      </label>

      {value && (
        <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
          Each of your customers gets their own sandbox, so one customer&rsquo;s files are never
          visible to another&rsquo;s.
        </p>
      )}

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
