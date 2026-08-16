"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { TeamNav } from "../team-nav";

type ChatMessage = { id: string; role: string; parts: { type: string; text?: string }[] };

export default function ChatPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<"connecting" | "open" | "closed" | "error">(
    "connecting",
  );
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!session) return;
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
  }, [session]);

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

  if (isPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }

  return (
    <main>
      <TeamNav />
      <h1>Chat</h1>
      <p>Status: {status}</p>
      {status === "open" && messages.length === 0 && (
        <p>
          No messages yet — if you haven&apos;t connected an LLM key,{" "}
          <a href="/onboarding">add one</a> first.
        </p>
      )}
      <div>
        {messages.map((m) => (
          <p key={m.id}>
            <strong>{m.role}:</strong>{" "}
            {m.parts
              .filter((p) => p.type === "text")
              .map((p) => p.text)
              .join("")}
          </p>
        ))}
      </div>
      <form onSubmit={send}>
        <input value={input} onChange={(e) => setInput(e.target.value)} autoComplete="off" />
        <button type="submit" disabled={status !== "open"}>
          Send
        </button>
      </form>
    </main>
  );
}
