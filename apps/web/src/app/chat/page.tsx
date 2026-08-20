"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type ChatMessage = { id: string; role: string; parts: { type: string; text?: string }[] };

const STATUS_TONE = {
  connecting: "wait",
  open: "ok",
  closed: "neutral",
  error: "err",
} as const;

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
                  .filter((p) => p.type === "text")
                  .map((p) => p.text)
                  .join("")}
              </p>
            </div>
          ))}
        </div>
      </Card>

      <form onSubmit={send} className="flex gap-3">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          autoComplete="off"
          placeholder="Send a message…"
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
