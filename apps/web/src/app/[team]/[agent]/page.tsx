"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { readUIMessageStream, type UIMessageChunk } from "ai";
import { authClient } from "@/lib/auth-client";
import { ChatMarkdown } from "@/components/app/chat-markdown";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { GoogleIcon } from "@/components/ui/google-icon";

// End-user auth + path routing (pivot doc §8, build-order items 2/3,
// 14 Sep 2026): the public surface a builder's agent actually lives at -
// stranded.page/<team-slug>/<agent-name>. Deliberately NOT wrapped in
// AppShell (no team switcher, no sidebar, no builder chrome at all - "no
// builder branding" per the closed decision, and this route is reachable by
// someone with no team relationship whatsoever) and deliberately its own,
// much leaner state machine rather than a reuse of /chat's ChatClient -
// that component is tightly coupled to AppShell, the multi-agent picker and
// ProposeConfigCard (a builder-only config-mutation surface that must never
// be reachable from an end-user transcript). What IS reused: the
// readUIMessageStream chunk-reducer idiom and ChatMarkdown rendering -
// the two pieces that aren't builder-specific.
//
// Client component reading params via useParams(), not an async server
// component - matching this app's own established convention
// (/agents/[name]/page.tsx does the same; this app fetches everything from
// its own API routes rather than doing server-side data fetching in the
// page component itself).
//
// Team-slug -> teamId resolution happens server-side, inside
// /api/end-user-token (team-lookup.ts's resolveTeamIdBySlug) - not
// duplicated here. A miss there degrades to this page's own error state
// rather than a page-level 404, the same "agent-side agentNamesForFanout is
// the one enforcement point, not re-validated here" trade api/agent-token's
// own comment already makes for the builder path.

type ChatMessagePart = { type: string; text?: string };
type ChatMessage = { id: string; role: string; parts: ChatMessagePart[] };

type ConnStatus = "connecting" | "reconnecting" | "open" | "closed" | "error";

const RECONNECT_DELAYS_MS = [500, 1_000, 2_000, 5_000, 10_000, 15_000];
const MAX_RECONNECT_ATTEMPTS = RECONNECT_DELAYS_MS.length;

