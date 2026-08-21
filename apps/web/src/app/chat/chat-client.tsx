"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { ProposeConfigCard, type ProposedConfig } from "@/components/app/propose-config-card";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Task 7 of the onboarding redesign: a message part can now be plain text
// or a `propose_config` tool call/result (the AI SDK's UIMessage part shape
// - a static tool registered as `propose_config` streams as
// `type: "tool-propose_config"`, with `state` moving through
// input-streaming -> input-available -> output-available as the call
// completes). Only `output-available` is rendered as a confirm-card; the
// intermediate streaming states are silently skipped rather than flashing a
// half-built card.
type ChatMessagePart =
  | { type: "text"; text?: string }
  | {
      type: string;
      toolCallId?: string;
      state?: string;
      input?: unknown;
      output?: unknown;
    };
type ChatMessage = { id: string; role: string; parts: ChatMessagePart[] };
type AgentSummary = { name: string; displayName: string };

const STATUS_TONE = {
  connecting: "wait",
  open: "ok",
  closed: "neutral",
  error: "err",
} as const;

// Open decision #19, closed: which agent DO this tab talks to now travels
// as `?agent=<name>` (set by /agents/:name's "Open chat" link, or the
// per-row "Chat" button on /agents), read here and threaded through
// /api/agent-token so the minted capability token's signed `agentName`
// claim - not this raw param - is what apps/agent's server.ts actually
// trusts (it validates that claim against the team's registry before
// addressing a DO; see identity.ts and server.ts's WS fallback block).
// Absent entirely, this still means the primary agent, same as before -
// existing bookmarks/links to plain /chat keep working unchanged.
const DEFAULT_AGENT_NAME = "agent_default";

