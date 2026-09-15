"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { readUIMessageStream, type UIMessageChunk } from "ai";
import { authClient } from "@/lib/auth-client";
import { ChatMarkdown } from "@/components/app/chat-markdown";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
  // What the agent is CALLED and what it is FOR, both from the mint route's
  // availability probe. The page used to render the internal agent name
  // ("agent_default") at a visitor who has no reason to know what that is,
  // and said nothing at all about what the agent does.
  const [agentInfo, setAgentInfo] = useState<{ displayName: string; purpose: string | null } | null>(
    null,
  );

  const bottomRef = useRef<HTMLDivElement | null>(null);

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
      const { token, agentUrl, displayName, purpose } = (await res.json()) as {
        token: string;
        agentUrl: string;
        displayName?: string;
        purpose?: string | null;
      };
      setAgentInfo({ displayName: displayName ?? agentName, purpose: purpose ?? null });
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

  // Follow the conversation. Without this the newest message renders below
  // the fold and the visitor has to scroll to find the answer they just
  // asked for - the single most noticeable thing missing from this page.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, streamingMessage, pending, awaitingReply]);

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
      <div className="relative flex min-h-screen items-center justify-center bg-background p-4">
        {/* Light by default, dark supported, a toggle on every page - this
            one had none, and it is the page most likely to be opened by
            someone who has never seen the product. */}
        <div className="absolute right-4 top-4">
          <ThemeToggle />
        </div>
        <Card className="w-full max-w-sm p-6 text-center">
          <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
            Sign in to chat
          </p>
          <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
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

  const allMessages = [
    ...messages,
    ...(pending ? [pending] : []),
    ...(streamingMessage ? [streamingMessage] : []),
  ];
  const title = agentInfo?.displayName ?? agentName;

  // The connection state, in words, and only when it is a problem.
  //
  // This header used to read `agent_default · connecting`: an internal name a
  // visitor has no reason to know, next to a raw state word that says
  // "connecting" for the whole happy path. A working connection needs no
  // commentary; the two states worth interrupting someone for are the retry
  // and the give-up, and both now say what to do about it.
  const connectionNotice =
    status === "reconnecting"
      ? "Connection lost — reconnecting…"
      : status === "closed"
        ? "Disconnected. Reload the page to try again."
        : null;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex w-full max-w-3xl items-start gap-3 px-4 py-4">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold text-foreground">{title}</h1>
            {agentInfo?.purpose && (
              <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">
                {agentInfo.purpose}
              </p>
            )}
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6">
          {mintError && (
            <p
              role="alert"
              className="rounded-md border border-err-line bg-err-soft px-4 py-3 text-[13px] leading-relaxed text-err"
            >
              {mintError}
            </p>
          )}
          {connectionNotice && (
            <p
              role="status"
              className="rounded-md border border-warn-line bg-warn-soft px-4 py-3 text-[13px] leading-relaxed text-warn"
            >
              {connectionNotice}
            </p>
          )}

          {/* A visitor arriving at a blank page has nothing to go on. The
              agent's own purpose is the honest prompt - it is what its
              builder wrote to describe it. */}
          {allMessages.length === 0 && !mintError && (
            <div className="py-12 text-center">
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                {agentInfo?.purpose
                  ? `Ask ${title} anything about what it does.`
                  : `Send a message to start talking to ${title}.`}
              </p>
            </div>
          )}

          {allMessages.map((m) => (
            <div key={m.id} className={m.role === "user" ? "text-right" : "text-left"}>
              <div
                className={
                  m.role === "user"
                    ? "inline-block max-w-[85%] rounded-md bg-foreground px-3.5 py-2.5 text-left text-[13px] leading-relaxed text-background"
                    : "inline-block max-w-[85%] rounded-md border border-border bg-card px-3.5 py-2.5 text-[13px] leading-relaxed"
                }
              >
                {m.parts
                  .filter((p) => p.type === "text")
                  .map((p, i) => (
                    <ChatMarkdown key={i} text={p.text ?? ""} />
                  ))}
              </div>
            </div>
          ))}
          {awaitingReply && !streamingMessage && (
            <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <span aria-hidden className="inline-block h-2 w-2 animate-pulse rounded-full bg-muted-foreground" />
              Thinking…
            </p>
          )}
          <div ref={bottomRef} />
        </div>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto w-full max-w-3xl px-4 py-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="flex gap-2"
          >
            {/* The shared field, not a hand-rolled one - this input had its
                own single-pixel border and no focus state, so it was the one
                control in the product that did not look like the others. */}
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={status === "open" ? "Message this agent…" : "Connecting…"}
              disabled={status !== "open"}
              aria-label={`Message ${title}`}
            />
            <Button type="submit" size="sm" disabled={status !== "open" || !input.trim()}>
              Send
            </Button>
          </form>
          {/* The Terms say the /<team>/<agent> URL shape is not an
              endorsement. Nothing on the page said so, which left our domain
              and our certificate as the only signal a visitor had.

              The dashboard link sits here, and only here, on purpose. This
              page is deliberately unbranded and carries no builder chrome, so
              a nav bar would be wrong - but a person who has just had a
              conversation with an agent has nothing anywhere telling them they
              now have somewhere to manage it: their connected accounts, their
              history, and the endpoint that puts this agent in their editor.
              One sentence at the bottom of the page they are already on is the
              whole of that discovery path. */}
          <p className="mt-3 text-center text-[13px] leading-relaxed text-muted-foreground">
            Hosted on{" "}
            <a href="/" className="underline underline-offset-2 hover:text-foreground">
              Stranded
            </a>
            . This agent is run by its own operator, not by Stranded.{" "}
            <a
              href="/dashboard"
              className="underline underline-offset-2 hover:text-foreground"
            >
              Your dashboard
            </a>
            .
          </p>
        </div>
      </footer>
    </div>
  );
}
