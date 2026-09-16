"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { patchAgentConfig } from "@/lib/agent-config";
import { endUserMcpUrl } from "@/lib/mcp-end-user";

// MAY THIS AGENT'S CUSTOMERS REACH IT FROM THEIR EDITOR? (16 Sep 2026)
//
// The builder's grant over inbound MCP - `/api/mcp/u/<org>`, the endpoint a
// customer adds to Claude Code or Cursor. Off until a human turns it on, and
// that default is the same judgement `end_user_schedules` was given: what is
// being granted is SPEND. `ask_agent` runs a real turn on the builder's model
// key, unattended, from a machine they will never see, where a retry loop is
// an ordinary Tuesday.
//
// ON THE CONNECTIONS TAB, and the direction is the thing to keep straight.
// Everything else here is OUTBOUND - what this agent can reach, signed in as
// itself. This is INBOUND - who may reach this agent. They share a protocol
// and nothing else, which is exactly why the two are separate cards with the
// arrow spelled out in the copy rather than one section called "MCP".
//
// WRITES IMMEDIATELY, no save bar, matching every other control on this tab
// (a vendor connect, a disconnect). The optimistic flip is reverted if the
// PATCH fails - a permission that shows itself as on while the server has it
// off is the one lie this control must not tell.
export function EndUserMcpToggle({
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
  const { data: org } = authClient.useActiveOrganization();
  const [value, setValue] = useState(enabled);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(next: boolean) {
    setValue(next);
    setSaving(true);
    setError(null);
    const result = await patchAgentConfig(agentName, { endUserMcp: next });
    setSaving(false);
    if (!result.ok) {
      setValue(!next);
      setError(result.error);
      return;
    }
    onSaved();
  }

  // The address a customer actually adds. Built from the browser's own origin
  // for the same reason the customer's own Developer page does it: it stays
  // right under `next dev` and on preview without a second env var to keep in
  // step with this one.
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const url = org?.slug ? endUserMcpUrl(origin, org.slug) : null;

  return (
    <Card className="mb-6 p-6">
      <SectionHeader
        label="Customer access"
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
            Let customers use this agent from their editor
          </span>
          {/* What it costs, in the builder's terms. A permission whose
              consequence is invisible is one that gets switched on to see
              what happens. */}
          <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
            Customers connect Stranded to Claude Code, Cursor or anything else that speaks MCP, and
            this agent appears there alongside your others that allow it. Each message runs on your
            model key against their own copy of the agent — you never see what they send.
          </span>
          <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
            Off means this agent is not listed and cannot be reached by name from anyone&rsquo;s
            editor, straight away — they keep using it on the web exactly as before.
          </span>
        </span>
      </label>

      {value && url && (
        <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
          Your customers add{" "}
          <code className="rounded-md bg-sunken px-1.5 py-0.5 font-mono text-xs text-foreground">
            {url}
          </code>{" "}
          — one endpoint for your whole org, listed for them on their own dashboard.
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