export default function ChatClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const agentName = searchParams.get("agent") ?? DEFAULT_AGENT_NAME;
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const [agentDisplayName, setAgentDisplayName] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<"connecting" | "open" | "closed" | "error">(
    "connecting",
  );
  // Optimistic send: the DO only reports back what the user actually typed
  // once it broadcasts the next `cf_agent_chat_messages` update, which can
  // take a while (cold DO, LLM round-trip). Without this, hitting Enter
  // clears the input with zero feedback until that update lands - reads as
  // "my message vanished" and invites resending the same thing.
  const [pending, setPending] = useState<ChatMessage | null>(null);
  const [awaitingReply, setAwaitingReply] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  // Display-only lookup (the friendly name for the header) - never gates
  // the WS connect below, which always proceeds on the raw `agentName` and
  // lets apps/agent's own registry check be the real word on whether it's
  // valid.
  useEffect(() => {
    if (!org) return;
    setAgentDisplayName(null);
    fetch("/api/team/agents")
      .then((res) => res.json() as Promise<{ agents?: AgentSummary[] }>)
      .then((data) => {
        const match = data.agents?.find((a) => a.name === agentName);
        if (match) setAgentDisplayName(match.displayName);
      })
      .catch(() => {});
  }, [org, agentName]);

  useEffect(() => {
    if (!org) return;
    let cancelled = false;
    let ws: WebSocket | null = null;
    setStatus("connecting");
    setMessages([]);
    setPending(null);
    setAwaitingReply(false);

    (async () => {
      const res = await fetch(`/api/agent-token?agent=${encodeURIComponent(agentName)}`);
      if (!res.ok) {
        if (!cancelled) setStatus("error");
        return;
      }
      const { token, agentUrl } = (await res.json()) as { token: string; agentUrl: string };
      if (cancelled) return;
      ws = new WebSocket(`${agentUrl.replace(/^http/, "ws")}/?token=${encodeURIComponent(token)}`);
      wsRef.current = ws;
      ws.addEventListener("open", () => setStatus("open"));
      ws.addEventListener("close", () => setStatus("closed"));
      ws.addEventListener("error", () => setStatus("error"));
      ws.addEventListener("message", (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === "cf_agent_chat_messages") {
          setMessages(msg.messages);
          setPending(null);
          setAwaitingReply(false);
        }
      });
    })();

    return () => {
      cancelled = true;
      ws?.close();
    };
  }, [org, agentName]);

  function send(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || wsRef.current?.readyState !== WebSocket.OPEN) return;
    const messageId = crypto.randomUUID();
    wsRef.current.send(
      JSON.stringify({
        type: "cf_agent_use_chat_request",
        id: crypto.randomUUID(),
        init: {
          method: "POST",
          body: JSON.stringify({
            messages: [{ id: messageId, role: "user", parts: [{ type: "text", text }] }],
          }),
        },
      }),
    );
    setPending({ id: messageId, role: "user", parts: [{ type: "text", text }] });
    setAwaitingReply(true);
    setInput("");
  }

  // The real transcript wins once the DO reports it; `pending` only fills
  // the gap until the first update after send() lands (see the WS message
  // handler above, which clears it).
  const displayMessages =
    pending && !messages.some((m) => m.id === pending.id) ? [...messages, pending] : messages;

  if (sessionPending || orgPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }
  if (!org) {
    router.push("/org");
    return null;
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Live"
        title={agentDisplayName ?? "Chat"}
        action={<Badge tone={STATUS_TONE[status]}>{status}</Badge>}
      />
      {agentName !== DEFAULT_AGENT_NAME && (
        <p className="mb-4 font-mono text-[11px] uppercase tracking-widest text-gray-500">
          {agentName} ·{" "}
          <Link href="/agents" className="underline-offset-4 hover:underline">
            switch agent
          </Link>
        </p>
      )}

      <Card className="mb-4 min-h-[50vh]">
        {status === "open" && displayMessages.length === 0 && (
          <p className="p-6 font-mono text-sm text-gray-500">
            No messages yet — if you haven&apos;t connected an LLM key,{" "}
            <a href="/onboarding" className="underline">
              add one
            </a>{" "}
            first.
          </p>
        )}
        {status === "error" && (
          <p className="p-6 font-mono text-sm text-red-700">
            Couldn&apos;t connect — this agent may no longer exist. Go back to{" "}
            <Link href="/agents" className="underline">
              Agents
            </Link>{" "}
            and try again.
          </p>
        )}
        <div className="divide-y divide-black/10">
          {displayMessages.map((m) => (
            <div
              key={m.id}
              className={cn("px-5 py-4", m.role === "assistant" && "bg-black/[0.02]")}
            >
              <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-gray-500">
                {m.role}
              </p>
              <p className="font-mono text-sm leading-relaxed">
                {m.parts
                  .filter((p): p is { type: "text"; text?: string } => p.type === "text")
                  .map((p) => p.text)
                  .join("")}
              </p>
              {m.parts.map((p, i) =>
                p.type === "tool-propose_config" && p.state === "output-available" ? (
                  <ProposeConfigCard
                    key={p.toolCallId ?? i}
                    input={(p.output ?? p.input) as ProposedConfig}
                    currentAgentName={agentName}
                  />
                ) : null,
              )}
            </div>
          ))}
          {awaitingReply && (
            <div className="px-5 py-4">
              <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-gray-500">
                assistant
              </p>
              <p className="font-mono text-sm text-gray-400">Thinking…</p>
            </div>
          )}
        </div>
      </Card>

      <form onSubmit={send} className="flex gap-3">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          autoComplete="off"
          // Task 9 brief item 1: "empty-state chat copy offers a couple of
          // example jobs as placeholder text only - never a second
          // selectable canned template." Shown only while the transcript is
          // empty; once a conversation exists the generic placeholder is
          // enough context.
          placeholder={
            displayMessages.length === 0
              ? `e.g. "Watch our Sentry project and summarize new issues every morning"`
              : "Send a message…"
          }
          className="flex-1"
        />
        <button
          type="submit"
          disabled={status !== "open"}
          className="border-2 border-black bg-black px-6 font-mono text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </AppShell>
  );
}
