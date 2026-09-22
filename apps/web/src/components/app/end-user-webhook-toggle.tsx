"use client";

import { useState } from "react";
import { SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { patchAgentConfig } from "@/lib/agent-config";

// MAY THIS AGENT'S CUSTOMERS ARM THEIR OWN WEBHOOK? (22 Sep 2026)
//
// The fifth capability grant, and the sharpest one. The other four hand a
// customer something they use while they are here - a schedule they typed, an
// image they attached, an editor they connected, a Slack workspace they own.
// This one hands an ADDRESS to a machine that is not the builder's, and that
// machine can then spend the builder's model key, unattended, against an
// agent holding that customer's connected accounts.
//
// INSIDE THE BUILDER'S OWN WEBHOOK CARD rather than in a card of its own.
// The two are the same trigger pointed at two different Durable Objects, and
// a builder reading "Webhook" should find out in that one place that their
// customers can have one too. It is also where the rate window is already
// explained, which is the number that bounds what this grant costs.
//
// WRITES IMMEDIATELY and reverts on failure, the same as the inbound-MCP
// toggle: a permission that draws itself as on while the server has it off is
// the one lie a control like this must not tell.
//
// WHAT TURNING IT OFF DOES. Each customer's hook row is left alone - the
// secret, the deliveries, the URL they may already have pasted into somebody
// else's CI config. What stops is the firing: `handleWebhook` re-reads this
// grant before it accepts a delivery, so revocation lands on hooks that are
// already armed rather than only on new ones, and granting it again restores
// exactly what they had. Deleting somebody's configuration as a side effect
// of a toggle is not something a builder can undo by toggling back.
export function EndUserWebhookToggle({
  agentName,
  enabled,
  canManage,
  onSaved,
}: {
  agentName: string;
  enabled: boolean;
  canManage: boolean;
  /** Re-read the agent config, so the tab and this control cannot disagree
   *  after a write. */
  onSaved: () => void;
}) {
  const [value, setValue] = useState(enabled);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(next: boolean) {
    setValue(next);
    setSaving(true);
    setError(null);
    const result = await patchAgentConfig(agentName, { endUserWebhooks: next });
    setSaving(false);
    if (!result.ok) {
      setValue(!next);
      setError(result.error);
      return;
    }
    onSaved();
  }

  return (
    <div className="mt-6 border-t border-border pt-6">
      <SectionHeader
        label="Customer webhooks"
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
            Let customers give this agent their own webhook
          </span>
          {/* What it costs, in the builder's terms and with the number that
              bounds it. A permission whose consequence is invisible is one
              that gets switched on to see what happens. */}
          <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
            Each customer gets their own URL and their own secret, firing on their own copy of
            this agent with the accounts they connected — you never see the payload. Every
            delivery spends your model key, unattended, up to the same hourly cap as your own
            hook above, and your team-wide ceiling still applies across all of them.
          </span>
          <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
            Turning this off stops every customer hook firing immediately but doesn&apos;t delete
            them, so turning it back on restores what they had.
          </span>
          <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
            Once saved, a Webhook section appears on the Triggers tab of each customer&apos;s own
            dashboard for this agent.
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
    </div>
  );
}
