"use client";

import { useEffect, useRef, useState } from "react";
import { readUIMessageStream, type UIMessageChunk } from "ai";
import { ChatMarkdown } from "@/components/app/chat-markdown";
import {
  ProposeConfigCard,
  type ProposedConfig,
  type ProposedTask,
} from "@/components/app/propose-config-card";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { agentSeed, personSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { thinking } from "blobatar/expression";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

// Extracted from onboarding/page.tsx (was `OnboardingChat`, hardcoded to
// PRIMARY_AGENT_NAME): the "say what you want, get a propose_config
// confirm-card" conversation, now parameterized by which agent it's
// talking to - so the exact same builder-mode chat onboarding gives the
// team's first agent also drives creating every agent after it (Agents'
// own "+ New agent" wizard), instead of that flow being a bare form with no
// LLM involved at all. `agentName` must already be a registered agent with
// no profile yet (builder mode, server.ts's BUILDER_MODE_INSTRUCTIONS) -
// callers create the (empty) agent first, same as onboarding does via
// POST /api/team/agent/primary before ever mounting this.
//
// Deliberately a smaller, purpose-built pane rather than a reuse of /chat's
// ChatClient: this is always a short, fresh, single-agent conversation (no
// picker, no switch-agent, no clear-chat, no message windowing). Shares the
// WS wire protocol and streaming reducer with chat-client.tsx by necessity
// (both talk to the same Think-harness endpoint), not by copy-paste
// convenience.

type ChatMessagePart =
  | { type: "text"; text?: string }
  | { type: string; toolCallId?: string; state?: string; input?: unknown; output?: unknown };
type ChatMessage = {
  id: string;
  role: string;
  parts: ChatMessagePart[];
  /** Stamped server-side (Think's own reserved `channel` metadata key - a
   *  client can never forge it) on every submitMessages() call that isn't a
   *  person typing in this chat: "webhook" | "email" | "slack" | "schedule"
   *  | "mcp". Absent on a real chat message. */
  metadata?: { channel?: string };
};

export function AgentSetupChat({
  agentName,
  onConfigSaved,
}: {
  agentName: string;
  // Second argument is the proposal's own task list, carried through so a
  // caller with a "meet"-style final step (onboarding) can arm those
  // schedules once its own remaining steps are done - see onboarding's
  // armDeferredTasks.
  onConfigSaved: (agentName: string, tasks: ProposedTask[]) => void;
}) {
  // Only ever blobatar seeds. The agent being configured is addressed the
  // same way it is everywhere else - by team and name - so the face a builder
  // sets up here is the one their customers meet.
  const orgSlug = authClient.useActiveOrganization().data?.slug ?? "";
  const viewerEmail = authClient.useSession().data?.user?.email;

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<"connecting" | "open" | "closed" | "error">("connecting");
  const [pending, setPending] = useState<ChatMessage | null>(null);
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const [streamingMessage, setStreamingMessage] = useState<ChatMessage | null>(null);
  const activeStreamRef = useRef<{
    requestId: string;
    controller: ReadableStreamDefaultController<UIMessageChunk>;
  } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // Same reload-safety as /chat's own copy of this: a proposal already
  // applied must not re-offer Confirm after a refresh. Best-effort and
  // tolerant of a 404: right after creation this agent may not be in the
  // team registry's fanout yet, which just yields an empty map and the old
  // behaviour.
  const [appliedProposals, setAppliedProposals] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/team/agent/${encodeURIComponent(agentName)}/applied-proposals`)
      .then((res) => res.json() as Promise<{ applied?: { toolCallId: string; targetAgent: string }[] }>)
      .then((data) => {
        if (cancelled) return;
        setAppliedProposals(
          Object.fromEntries((data.applied ?? []).map((a) => [a.toolCallId, a.targetAgent])),
        );
      })
      .catch(() => {
        /* best-effort - see above */
      });
    return () => {
      cancelled = true;
    };
  }, [agentName]);
  // Dedupes concurrent connect() callers (the mount effect and a fast Send
  // click racing each other) onto one in-flight attempt instead of opening
  // two sockets.
  const connectingRef = useRef<Promise<WebSocket> | null>(null);

  // Shared by the mount effect below and by connect() (also used from
  // send()'s idle-reconnect path) - one listener wiring for every socket
  // this pane ever opens.
  function wireSocket(ws: WebSocket) {
    ws.addEventListener("open", () => setStatus("open"));
    ws.addEventListener("close", () => setStatus("closed"));
    ws.addEventListener("error", () => setStatus("error"));
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === "cf_agent_chat_messages") {
        setMessages(msg.messages);
        setPending(null);
        setAwaitingReply(false);
        setStreamingMessage(null);
        setStage(null);
        activeStreamRef.current = null;
        return;
      }
      if (msg.type === "stranded_agent_stage") {
        setStage(msg.stage ?? null);
        return;
      }
      if (msg.type === "cf_agent_use_chat_response") {
        const active = activeStreamRef.current;
        if (!active || msg.id !== active.requestId) return;
        if (msg.error) {
          try {
            active.controller.error(new Error(msg.body || "Stream error"));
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

  // Idle-reconnect fix: the DO's WebSocket can drop after the pane sits idle
  // - previously the only way back was a full page reload, since send()
  // just silently refused once `status` left "open". Reuses an already-open
  // socket, piggybacks onto an in-flight attempt (connectingRef), or opens a
  // fresh one and resolves only once it's actually open.
  function connect(): Promise<WebSocket> {
    if (wsRef.current?.readyState === WebSocket.OPEN) return Promise.resolve(wsRef.current);
    if (connectingRef.current) return connectingRef.current;
    setStatus("connecting");
    const attempt = (async () => {
      const res = await fetch(`/api/agent-token?agent=${encodeURIComponent(agentName)}`);
      if (!res.ok) {
        setStatus("error");
        throw new Error("Could not fetch a connection token");
      }
      const { token, agentUrl } = (await res.json()) as { token: string; agentUrl: string };
      const ws = new WebSocket(`${agentUrl.replace(/^http/, "ws")}/?token=${encodeURIComponent(token)}`);
      wsRef.current = ws;
      wireSocket(ws);
      await new Promise<void>((resolve, reject) => {
        ws.addEventListener("open", () => resolve(), { once: true });
        ws.addEventListener("error", () => reject(new Error("WebSocket failed to connect")), {
          once: true,
        });
      });
      return ws;
    })();
    connectingRef.current = attempt;
    attempt.catch(() => {}).finally(() => {
      if (connectingRef.current === attempt) connectingRef.current = null;
    });
    return attempt;
  }

  useEffect(() => {
    connect().catch(() => {});
    return () => {
      wsRef.current?.close();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentName]);

  // Two-assistant-bubble bug fix: `readUIMessageStream` sets `streamingMessage`
  // the instant any chunk arrives, including a bare tool-call-start with no
  // text yet - unconditionally including it below rendered a second, empty
  // "assistant" bubble stacked right on top of the "Thinking…" indicator
  // further down, both visible until real text (or a finished tool call)
  // showed up. Only counts once there's actually something to show.
  function hasVisibleContent(m: ChatMessage | null): boolean {
    if (!m) return false;
    return m.parts.some((raw) => {
      const p = raw as { type: string; text?: string; state?: string };
      if (p.type === "text") return (p.text ?? "").trim().length > 0;
      return p.type.startsWith("tool-") && p.state === "output-available";
    });
  }
  const streamingVisible = hasVisibleContent(streamingMessage);

  // A user message stamped with a `channel` never came from this box - it's
  // the synthetic prompt a webhook/email/Slack/schedule/MCP trigger built.
  // Only that trigger's real output belongs in the transcript, so the input
  // row is dropped entirely rather than shown as if someone had typed it.
  const displayMessages = [
    ...messages,
    ...(pending && !messages.some((m) => m.id === pending.id) ? [pending] : []),
    ...(streamingMessage && streamingVisible ? [streamingMessage] : []),
  ].filter((m) => !(m.role === "user" && m.metadata?.channel));

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [displayMessages.length, streamingMessage]);

  // Self-fix loop: pulled out of send() so ProposeConfigCard can also push a
  // message onto the wire (the PATCH failure text) without duplicating the
  // socket send/stream-reader wiring below - see chat-client.tsx's own
  // sendText for the identical reasoning.
  async function sendText(text: string) {
    if (!text) return;
    // Idle-reconnect fix: an idle-closed or never-yet-opened socket
    // reconnects first instead of Send silently doing nothing.
    let ws = wsRef.current;
    if (ws?.readyState !== WebSocket.OPEN) {
      try {
        ws = await connect();
      } catch {
        return; // connect() already moved `status` to "error" - the typed text stays put to retry
      }
    }
    const messageId = crypto.randomUUID();
    const requestId = crypto.randomUUID();

    let controller: ReadableStreamDefaultController<UIMessageChunk>;
    const chunkStream = new ReadableStream<UIMessageChunk>({
      start(c) {
        controller = c;
      },
    });
    activeStreamRef.current = { requestId, controller: controller! };

    (async () => {
      try {
        for await (const message of readUIMessageStream({
          message: { id: `streaming-${requestId}`, role: "assistant", parts: [] },
          stream: chunkStream,
        })) {
          setStreamingMessage(message as unknown as ChatMessage);
        }
      } catch {
        // The end-of-turn cf_agent_chat_messages broadcast (handled above) is
        // the source of truth for the final transcript either way.
      }
    })();

    ws.send(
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
    setStage(null);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput("");
    await sendText(text);
  }

  // A turn whose only content so far is a tool call must still show the
  // waiting indicator, not hide it the instant that first chunk arrives with
  // no text in it yet - and once `streamingMessage` itself has visible
  // content, its own bubble (above) has taken over, so the indicator has to
  // stop rendering a second one.
  const showWaitingIndicator = awaitingReply && !streamingVisible;

  return (
    <>
      <Card className="mb-4 flex h-[55vh] flex-col overflow-hidden">
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          {status === "open" && displayMessages.length === 0 && (
            <p className="p-6 text-sm text-muted-foreground">
              Say what you want this agent to do — how often, what to watch or check. It'll ask
              follow-ups if it needs them.
            </p>
          )}
          {status === "error" && displayMessages.length === 0 && (
            <p className="p-6 text-[13px] leading-relaxed text-err">
              Couldn't connect — sending a message will retry.
            </p>
          )}
          <div className="divide-y divide-border">
            {displayMessages.map((m) => (
              <div
                key={m.id}
                className={cn("px-5 py-4", m.role === "assistant" && "bg-sunken")}
              >
                <p className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
                  <LiveBlobatar
                    seed={
                      m.role === "user"
                        ? personSeed(viewerEmail ?? "you")
                        : agentSeed(orgSlug, agentName)
                    }
                    size={34}
                    motion="hover"
                  />
                  {m.role}
                </p>
                <div className="text-sm leading-relaxed">
                  <ChatMarkdown
                    text={m.parts
                      .filter((p): p is { type: "text"; text?: string } => p.type === "text")
                      .map((p) => p.text)
                      .join("")}
                  />
                </div>
                {m.parts.map((p, i) => {
                  if (
                    p.type === "tool-propose_config" &&
                    p.state === "output-available" &&
                    !(p.output as { incomplete?: boolean } | undefined)?.incomplete
                  ) {
                    return (
                      <ProposeConfigCard
                        key={p.toolCallId ?? i}
                        input={(p.output ?? p.input) as ProposedConfig}
                        currentAgentName={agentName}
                        toolCallId={p.toolCallId}
                        appliedTo={p.toolCallId ? appliedProposals[p.toolCallId] : undefined}
                        onSaved={onConfigSaved}
                        onError={sendText}
                        deferTaskStart
                      />
                    );
                  }
                  return null;
                })}
              </div>
            ))}
            {showWaitingIndicator && (
              <div className="px-5 py-4">
                <p className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
                  <LiveBlobatar seed={agentSeed(orgSlug, agentName)} size={34} pinned={thinking} />
                  assistant
                </p>
                <p className="font-mono text-sm text-muted-foreground/70">{stage ?? "Thinking…"}</p>
              </div>
            )}
          </div>
        </div>
      </Card>

      <form onSubmit={send} className="flex gap-3">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          autoComplete="off"
          placeholder={
            displayMessages.length === 0
              ? `e.g. "Watch our Sentry project and summarize new issues every morning"`
              : "Send a message…"
          }
          className="flex-1"
        />
        {/* Idle-reconnect fix: no longer gated on `status === "open"` -
            send() now reconnects an idle-closed socket itself before
            sending, so disabling here would just be a dead end requiring a
            page reload. */}
        <button
          type="submit"
          className="rounded-lg border border-foreground bg-foreground px-5 text-[13px] font-medium text-background shadow-raise transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </>
  );
}
