"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// Task 7 of the onboarding redesign: renders a `propose_config` tool
// call's proposed row as a confirm-card in the chat transcript (chat/page.tsx).
// The tool itself (apps/agent's tools/propose-config.ts) never writes
// anything - clicking Confirm here is the only place that actually calls
// Task 6's PATCH route (and, for a brand-new agent, Task 3's POST route
// first). Mirrors the exact payload shape `/agents/:name`'s edit form
// already sends (apps/web/src/app/agents/[name]/page.tsx) - same
// profile/tasks split, same field names - so both surfaces write through
// the identical PATCH contract.

export type ProposedTask = {
  id?: string;
  name: string;
  schedule: string;
  timezone: string;
  prompt: string;
  tools?: string[] | null;
  enabled: boolean;
};

/** One vendor the model decided this agent needs. `vendorId` non-null means
 *  it is on the deployment's one-click list, so connecting it is a button;
 *  null means the connect step will ask for that vendor's MCP server URL
 *  instead. Advisory throughout - confirming this card records the list, it
 *  never connects anything (apps/agent's `recommended_connections`). */
export type ProposedConnection = {
  vendorId: string | null;
  label: string;
  reason: string;
};

export type ProposedConfig = {
  /** Only present when the model is proposing a brand-new, not-yet-created
   *  agent - see propose-config.ts's own schema comment. */
  name?: string;
  instructions: string;
  tools: string[];
  tasks: ProposedTask[];
  connections?: ProposedConnection[];
};

