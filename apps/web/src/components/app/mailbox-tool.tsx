"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

// The IMAP mailbox reader: an account this agent signs into, on the
// Connections tab with every other one.
//
// **It moved off Triggers on 22 Sep 2026.** It had been filed under the
// inbound email trigger since 9 Sep on the argument below - the two halves of
// email, one arriving and one polled, both read-only, and only sensible
// together. That pairing is real and it was still the wrong tab: a trigger is
// something that STARTS a run, and a mailbox the agent reads DURING one
// starts nothing. What a builder loses is an adjacency; what they gain is
// that "everything this agent can reach" is finally one page with no
// exceptions filed under how it wakes up.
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
  const [disconnecting, setDisconnecting] = useState(false);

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

  /** Removes the org's stored mailbox credential. Confirmed, because it is
   *  shared: one click here silences this tool on every agent that uses it,
   *  and the details cannot be recovered - only pasted again. */
  async function disconnect() {
    if (
      !confirm(
        "Disconnect this mailbox? Every agent in this org that reads it stops being able to, " +
          "and the details can't be recovered — you would have to paste them again.",
      )
    )
      return;
    setDisconnecting(true);
    setError(null);
    const res = await fetch(`/api/team/credential/${encodeURIComponent(TOOL_ID)}`, {
      method: "DELETE",
    });
    setDisconnecting(false);
    if (!res.ok) {
      setError("Couldn't disconnect the mailbox — try again.");
      return;
    }
    load();
  }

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
    <div>
      <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
        The agent signs in to a mailbox you already have and reads the most recent unread
        messages during a run — the other half of email from the trigger on the Triggers tab,
        which is mail arriving at an address of its own.{" "}
        <span className="text-foreground">Read-only</span>: it cannot send, reply, delete or
        move anything.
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

          {/* DISCONNECT LIVES HERE NOW (15 Sep 2026). This used to point at
              the team-wide Connections page, whose "Connected" section was the
              only place a pasted credential could be removed - and that
              section is gone, because per-agent wiring moved to the agent's
              own Connections tab and what is left org-wide is model keys.
              Left as it was, this was a link to a section that no longer
              exists and a capability with no remaining route to it.
              Mail is the ONE pasted-credential provider this product has
              (TOOL_CATALOG_ENTRIES is a list of one), so the honest fix is to
              put the control where the credential is actually used rather than
              keep a page alive to host it. The copy still says the credential
              is org-wide, because it is - one mailbox, shared by every agent
              that has this tool switched on - and disconnecting it here
              disconnects it everywhere. That is exactly the ambiguity the
              per-agent split exists to remove, so it gets said out loud
              instead of being implied by which page the button is on. */}
          {canManage && provider.connected && (
            <div className="mt-4">
              <p className="mb-2 text-[13px] leading-relaxed text-muted-foreground">
                One mailbox, shared by every agent in this org that has this switched on — so
                disconnecting it here disconnects it for all of them. Reconnect by pasting new
                details.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowForm(true)}
                >
                  Change details
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disconnecting}
                  onClick={disconnect}
                >
                  {disconnecting ? "Disconnecting…" : "Disconnect"}
                </Button>
              </div>
            </div>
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
