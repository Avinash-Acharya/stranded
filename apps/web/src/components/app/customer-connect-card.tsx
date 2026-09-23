"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SuccessTick } from "@/components/ui/success-tick";
import { fetchMyConnections, myConnectionsKey, type MyConnection } from "@/lib/my-agents-client";
import { openBlankPopup, runOAuthPopup } from "@/lib/connect-popup";
import { cn } from "@/lib/utils";

// THE CUSTOMER CONNECTS IN THE CHAT (23 Sep 2026, owner's spec). A customer
// should never have to find a settings page to make an agent work: the chat
// shows the accounts it still needs, each one a Connect button, and counts
// them off as they go. Only the customer's OWN accounts ("yours") appear -
// never a vendor the operator supplies, and never a pasted key (those are
// the operator's, see end-user-connections.ts). Consent opens in a popup so
// the conversation stays where it is.

export function CustomerConnectCard({
  team,
  agent,
  agentTitle,
  reason,
  onConnected,
}: {
  team: string;
  agent: string;
  agentTitle: string;
  reason?: string | null;
  onConnected?: () => void;
}) {
  const queryClient = useQueryClient();
  const key = myConnectionsKey(team, agent);
  const { data } = useQuery({ queryKey: key, queryFn: () => fetchMyConnections(team, agent) });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  const yours = (data?.connections ?? []).filter((c) => c.kind === "yours");
  if (yours.length === 0) return null;
  const isOn = (c: MyConnection) => c.connected && !c.broken;
  const done = yours.filter(isOn).length;
  const allDone = done === yours.length;

  async function connect(c: MyConnection) {
    setBusy(c.id);
    setError(null);
    const popup = openBlankPopup();
    try {
      const res = await fetch("/api/me/connections", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ team, agent, id: c.id, action: "connect" }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; authUrl?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "That did not connect.");
      let ok = true;
      if (body.authUrl) {
        ok = await runOAuthPopup(popup, body.authUrl, async () => {
          const next = await fetchMyConnections(team, agent);
          queryClient.setQueryData(key, next);
          return Boolean(next.connections.find((x) => x.id === c.id)?.connected);
        });
      } else {
        popup?.close();
      }
      await queryClient.invalidateQueries({ queryKey: key });
      if (!ok) throw new Error("The sign-in window closed before it finished. Try again.");
      setFresh((s) => new Set(s).add(c.id));
      onConnected?.();
    } catch (err) {
      popup?.close();
      setError(err instanceof Error ? err.message : "That did not connect.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={cn("w-full max-w-xl rounded-lg bg-card p-4 text-left shadow-raise sm:p-5", allDone && "bg-ok-soft/40")}>
      <div className="flex items-center gap-2.5">
        {allDone ? (
          <SuccessTick size={26} />
        ) : (
          <span className="flex h-[26px] w-[26px] items-center justify-center rounded-md bg-accent/15 text-accent">
            <Plug className="h-4 w-4" />
          </span>
        )}
        <p className="flex-1 text-[15px] font-semibold text-foreground">
          {allDone ? "All connected" : "Connect your accounts"}
        </p>
        <span className="font-mono text-[13px] tabular-nums text-muted-foreground">
          {done}/{yours.length}
        </span>
      </div>
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-700 ease-out"
          style={{ width: `${(done / yours.length) * 100}%` }}
        />
      </div>
      <p className="mt-3 text-[14px] leading-relaxed text-muted-foreground">
        {allDone
          ? `${agentTitle} can work with your accounts now. You can disconnect any of them from the gear menu.`
          : (reason ??
            `${agentTitle} works on your own data. Each one opens that service's sign-in, you approve, and you are back here.`)}
      </p>
      <ul className="mt-3 space-y-1.5">
        {yours.map((c) => (
          <li key={c.id} className="flex items-center gap-3 rounded-md bg-muted/50 px-3 py-2">
            <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-foreground">{c.label}</span>
            {isOn(c) ? (
              fresh.has(c.id) ? (
                <SuccessTick size={22} />
              ) : (
                <span className="flex items-center gap-1 text-[13px] text-ok">
                  <Check className="h-3.5 w-3.5" /> Connected
                </span>
              )
            ) : (
              <Button size="sm" disabled={busy !== null} onClick={() => connect(c)}>
                {busy === c.id ? "Waiting…" : c.broken ? "Reconnect" : "Connect"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
          {error}
        </p>
      )}
    </div>
  );
}
