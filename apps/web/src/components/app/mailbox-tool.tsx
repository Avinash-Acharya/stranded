"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

// The IMAP mailbox reader, sitting under the email trigger it belongs with.
//
// **Why it moved here (9 Sep 2026).** It used to be the entire contents of
// /connections' "Available tools" section *and* the only entry in the agent
// edit form's "Tools" checkbox list - two generic catalog UIs, on two
// screens, that have only ever held this one thing. Worse, the split put the
// two halves of email in different places: the trigger above is mail
// arriving *at* the agent, this is the agent reading a mailbox you already
// have, and the pair only makes sense together.
//
// They are the same shape underneath, which is the observation that prompted
// the move: **both are read-only**. The trigger receives and cannot reply
// (Cloudflare's outbound Email Sending is still beta); this lists and reads
// and cannot send, delete or move anything. One arrives on its own, the
// other is polled during a run. That is the whole difference, and it is what
// this card leads with.
//
// Two scopes are in play and they are genuinely different, which is why the
// copy says so instead of showing two switches and hoping:
//
//   - the **credential** is team-wide (bucket A, in the team vault), so
//     connecting a mailbox once serves every agent;
//   - the **tool** is per agent (`agent_profile.tools`), so a connected
//     mailbox is not thereby readable by every agent.
//
// **It writes its own PATCH rather than joining the edit form**, matching
// the trigger cards it now sits beside - all of which act immediately and
// live outside that <form> for exactly this reason. That also makes this the
// single writer of `agent_profile.tools`: the edit form no longer sends the
// field at all, so a Save cannot clobber a toggle made here with the value
// it happened to load with. A partial `profile` patch leaves instructions
// alone (buildProfileRow keeps `current` for anything undefined), so sending
// tools by itself is safe.

type BucketAEntry = {
  id: string;
  label: string;
  fields: string[];
  connected: boolean;
  details: Record<string, string> | null;
  warning: string | null;
};

const TOOL_ID = "imap";

export function MailboxTool({
  agentName,
  canManage,
}: {
  agentName: string;
  canManage: boolean;
}) {
  const [provider, setProvider] = useState<BucketAEntry | null>(null);
  const [tools, setTools] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      fetch("/api/team/connections", { cache: "no-store" }).then(
        (res) => res.json() as Promise<{ bucketA?: BucketAEntry[]; error?: string }>,
      ),
      fetch(`/api/team/agent/${encodeURIComponent(agentName)}/config`, { cache: "no-store" }).then(
        (res) => res.json() as Promise<{ tools?: string[]; error?: string }>,
      ),
    ])
      .then(([connections, config]) => {
        if (connections.error || config.error) {
          setError(connections.error ?? config.error ?? null);
          return;
        }
        setProvider(connections.bucketA?.find((p) => p.id === TOOL_ID) ?? null);
        setTools(config.tools ?? []);
        setError(null);
      })
      .catch(() => setError("Couldn't load the mailbox connection — try again."))
      .finally(() => setLoading(false));
  }, [agentName]);

  useEffect(load, [load]);

  const enabled = tools?.includes(TOOL_ID) ?? false;

  async function toggle() {
    if (tools === null) return;
    const next = enabled ? tools.filter((t) => t !== TOOL_ID) : [...tools, TOOL_ID];
    setToggling(true);
    setError(null);
    // Optimistic, then reconciled by the reload below - a checkbox that
    // waits a round trip to move reads as broken.
    setTools(next);
    try {
      const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/config`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profile: { tools: next } }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok || data.error) {
        setTools(tools);
        setError(data.error ?? "Couldn't save — try again.");
      }
    } catch {
      setTools(tools);
      setError("Couldn't reach the server — try again.");
    } finally {
      setToggling(false);
    }
  }

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    if (!provider) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/team/credential", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider: provider.id, ...values }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok || data.error) {
        setError(data.error ?? "Couldn't connect — try again.");
        return;
      }
      setValues({});
      setShowForm(false);
      load();
    } catch {
      setError("Couldn't reach the server — try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-6 border-t border-border pt-6">
      <p className="mb-1 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
        Read an existing mailbox
      </p>
      <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
        The other half of email, and the mirror of the trigger above: rather than mail arriving
        at an address of its own, the agent signs in to a mailbox you already have and reads
        the most recent unread messages during a run.{" "}
        <span className="text-foreground">Read-only, like the trigger</span> — it cannot send,
        reply, delete or move anything.
      </p>

      {error && (
        <p
          role="alert"
          className="mb-3 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
        >
          {error}
        </p>
      )}

      {loading && <p className="font-mono text-xs text-muted-foreground">Loading…</p>}

      {!loading && !provider && !error && (
        <p className="font-mono text-xs text-muted-foreground">
          Mailbox reading is unavailable on this deployment.
        </p>
      )}

      {!loading && provider && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Badge tone={provider.connected ? "ok" : "neutral"}>
              {provider.connected ? "Mailbox connected" : "No mailbox connected"}
            </Badge>
            {provider.details && (
              <span className="font-mono text-[11px] text-muted-foreground">
                {Object.entries(provider.details)
                  .map(([key, value]) => `${key}: ${value}`)
                  .join(" · ")}
              </span>
            )}
          </div>

          <label className="flex items-start gap-2 text-[13px] leading-relaxed">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-black dark:accent-white"
              checked={enabled}
              onChange={toggle}
              disabled={!canManage || toggling || tools === null}
            />
            <span>
              <span className="font-bold">Let this agent read the mailbox</span>
              <span className="block text-muted-foreground">
                Takes effect immediately, like the switches above — no Save needed. The mailbox
                connection is shared by the whole team, but each agent is switched on
                separately, so connecting it once does not hand it to every agent.
              </span>
            </span>
          </label>

          {enabled && !provider.connected && (
            <p className="mt-3 rounded-md border border-warn-line bg-warn-soft px-3 py-2 text-[13px] leading-relaxed text-warn">
              This agent is set to read a mailbox, but none is connected yet — the tool will
              fail on the next run until one is.
            </p>
          )}

          {canManage && !provider.connected && !showForm && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => setShowForm(true)}
            >
              Connect a mailbox
            </Button>
          )}

          {canManage && provider.connected && (
            <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
              The mailbox credential is team-wide — change or disconnect it on{" "}
              <LinkButton href="/connections" variant="ghost" size="sm" className="px-1">
                Connections
              </LinkButton>
              .
            </p>
          )}

          {canManage && showForm && (
            <form onSubmit={connect} className="mt-4 space-y-3">
              {provider.warning && (
                <p className="rounded-lg border border-border bg-foreground/[0.03] px-3 py-2 text-[13px] leading-relaxed text-foreground/70">
                  {provider.warning}
                </p>
              )}
              {provider.fields.map((field) => (
                <Field key={field} label={field}>
                  <Input
                    type={/token|password|secret/i.test(field) ? "password" : "text"}
                    placeholder={field === "port" ? "993" : undefined}
                    value={values[field] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [field]: e.target.value }))}
                    required
                  />
                </Field>
              ))}
              <div className="flex items-center gap-3">
                <Button type="submit" size="sm" disabled={submitting}>
                  {submitting ? "Checking…" : "Connect"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowForm(false);
                    setError(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}