function truncate(text: string, max: number): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max).trimEnd()}…` : trimmed;
}

function summarize(input: ProposedConfig): string[] {
  const lines: string[] = [];
  lines.push(
    input.instructions.trim()
      ? `Instructions: ${truncate(input.instructions, 160)}`
      : "No operating instructions.",
  );
  lines.push(`Tools: ${input.tools.length ? input.tools.join(", ") : "none"}`);
  const connections = input.connections ?? [];
  if (connections.length > 0) {
    lines.push(`Connections: ${connections.map((c) => c.label).join(", ")}`);
  }
  lines.push(
    input.tasks.length === 0
      ? "No scheduled tasks."
      : `${input.tasks.length} scheduled ${input.tasks.length === 1 ? "task" : "tasks"}.`,
  );
  return lines;
}

type SaveState = "idle" | "saving" | "saved" | "error";

export function ProposeConfigCard({
  input,
  currentAgentName,
  toolCallId,
  appliedTo,
  onSaved,
  onError,
  deferTaskStart = false,
}: {
  input: ProposedConfig;
  /** The agent DO this chat is currently talking to - used as the PATCH
   *  target when `input.name` is absent (an edit to the existing agent). */
  currentAgentName: string;
  /** This proposal's tool call id, the stable key the applied-record is
   *  stored under. Sent along with the PATCH so the write and the record
   *  land together; omitted only by callers that have no id to give. */
  toolCallId?: string;
  /** The agent name a previous session already applied this proposal to,
   *  from GET /api/team/agent/:name/applied-proposals. Present = this card
   *  opens in its "Saved" state rather than offering Confirm again after a
   *  reload - see apps/agent's recordAppliedProposal for why this can't be
   *  component state. */
  appliedTo?: string | null;
  /** Onboarding's chat step: fires once the config is actually written, so
   *  the wizard can advance to its next step instead of leaving the human
   *  to notice the "Saved" badge and find their own way forward - the
   *  general chat page never passes this and behaves exactly as before. */
  onSaved?: (agentName: string, tasks: ProposedTask[]) => void;
  /** Onboarding only: write every proposed task DISABLED, and hand the
   *  proposed `enabled` flags back through `onSaved` so the wizard can turn
   *  them on at the end.
   *
   *  Confirming this card writes the config, and writing a task with
   *  `enabled: true` arms its alarm there and then (apps/agent's
   *  applyConfigPatch -> internal_reconcileScheduledTasks). Inside
   *  onboarding that is three steps too early: the chat step is followed by
   *  naming the agent and connecting the tools the very same proposal said
   *  it needs, so the first scheduled run could fire against an agent with
   *  no credentials for the job it was just given. Disabled rows are still
   *  written, still visible on the agent's page, and still recoverable by
   *  hand - only the alarm waits. */
  deferTaskStart?: boolean;
  /** Self-fix loop: when the PATCH (or the create POST, for a brand-new
   *  agent) rejects the proposal - a bad tool id, an invalid schedule string
   *  - this sends the rejection straight back into the chat as a normal
   *  message, the same text a human would otherwise have had to copy off
   *  this card and paste back themselves. The model sees it on its next
   *  turn and can call propose_config again with a corrected proposal.
   *  Both call sites pass their own `sendText` (chat-client.tsx /
   *  onboarding/page.tsx) - optional so a caller that can't send (there is
   *  none today) still degrades to the plain on-card error message below. */
  onError?: (message: string) => void;
}) {
  const [state, setState] = useState<SaveState>(appliedTo ? "saved" : "idle");
  const [error, setError] = useState<string | null>(null);
  const [savedName, setSavedName] = useState<string | null>(appliedTo ?? null);

  // The applied-proposals fetch resolves after these cards first render, so
  // the initial state above only covers a card mounted with the answer
  // already in hand. Guarded so it can never walk back a card the human is
  // actively using: only an untouched `idle` card flips to saved, never one
  // mid-save or showing a retryable error.
  useEffect(() => {
    if (!appliedTo) return;
    setState((prev) => (prev === "idle" ? "saved" : prev));
    setSavedName((prev) => prev ?? appliedTo);
  }, [appliedTo]);
  // Live-caught 2026-08-28: onConfirm() re-ran its whole body - including
  // the create-a-new-agent POST below - on every click, "Confirm" or
  // "Retry" alike. A PATCH failure's Retry button therefore created ANOTHER
  // new agent each time instead of re-saving to the one already created by
  // the first click - four duplicate agents from one stuck proposal,
  // concretely. Once a click actually creates one, its real (possibly
  // uniqueness-suffixed) name is remembered here so any later click on
  // *this same card* reuses it instead of creating again.
  const [createdAgentName, setCreatedAgentName] = useState<string | null>(null);

  // Task 9 brief item 4: "a proposed task needing an unconnected tool shows
  // this inline" - checked against the same GET /api/team/connections the
  // Connections screen itself reads, restricted to bucket-A tool ids (the
  // only kind that can appear in a `tools` array at all - bucket-B vendor
  // MCP tools are agent-wide once connected, never listed by id here).
  const [unconnected, setUnconnected] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    if (input.tools.length === 0) return;
    let cancelled = false;
    fetch("/api/team/connections")
      .then((res) => res.json() as Promise<{ bucketA?: { id: string; label: string; connected: boolean }[] }>)
      .then((data) => {
        if (cancelled) return;
        const missing = (data.bucketA ?? []).filter(
          (p) => input.tools.includes(p.id) && !p.connected,
        );
        setUnconnected(missing);
      })
      .catch(() => {
        /* best-effort - a failed check just skips the inline notice */
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input.tools.join(",")]);

  async function onConfirm() {
    setState("saving");
    setError(null);
    try {
      let targetName = createdAgentName ?? currentAgentName;

      // Brief item 3: a brand-new, not-yet-named agent is created first
      // (Task 3's POST route), then its returned slug is what gets PATCHed
      // below - never the proposed display name itself, which POST may have
      // suffixed for uniqueness. Skipped entirely once createdAgentName is
      // set - a later click on this same card (Retry after a PATCH failure)
      // re-saves to the agent this card already created, not a new one.
      if (input.name && !createdAgentName) {
        const createRes = await fetch("/api/team/agent", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ displayName: input.name }),
        });
        const createData = (await createRes.json()) as { name?: string; error?: string };
        if (!createRes.ok || createData.error || !createData.name) {
          const message = createData.error ?? "Could not create the agent — try again.";
          setState("error");
          setError(message);
          onError?.(
            `Creating the agent failed: ${message} — please fix the proposal and call ` +
              `propose_config again.`,
          );
          return;
        }
        targetName = createData.name;
        setCreatedAgentName(createData.name);
      }

      const patchRes = await fetch(`/api/team/agent/${encodeURIComponent(targetName)}/config`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          profile: {
            instructions: input.instructions,
            tools: input.tools,
            // Recorded, not acted on. The connect step that follows reads
            // this back so it can offer exactly these vendors instead of a
            // cold catalog; nothing here connects anything or widens what
            // the agent may call (apps/agent's own comment on the column).
            // Always sent when the model proposed a `connections` array,
            // including an empty one - "this job needs no vendor" is a real
            // answer and must be able to clear a previous proposal's list.
            ...(input.connections !== undefined
              ? { recommendedConnections: input.connections }
              : {}),
          },
          // See `deferTaskStart`. The rows are written either way; what
          // changes is whether their alarms are armed by this request.
          tasks: deferTaskStart
            ? input.tasks.map((t) => ({ ...t, enabled: false }))
            : input.tasks,
          // Recorded server-side by the same request that does the write, so
          // this card comes back as "Saved" on the next page load instead of
          // offering Confirm again. `currentAgentName` is the chat this card
          // lives in - the DO that owns the transcript - which is not
          // `targetName` when the proposal created a brand-new agent.
          ...(toolCallId
            ? { proposalToolCallId: toolCallId, proposalChatAgent: currentAgentName }
            : {}),
        }),
      });
      const patchData = (await patchRes.json()) as { error?: string };
      // Task 6's validator (schedule-validation.ts, agent-config.ts's own
      // unknown-tool-id check) can reject this at PATCH time even though the
      // tool call itself succeeded - surfaced plainly here, not silently
      // swallowed and not a crash. Also fed straight back into the chat
      // (onError) so the model gets a shot at fixing it itself on its next
      // turn, rather than requiring the human to copy the error back in.
      if (!patchRes.ok || patchData.error) {
        const message = patchData.error ?? "Could not save this configuration — try again.";
        setState("error");
        setError(message);
        onError?.(
          `Saving that configuration failed: ${message} — please fix the proposal and call ` +
            `propose_config again.`,
        );
        return;
      }

      setSavedName(targetName);
      setState("saved");
      // The proposed tasks, not what was written - under `deferTaskStart`
      // those differ, and the caller needs the proposal to restore.
      onSaved?.(targetName, input.tasks);
    } catch {
      setState("error");
      setError("Something went wrong — try again.");
    }
  }

  return (
    <Card className="my-2 border-2 p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
          Proposed configuration
        </span>
        {state === "saved" && <Badge tone="ok">Saved</Badge>}
        {state === "error" && <Badge tone="err">Failed</Badge>}
      </div>

      {input.name && (
        <p className="mb-2 font-mono text-xs">
          <span className="font-bold uppercase tracking-widest">New agent:</span> {input.name}
        </p>
      )}

      <ul className="mb-3 space-y-1 font-mono text-xs leading-relaxed text-foreground/80">
        {summarize(input).map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>

      {unconnected.length > 0 && (
        <p className="mb-3 border border-amber-600 dark:border-amber-400 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 font-mono text-[11px] leading-relaxed text-amber-800 dark:text-amber-300">
          Needs {unconnected.map((p) => p.label).join(", ")} connected before this will work —{" "}
          <Link href="/connections" className="underline">
            connect it
          </Link>
          .
        </p>
      )}

      {(input.connections ?? []).length > 0 && (
        <ul className="mb-3 space-y-1 border-l-2 border-foreground/10 pl-3 font-mono text-[11px] text-foreground/70">
          {(input.connections ?? []).map((c) => (
            <li key={c.label}>
              {c.label}
              {c.vendorId ? " — one click" : " — you'll paste its MCP server URL"}
              {c.reason ? ` — ${c.reason}` : ""}
            </li>
          ))}
        </ul>
      )}

      {input.tasks.length > 0 && (
        <ul className="mb-3 space-y-1 border-l-2 border-foreground/10 pl-3 font-mono text-[11px] text-foreground/70">
          {input.tasks.map((t, i) => (
            <li key={t.id ?? i}>
              {t.name} — {t.schedule} ({t.timezone}){t.enabled ? "" : " — disabled"}
            </li>
          ))}
        </ul>
      )}

      <details className="mb-3">
        <summary className="cursor-pointer font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
          Raw proposal
        </summary>
        <pre className="mt-2 max-h-64 overflow-auto border border-foreground/10 bg-foreground/[0.03] p-2 font-mono text-[11px] leading-relaxed">
          {JSON.stringify(input, null, 2)}
        </pre>
      </details>

      {state === "error" && error && (
        <p role="alert" className="mb-3 font-mono text-xs text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {state === "saved" && (
        <p className="mb-3 font-mono text-xs text-green-700 dark:text-green-400">
          Saved{savedName ? ` to ${savedName}` : ""}. Reload{" "}
          <a href={`/agents/${encodeURIComponent(savedName ?? currentAgentName)}`} className="underline">
            the agent page
          </a>{" "}
          to see it.
        </p>
      )}

      {state !== "saved" && (
        <Button type="button" size="sm" disabled={state === "saving"} onClick={onConfirm}>
          {state === "saving" ? "Saving…" : state === "error" ? "Retry" : "Confirm"}
        </Button>
      )}
    </Card>
  );
}
