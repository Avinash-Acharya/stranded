"use client";

import { useEffect, useRef, useState } from "react";
import { readUIMessageStream, type UIMessageChunk } from "ai";
import { ChatMarkdown } from "@/components/app/chat-markdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// A CUSTOMER TALKING TO AN AGENT (17 Sep 2026).
//
// This is the state machine that used to BE the public `/<team>/<agent>` page,
// lifted out of it and moved inside the customer's dashboard, where the
// conversation now lives. That URL is the agent's LISTING now - the page a
// stranger meets it on - and a listing that opens a socket to a Durable Object
// for every passer-by is both the wrong first impression and a free way to
// wake somebody else's agent.
//
// Deliberately still NOT a reuse of `/chat`'s ChatClient, for the reasons that
// page has always given: that component is coupled to `AppShell`, to the
// builder's multi-agent picker, and to `ProposeConfigCard` - a config-mutation
// surface that must never be reachable from a customer's transcript. What is
// shared is the part that isn't builder-specific: the readUIMessageStream
// chunk reducer and ChatMarkdown.
//
// Chrome-free on purpose. The shell around it already says which agent this is
// and who runs it; this renders the transcript, the composer, and the one line
// of ours at the bottom.

type ChatMessagePart = { type: string; text?: string };
type ChatMessage = { id: string; role: string; parts: ChatMessagePart[] };

type ConnStatus = "connecting" | "reconnecting" | "open" | "closed" | "error";

/** What the agent says is left, at the start of a metered turn. Absent
 *  entirely on an agent that does not charge. */
export type BalanceFrame = {
  remaining: number;
  granted: number;
  /** Computed agent-side so one threshold governs the refusal, the dashboard
   *  and this banner - three places that must not be able to disagree about
   *  the word "low". */
  low: boolean;
  out: boolean;
  everGranted: boolean;
  resetsAt: number | null;
};

const RECONNECT_DELAYS_MS = [500, 1_000, 2_000, 5_000, 10_000, 15_000];
const MAX_RECONNECT_ATTEMPTS = RECONNECT_DELAYS_MS.length;

export function AgentChat({
  teamSlug,
  agentName,
  title,
  /** Called once the mint route answers, so the shell can show the agent's
   *  real display name without waiting on the dashboard's own registry read. */
  onAgentInfo,
  /** THE METER's live number (slice 4). The agent broadcasts what is left at
   *  the start of every metered turn, and this hands it to whoever is drawing
   *  the billing UI.
   *
   *  A CALLBACK RATHER THAN A BANNER DRAWN IN HERE, deliberately: this
   *  component's job is the socket and the transcript, and the offer that
   *  goes with a low balance needs the operator's live pricing, which is a
   *  different request to a different route. Keeping the two apart is also
   *  what stops a chat transport growing a dependency on the pricing table. */
  onBalance,
}: {
  teamSlug: string;
  agentName: string;
  title: string;
  onAgentInfo?: (info: { displayName: string; purpose: string | null }) => void;
  onBalance?: (balance: BalanceFrame) => void;
}) {
  const [status, setStatus] = useState<ConnStatus>("connecting");
  const [mintError, setMintError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<ChatMessage | null>(null);
  const [streamingMessage, setStreamingMessage] = useState<ChatMessage | null>(null);
  const [input, setInput] = useState("");
  const [awaitingReply, setAwaitingReply] = useState(false);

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
  // Held in a ref so the socket effect below does not re-run - and so the
  // whole connection does not tear down and come back - every time the parent
  // re-renders with a new callback identity.
  const onAgentInfoRef = useRef(onAgentInfo);
  onAgentInfoRef.current = onAgentInfo;
  // Same ref treatment and the same reason: a new callback identity on every
  // parent render must not tear the WebSocket down and build it again.
  const onBalanceRef = useRef(onBalance);
  onBalanceRef.current = onBalance;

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
        remaining?: number;
        granted?: number;
        low?: boolean;
        out?: boolean;
        everGranted?: boolean;
        resetsAt?: number | null;
      };
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      // THE METER (slice 4). Sent at the start of a metered turn, on agents
      // that charge and to nobody else - an unmetered agent never emits this
      // and the banner it drives therefore never exists.
      //
      // Narrowed before it is passed on: this arrives over a socket, and
      // "the numbers came from the server" is not the same as "the numbers
      // are numbers".
      if (msg.type === "stranded_balance") {
        if (typeof msg.remaining === "number" && typeof msg.granted === "number") {
          onBalanceRef.current?.({
            remaining: msg.remaining,
            granted: msg.granted,
            low: msg.low === true,
            out: msg.out === true,
            everGranted: msg.everGranted === true,
            resetsAt: typeof msg.resetsAt === "number" ? msg.resetsAt : null,
          });
        }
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
            active.controller.error(
              new Error(typeof msg.body === "string" ? msg.body : "Stream error"),
            );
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
        // A deleted (or suspended, or never-existent) agent is a permanent
        // answer, not a blip - the mint route probes for it server-side
        // precisely so this can stop rather than spend its whole backoff
        // schedule re-asking a question that already has a final answer.
        reconnectAttemptsRef.current = MAX_RECONNECT_ATTEMPTS;
        throw new Error("mint failed");
      }
      const { token, agentUrl, displayName, purpose } = (await res.json()) as {
        token: string;
        agentUrl: string;
        displayName?: string;
        purpose?: string | null;
      };
      onAgentInfoRef.current?.({
        displayName: displayName ?? agentName,
        purpose: purpose ?? null,
      });
      const ws = new WebSocket(
        `${agentUrl.replace(/^http/, "ws")}/?token=${encodeURIComponent(token)}`,
      );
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
  }, [teamSlug, agentName]);

  // Follow the conversation. Without this the newest message renders below the
  // fold and the person has to scroll to find the answer they just asked for.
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
        // The end-of-turn cf_agent_chat_messages broadcast (handled above) is
        // the source of truth for the final transcript either way.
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

  const allMessages = [
    ...messages,
    ...(pending ? [pending] : []),
    ...(streamingMessage ? [streamingMessage] : []),
  ];

  // The connection state, in words, and only when it is a problem. A working
  // connection needs no commentary; the two states worth interrupting somebody
  // for are the retry and the give-up, and both say what to do about it.
  const connectionNotice =
    status === "reconnecting"
      ? "Connection lost — reconnecting…"
      : status === "closed"
        ? "Disconnected. Reload the page to try again."
        : null;

  return (
    <div className="flex min-h-[calc(100vh-15rem)] flex-col">
      <div className="flex-1 space-y-4">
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

        {allMessages.length === 0 && !mintError && (
          <div className="py-12 text-center">
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Send a message to start talking to {title}.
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
            <span
              aria-hidden
              className="inline-block h-2 w-2 animate-pulse rounded-full bg-muted-foreground"
            />
            Thinking…
          </p>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="sticky bottom-0 mt-6 border-t border-border bg-[var(--page-bg)] pb-2 pt-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="flex gap-2"
        >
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
        {/* THE WHOLE OF OUR BRANDING ON THIS SURFACE (17 Sep 2026). One line,
            at the bottom of the conversation, where it answers a question a
            person might actually have - whose software is this, and who do I
            go to when it misbehaves - rather than a wordmark over an operator's
            agent claiming a relationship with their customer that the Terms
            explicitly disclaim. */}
        <p className="mt-3 text-center text-[11px] leading-relaxed text-muted-foreground">
          Hosted on{" "}
          <a href="/" className="underline underline-offset-2 hover:text-foreground">
            Stranded
          </a>
          . Run by its own operator.
        </p>
      </div>
    </div>
  );
}
