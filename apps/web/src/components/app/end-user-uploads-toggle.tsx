"use client";

import { useState } from "react";
import { SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { patchAgentConfig } from "@/lib/agent-config";

// MAY THIS AGENT'S CUSTOMERS ATTACH AN IMAGE? (18 Sep 2026)
//
// The third of the builder's customer-facing grants, after
// `end_user_schedules` and `end_user_mcp`, and off by default like both.
//
// WHY IT IS A GRANT AND NOT SIMPLY A FEATURE. The other two are about spend,
// and spend is half of this one: an image is worth a few hundred to a couple
// of thousand tokens on the builder's key, on every turn it stays in context
// and not just the one it arrived on. But the load-bearing half is
// capability. The model this agent thinks with is the builder's own choice,
// only they know whether it can see an image, and a text-only model handed
// one does not decline politely - it returns a provider error, and the
// customer reads that as the agent being broken. So the person who picked the
// model is the person who says whether the paperclip exists.
//
// ON SETTINGS, NOT CONNECTIONS, for that reason. The MCP grant sits on
// Connections because it is about who may reach this agent; this one sits two
// inches under the model picker because it is a claim about what that model
// can do.
//
// WRITES IMMEDIATELY, no save bar - same as `EndUserMcpToggle`, and outside
// the settings form on purpose, so a capability grant can never ride along on
// a save somebody made for a different reason. The optimistic flip is
// reverted if the PATCH fails: a permission that shows itself as on while the
// server has it off is the one lie this control must not tell.
export function EndUserUploadsToggle({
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
    const result = await patchAgentConfig(agentName, { endUserUploads: next });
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
        label="Customer uploads"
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
            Let customers attach files to their messages
          </span>
          {/* What it costs and what it requires, in the builder's own terms.
              A permission whose consequence is invisible is one that gets
              switched on to see what happens.

              THREE PARAGRAPHS, AND THE MIDDLE ONE IS WHY DOCUMENTS ARE NOT
              SUBJECT TO THE VISION CAVEAT (21 Sep 2026). One grant covers
              both kinds now, and they behave differently enough that saying
              so is the difference between a builder switching this on and
              not: the image warning is real and the document one does not
              exist. */}
          <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
            A paperclip appears in their chat with this agent. It takes images, and documents —
            PDF, Word, spreadsheets, CSV and plain text. Either way it is tokens on your model
            key, and not only on the message they arrive with: they stay in the conversation and
            are re-sent on every later turn.
          </span>
          <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
            A document is converted to text on our side before your agent reads it, so it works
            whatever model you chose, and a very long one is shortened with a note saying so.
            Images are different — only switch this on if the model above can actually see one.
            A text-only model handed an image fails the whole message with a provider error,
            which your customer reads as the agent being broken.
          </span>
          <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
            Off means no paperclip, straight away — an upload is refused, and an image that
            somehow arrives anyway is dropped before it reaches the model, with the question
            still answered.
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