export default function PublicAgentChatPage() {
  const params = useParams<{ team: string; agent: string }>();
  const teamSlug = params.team;
  const agentName = params.agent;

  const { data: session, isPending: sessionPending } = authClient.useSession();

  const [status, setStatus] = useState<ConnStatus>("connecting");
  const [mintError, setMintError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<ChatMessage | null>(null);
  const [streamingMessage, setStreamingMessage] = useState<ChatMessage | null>(null);
  const [input, setInput] = useState("");
  const [awaitingReply, setAwaitingReply] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const connectingRef = useRef<Promise<WebSocket> | null>(null);
  const intentionalCloseRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeStreamRef = useRef<{
    requestId: string;
    controller: ReadableStreamDefaultController<UIMessageChunk>;
  } | null>(null);

  function wireSocket(ws: WebSocket) {
    ws.addEventListener("open", () => {
      setStatus("open");
      reconnectAttemptsRef.current = 0;
    });
    ws.addEventListener("close", () => {
      if (intentionalCloseRef.current) return;
      if (wsRef.current !== ws) return;
      scheduleReconnect();
    });
    ws.addEventListener("error", () => {
      if (!intentionalCloseRef.current && wsRef.current === ws) setStatus("error");
    });
    ws.addEventListener("message", (event) => {
      let msg: {
        type?: string;
        messages?: ChatMessage[];
        id?: string;
        body?: string;
        done?: boolean;
        error?: string | boolean;
      };
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.type === "cf_agent_chat_messages") {
        setMessages(msg.messages ?? []);
        setPending(null);
        setAwaitingReply(false);
        setStreamingMessage(null);
        activeStreamRef.current = null;
        return;
      }
      if (msg.type === "cf_agent_use_chat_response") {
        const active = activeStreamRef.current;
        if (!active || msg.id !== active.requestId) return;
        if (msg.error) {
          try {
            active.controller.error(new Error(typeof msg.body === "string" ? msg.body : "Stream error"));
          } catch {}
          activeStreamRef.current = null;
          return;
        }
        if (typeof msg.body === "string" && msg.body.trim()) {
          try {
            active.controller.enqueue(JSON.parse(msg.body) as UIMessageChunk);
          } catch {}
        }
        if (msg.done) {
          try {
            active.controller.close();
          } catch {}
          activeStreamRef.current = null;
        }
      }
    });
  }

  function scheduleReconnect() {
    if (reconnectTimerRef.current !== null) return;
    if (reconnectAttemptsRef.current >= MAX_RECONNECT_ATTEMPTS) {
      setStatus("closed");
      setAwaitingReply(false);
      return;
    }
    const delay = RECONNECT_DELAYS_MS[reconnectAttemptsRef.current];
    reconnectAttemptsRef.current += 1;
    setStatus("reconnecting");
    reconnectTimerRef.current = setTimeout(() => {
      reconnectTimerRef.current = null;
      connect().catch(() => {});
    }, delay);
  }

  function connect(): Promise<WebSocket> {
    if (wsRef.current?.readyState === WebSocket.OPEN) return Promise.resolve(wsRef.current);
    if (connectingRef.current) return connectingRef.current;
    setStatus("connecting");
    const attempt = (async () => {
      const res = await fetch(
        `/api/end-user-token?team=${encodeURIComponent(teamSlug)}&agent=${encodeURIComponent(agentName)}`,
      );
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => ({}));
        const error =
          body && typeof body === "object" && "error" in body && typeof body.error === "string"
            ? body.error
            : "Could not connect to this agent.";
        setMintError(error);
        setStatus("error");
        // A deleted (or never-existent) agent is a permanent answer, not a
        // blip - the mint route now probes for it server-side precisely so
        // this page can stop rather than spend its whole backoff schedule
        // re-asking a question that already has a final answer. Without
        // this, the page showed ~33 seconds of "connecting… reconnecting…"
        // and then a bare "closed" with no reason, which is what the
        // deleted-agent report actually looked like from the outside.
        reconnectAttemptsRef.current = MAX_RECONNECT_ATTEMPTS;
        throw new Error("mint failed");
      }
      const { token, agentUrl } = (await res.json()) as { token: string; agentUrl: string };
      const ws = new WebSocket(`${agentUrl.replace(/^http/, "ws")}/?token=${encodeURIComponent(token)}`);
      wireSocket(ws);
      wsRef.current = ws;
      connectingRef.current = null;
      return new Promise<WebSocket>((resolve, reject) => {
        ws.addEventListener("open", () => resolve(ws), { once: true });
        ws.addEventListener("error", () => reject(new Error("connect failed")), { once: true });
      });
    })();
    connectingRef.current = attempt;
    // Cleared on failure too, not just on the success path inside `attempt`.
    // Without this a failed connect leaves the rejected promise parked here
    // forever, and every later connect() - including a deliberate retry -
    // returns that same rejection without ever trying again.
    attempt.catch(() => {
      connectingRef.current = null;
    });
    return attempt;
  }

  useEffect(() => {
    if (sessionPending || !session) return;
    intentionalCloseRef.current = false;
    connect().catch(() => {});
    return () => {
      intentionalCloseRef.current = true;
      reconnectAttemptsRef.current = MAX_RECONNECT_ATTEMPTS;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionPending, !!session, teamSlug, agentName]);

  async function send() {
    const text = input.trim();
    if (!text || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    setInput("");
    const messageId = crypto.randomUUID();
    const requestId = crypto.randomUUID();
    const stream = new ReadableStream<UIMessageChunk>({
      start(controller) {
        activeStreamRef.current = { requestId, controller };
      },
    });
    (async () => {
      try {
        for await (const message of readUIMessageStream({
          message: { id: `streaming-${requestId}`, role: "assistant", parts: [] },
          stream,
        })) {
          setStreamingMessage(message as unknown as ChatMessage);
        }
      } catch {
        // The end-of-turn cf_agent_chat_messages broadcast (handled above)
        // is the source of truth for the final transcript either way.
      }
    })();
    wsRef.current.send(
      JSON.stringify({
        type: "cf_agent_use_chat_request",
        id: requestId,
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
  }

  if (sessionPending) return null;

  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <Card className="w-full max-w-sm p-6 text-center">
          <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
            Sign in to chat
          </p>
          <p className="mb-6 text-sm text-muted-foreground">
            This agent is hosted on Stranded. Sign in with Google to start a conversation.
          </p>
          <Button
            onClick={() =>
              authClient.signIn.social({
                provider: "google",
                callbackURL: typeof window !== "undefined" ? window.location.href : "/",
              })
            }
            className="w-full justify-center gap-2"
          >
            <GoogleIcon className="h-4 w-4" />
            Continue with Google
          </Button>
        </Card>
      </div>
    );
  }

  const allMessages = [...messages, ...(pending ? [pending] : []), ...(streamingMessage ? [streamingMessage] : [])];

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border px-4 py-3">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
          {agentName} · {status}
        </p>
      </header>
      <main className="flex-1 space-y-4 overflow-y-auto p-4">
        {mintError && (
          <p className="text-sm text-err" role="alert">
            {mintError}
          </p>
        )}
        {allMessages.map((m) => (
          <div key={m.id} className={m.role === "user" ? "text-right" : "text-left"}>
            <div
              className={
                m.role === "user"
                  ? "inline-block max-w-[80%] rounded-lg bg-foreground px-3 py-2 text-sm text-background"
                  : "inline-block max-w-[80%] rounded-lg border border-border bg-card px-3 py-2 text-sm"
              }
            >
              {m.parts
                .filter((p) => p.type === "text")
                .map((p, i) => <ChatMarkdown key={i} text={p.text ?? ""} />)}
            </div>
          </div>
        ))}
        {awaitingReply && !streamingMessage && (
          <p className="text-sm text-muted-foreground">Thinking…</p>
        )}
      </main>
      <footer className="border-t border-border p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Message this agent…"
            className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm"
            disabled={status !== "open"}
          />
          <Button type="submit" disabled={status !== "open" || !input.trim()}>
            Send
          </Button>
        </form>
      </footer>
    </div>
  );
}
