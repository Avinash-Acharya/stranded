"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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

const STATUS_TONE = {
  connecting: "wait",
  open: "ok",
  closed: "neutral",
  error: "err",
} as const;

// This throwaway chat UI (KB §14b.2 block 5) always talks to the one
// hardcoded `agent_default` DO - apps/agent's server.ts routes every
// WebSocket upgrade there regardless of URL (see its default export's
// comment: "the DO instance id is `${team}:agent_default`, never derived
// from a raw request"). Per-agent chat routing doesn't exist yet, so the
// confirm-card's "editing the current agent" branch always targets this
// name; only the "brand-new agent" branch (a proposal carrying `name`)
// creates a differently-named agent.
const CURRENT_AGENT_NAME = "agent_default";

export default function ChatPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<"connecting" | "open" | "closed" | "error">(
    "connecting",
  );
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!org) return;
    let cancelled = false;
    let ws: WebSocket | null = null;

    (async () => {
      const res = await fetch("/api/agent-token");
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
        if (msg.type === "cf_agent_chat_messages") setMessages(msg.messages);
      });
    })();

    return () => {
      cancelled = true;
      ws?.close();
    };
  }, [org]);

  function send(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: "cf_agent_use_chat_request",
        id: crypto.randomUUID(),
        init: {
          method: "POST",
          body: JSON.stringify({
            messages: [{ id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] }],
          }),
        },
      }),
    );
    setInput("");
  }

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
        title="Chat"
        action={<Badge tone={STATUS_TONE[status]}>{status}</Badge>}
      />

      <Card className="mb-4 min-h-[50vh]">
        {status === "open" && messages.length === 0 && (
          <p className="p-6 font-mono text-sm text-gray-500">
            No messages yet — if you haven&apos;t connected an LLM key,{" "}
            <a href="/onboarding" className="underline">
              add one
            </a>{" "}
            first.
          </p>
        )}
        <div className="divide-y divide-black/10">
          {messages.map((m) => (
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
                    currentAgentName={CURRENT_AGENT_NAME}
                  />
                ) : null,
              )}
            </div>
          ))}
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
            messages.length === 0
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
