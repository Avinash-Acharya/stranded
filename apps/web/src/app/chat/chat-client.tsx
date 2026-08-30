"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { readUIMessageStream, type UIMessageChunk } from "ai";
import { authClient } from "@/lib/auth-client";
import { useTeamMembers } from "@/components/app/actor-label";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { ChatMarkdown } from "@/components/app/chat-markdown";
import { ProposeConfigCard, type ProposedConfig } from "@/components/app/propose-config-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
type ChatMessage = {
  id: string;
  role: string;
  parts: ChatMessagePart[];
  /** Stamped server-side on every user message (apps/agent's onChatResponse)
   *  with the better-auth userId of whoever actually sent it, or the literal
   *  scheduler attribution for a scheduled turn's synthetic prompt. Absent on
   *  messages stored before that shipped. */
  metadata?: { senderId?: string };
};

// team.ts's SCHEDULER_ATTRIBUTION, as a literal rather than an import: the
// two Workers deliberately share no code (CLAUDE.md), the same way
// CURRENT_AGENT_NAME and agent-token.ts's "agent_default" default are
// literals here too.
const SCHEDULER_SENDER_ID = "scheduler";
// Same shape /agents' own card list uses (GET /api/team/agents) - the
// picker below is deliberately the same card, not a slimmer lookup type,
// since it now replaces that page's per-row "Chat ->" link entirely.
type AgentSummary = {
  name: string;
  displayName: string;
  isPrimary: boolean;
  status: "active" | "archived" | "destroying";
  taskCount: number;
  scheduleSummary: string | null;
};

const STATUS_TONE = {
  connecting: "wait",
  open: "ok",
  closed: "neutral",
  error: "err",
} as const;

// Open decision #19, closed: which agent DO this tab talks to travels as
// `?agent=<name>` (set by /agents/:name's "Open chat" link, or a card in
// this page's own picker below), read here and threaded through
// /api/agent-token so the minted capability token's signed `agentName`
// claim - not this raw param - is what apps/agent's server.ts actually
// trusts (it validates that claim against the team's registry before
// addressing a DO; see identity.ts and server.ts's WS fallback block).
// Absent AND exactly one real agent exists, this still means that agent,
// same as before - existing single-agent bookmarks/links to plain /chat
// keep working unchanged. Absent with more than one real agent, or none at
// all, means the picker/empty-state instead (see the agentName resolution
// below) - no chat interface or connection opens until there is a real
// agent and a card for it has actually been clicked.

// Chat load/scroll UX task: Think's chat harness always sends the full
// stored transcript over the WebSocket (confirmed by reading
// node_modules/@cloudflare/think/dist/think.js's _buildIdleConnectMessages/
// _broadcastMessages) - that network payload isn't something this repo
// controls. This bounds render cost instead: only the most recent N
// messages of the already-received transcript are in the DOM at once: see
// windowedMessages/loadEarlier below.
const VISIBLE_MESSAGE_WINDOW = 40;

export default function ChatClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const explicitAgentParam = searchParams.get("agent");
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  // better-auth's own `org.members` (used for the owner/admin check below)
  // has no idea about member.username - that only exists on our own
  // /api/team/members route, which is what this needs to show a viewer's
  // own per-team handle instead of the generic "user" role label.
  const teamMembers = useTeamMembers(!!org);
  // Every agent this team has, for the header's display name and the
  // in-page picker below - fetched once per team, not re-fetched on every
  // agent switch (the list doesn't depend on which one this tab currently
  // points at). Display name is derived from it below rather than kept as
  // separate state, so switching between two already-fetched agents can't
  // show a stale name while a second fetch that's no longer needed catches up.
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  // Distinct from `agents.length === 0`: that's also true before the first
  // fetch resolves, and the agentName resolution below needs to tell "no
  // agents yet" apart from "don't know yet" - the latter must not be
  // treated as "only one agent, connect straight to the default" even for
  // a single instant, or a multi-agent team would flash a connecting chat
  // interface before the picker below has any data to decide it shouldn't.
  const [agentsLoaded, setAgentsLoaded] = useState(false);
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
  const [clearing, setClearing] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  // The agent Worker streams the assistant's reply as `cf_agent_use_chat_response`
  // chunks (one per WS message, `body` a JSON-encoded AI SDK `UIMessageChunk`) on
  // the same socket, well before the end-of-turn `cf_agent_chat_messages` broadcast
  // that persists/replaces the full transcript below. `readUIMessageStream` is the
  // AI SDK's own reducer for that chunk protocol - feeding chunks into it as they
  // arrive (rather than waiting for the final broadcast) is what makes the reply
  // render token-by-token instead of all at once.
  const [streamingMessage, setStreamingMessage] = useState<ChatMessage | null>(null);
  const activeStreamRef = useRef<{
    requestId: string;
    controller: ReadableStreamDefaultController<UIMessageChunk>;
  } | null>(null);
  // Stage visibility feature: what the agent is currently doing mid-turn
  // (server.ts's beforeToolCall/afterToolCall broadcast this as a distinct
  // `stranded_agent_stage` frame). Shown in place of the generic
  // "Thinking…" fallback below - fixes the bug where the turn looked
  // stalled during the extra round-trip a tool call (most commonly the
  // framework's own memory-writing set_context tool) adds.
  const [stage, setStage] = useState<string | null>(null);
  // Chat load/scroll UX: how many of the tail of `messages` are actually
  // rendered - see VISIBLE_MESSAGE_WINDOW's own comment. Reset to the
  // default window whenever this tab connects to a (possibly different)
  // agent, not on every incoming message (that would silently undo a user's
  // own "load earlier" click the next time the agent replies).
  const [visibleCount, setVisibleCount] = useState(VISIBLE_MESSAGE_WINDOW);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // Whether the viewport was already at (or very near) the bottom before
  // the transcript grew - only auto-follow new content when the user hasn't
  // scrolled away to read history, same "stick to bottom" convention
  // WhatsApp/ChatGPT use. Starts true so the very first load lands scrolled
  // down without requiring a scroll event first.
  const stickToBottomRef = useRef(true);
  // Set right before revealing more history (loadEarlier below) so the
  // layout effect that follows can hold the viewport on the same messages
  // instead of jumping to the top of the newly-taller scroll area.
  const prevScrollHeightRef = useRef<number | null>(null);
  // Idle-reconnect fix: connect() (below) needs the current agent even when
  // called from send() long after the mount effect that captured it in a
  // closure - refreshed every render (see the assignment right after
  // `agentName` is computed below), read only from event handlers.
  const agentNameRef = useRef<string | null>(null);
  // Dedupes concurrent connect() callers (e.g. the mount effect and a fast
  // Send click racing each other) onto one in-flight attempt instead of
  // opening two sockets.
  const connectingRef = useRef<Promise<WebSocket> | null>(null);

  // Display-only lookup (the friendly name for the header) - never gates
  // the WS connect below, which always proceeds on the raw `agentName` and
  // lets apps/agent's own registry check be the real word on whether it's
  // valid.
  useEffect(() => {
    if (!org) return;
    fetch("/api/team/agents")
      .then((res) => res.json() as Promise<{ agents?: AgentSummary[] }>)
      .then((data) => setAgents(data.agents ?? []))
      .catch(() => {})
      .finally(() => setAgentsLoaded(true));
  }, [org]);

  // "destroying" agents aren't chat-safe (their DO may not exist) - left out
  // of both the picker and the "is there really a choice" count below, same
  // as /agents treating that status specially rather than as a normal card.
  const selectableAgents = agents.filter((a) => a.status !== "destroying");

  // The agent this tab actually connects to - null means "not yet": either
  // the choice is still being resolved (agents haven't loaded), it's
  // genuinely ambiguous (more than one real agent), or there is no real
  // agent to connect to at all. An explicit `?agent=` always wins outright,
  // without waiting on the fetch above, since a direct link already states
  // its own answer - apps/agent's own registry check is what rejects it if
  // it turns out to be stale. Deliberately does NOT fall back to
  // DEFAULT_AGENT_NAME when the team has zero real agents: that used to open
  // a WebSocket to `agent_default` regardless of whether it had ever been
  // created, which - because getAgentByName lazily creates the Durable
  // Object on first contact - silently formed a real, seeded agent as a side
  // effect of a page load instead of a user's own action.
  const agentName: string | null =
    explicitAgentParam ??
    (!agentsLoaded ? null : selectableAgents.length === 1 ? selectableAgents[0].name : null);
  agentNameRef.current = agentName;

  const agentDisplayName = agents.find((a) => a.name === agentName)?.displayName ?? null;

  // Navigates this tab into a specific agent's chat - always an explicit
  // `?agent=`, never bare `/chat`, even for the default agent: bare `/chat`
  // is what means "show the picker" now (see agentName's resolution above),
  // so collapsing back to it here would bounce a just-picked default agent
  // straight back to the picker instead of into its chat.
  function switchAgent(name: string) {
    router.push(`/chat?agent=${encodeURIComponent(name)}`);
  }

  // Shared by the mount/agent-switch effect below and by connect() (used
  // both there and from send()'s idle-reconnect path) - one listener wiring
  // for every socket this tab ever opens, rather than two copies that could
  // quietly drift apart.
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

  // Idle-reconnect fix: the DO's WebSocket can drop after the tab sits idle
  // - previously the only way back was a full page reload, since send()
  // just silently refused once `status` left "open". Reuses an already-open
  // socket, piggybacks onto an in-flight attempt (connectingRef), or opens a
  // fresh one and resolves only once it's actually open - one path for both
  // the initial connect and every later reconnect.
  function connect(): Promise<WebSocket> {
    const name = agentNameRef.current;
    if (!name) return Promise.reject(new Error("no agent selected"));
    if (wsRef.current?.readyState === WebSocket.OPEN) return Promise.resolve(wsRef.current);
    if (connectingRef.current) return connectingRef.current;
    setStatus("connecting");
    const attempt = (async () => {
      const res = await fetch(`/api/agent-token?agent=${encodeURIComponent(name)}`);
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
    // No connection at all until there's a real agent to talk to - either
    // resolution is still pending or the picker needs to be shown instead
    // (both are agentName === null, see its resolution above).
    if (!org || agentName === null) return;
    setMessages([]);
    setPending(null);
    setAwaitingReply(false);
    setStreamingMessage(null);
    setStage(null);
    setVisibleCount(VISIBLE_MESSAGE_WINDOW);
    stickToBottomRef.current = true;
    activeStreamRef.current = null;
    wsRef.current?.close();
    wsRef.current = null;
    connect().catch(() => {});

    return () => {
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [org, agentName]);

  // Which propose_config proposals in this transcript were already applied.
  // The transcript is durable but the confirm-card's "saved" state was not,
  // so before this every reload re-offered Confirm on proposals that had
  // already been applied - and clicking it on a new-agent proposal created a
  // second agent (apps/agent's recordAppliedProposal has the full story).
  // Best-effort: a failed fetch just leaves the cards offering Confirm,
  // which is exactly the old behaviour, not a worse one.
  const [appliedProposals, setAppliedProposals] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!org || agentName === null) return;
    let cancelled = false;
    setAppliedProposals({});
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
  }, [org, agentName]);

  // Self-fix loop: pulled out of send() so ProposeConfigCard can also push a
  // message onto the wire (the PATCH failure text, e.g. "profile.tools
  // contains unknown tool id(s): sentry") without duplicating the socket
  // send/stream-reader wiring below. Same request shape either way - the
  // agent can't tell a config-error report from something the human typed.
  async function sendText(text: string) {
    if (!text) return;
    // Idle-reconnect fix: previously bailed out silently here whenever
    // `status` wasn't "open" (the Send button was disabled the rest of the
    // time, so this branch was unreachable anyway). Now Send always works -
    // an idle-closed or never-yet-opened socket just reconnects first.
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
        // The end-of-turn `cf_agent_chat_messages` broadcast (handled above) is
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
    // Stamped optimistically with the sender's own id so the bubble carries
    // the right name in the gap before the agent's end-of-turn broadcast
    // replaces it with the server's copy - which stamps the same value, from
    // the capability token rather than from here.
    setPending({
      id: messageId,
      role: "user",
      parts: [{ type: "text", text }],
      metadata: { senderId: session?.user?.id },
    });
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

  // Wipes the one shared transcript every team member sees in this agent's
  // chat (not a private per-user view) - same "shared, hard to undo" class
  // of action as archiving an agent, so it's gated the same way (owner/admin
  // only, both here and - the real enforcement point - on the agent-side
  // route). Clears local state directly rather than waiting on a WS
  // broadcast: the DO has nothing left to broadcast until the next message.
  async function clearChat() {
    if (agentName === null) return; // guard only - the button that calls this never renders without one
    if (!confirm("Clear all chat history for this agent? This can't be undone.")) return;
    setClearing(true);
    const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/messages`, {
      method: "DELETE",
    });
    setClearing(false);
    if (res.ok) {
      setMessages([]);
      setPending(null);
      setStreamingMessage(null);
      setStage(null);
      setVisibleCount(VISIBLE_MESSAGE_WINDOW);
      activeStreamRef.current = null;
    }
  }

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

  // The real transcript wins once the DO reports it; `pending` and
  // `streamingMessage` only fill the gap until the first `cf_agent_chat_messages`
  // update after send() lands (see the WS message handler above, which clears
  // both).
  const displayMessages = [
    ...messages,
    ...(pending && !messages.some((m) => m.id === pending.id) ? [pending] : []),
    ...(streamingMessage && streamingVisible ? [streamingMessage] : []),
  ];

  // Chat load/scroll UX: only the tail is actually rendered - see
  // VISIBLE_MESSAGE_WINDOW's own comment. No new fetch - this slices the
  // array the WebSocket already delivered in full.
  const hasEarlierMessages = displayMessages.length > visibleCount;
  const windowedMessages = displayMessages.slice(
    Math.max(0, displayMessages.length - visibleCount),
  );

  function loadEarlier() {
    if (scrollRef.current) prevScrollHeightRef.current = scrollRef.current.scrollHeight;
    setVisibleCount((c) => c + VISIBLE_MESSAGE_WINDOW);
  }

  // Holds the viewport on the same messages after "Load earlier" grows the
  // scroll area from the top, instead of visually jumping - runs before
  // paint so there's no flash of the wrong scroll position.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && prevScrollHeightRef.current !== null) {
      el.scrollTop += el.scrollHeight - prevScrollHeightRef.current;
      prevScrollHeightRef.current = null;
    }
  }, [visibleCount]);

  // "Have to scroll all the way down every time" fix: follow the transcript
  // to the bottom on the initial load and every time it grows - but only
  // while the viewport was already at the bottom (stickToBottomRef, updated
  // by onScroll below), so a user who scrolled up to read history doesn't
  // get yanked back down by an incoming reply.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [displayMessages.length, streamingMessage]);

  function onTranscriptScroll() {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  // A turn whose only content so far is a tool call (e.g. the framework's
  // set_context) must still show the waiting indicator, not hide it the
  // instant that first chunk arrives with no text in it yet (the root cause
  // of the "looks stalled" bug - see stage's own comment above) - and once
  // `streamingMessage` itself has visible content, its own bubble (above)
  // has taken over, so the indicator has to stop rendering a second one.
  const showWaitingIndicator = awaitingReply && !streamingVisible;

  if (sessionPending || orgPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }
  if (!org) {
    router.push("/org");
    return null;
  }

  // Same owner/admin check /org's danger zone uses (session.user.id against
  // this org's member list) - purely to hide a button a member would just
  // get a 403 from; the agent-side route is the real gate.
  const canClearChat = org.members?.some(
    (m) => m.userId === session.user.id && (m.role === "owner" || m.role === "admin"),
  );

  // Was: one label for every "user" bubble, always the current viewer's own
  // handle - which on a team of more than one read as though the reader had
  // sent everybody's messages. Each message now carries the sender the agent
  // stamped on it server-side (see onChatResponse), so this is a real lookup.
  function senderLabel(m: ChatMessage): string {
    const senderId = m.metadata?.senderId;
    if (senderId === SCHEDULER_SENDER_ID) return "scheduler";
    if (senderId) {
      const member = teamMembers.find((tm) => tm.userId === senderId);
      if (member) return member.username || member.email;
      // In the team but not in the members list (removed since), or a stale
      // id: better a plain "user" than confidently the wrong name.
      return "user";
    }
    // No stamp at all - a message stored before attribution shipped. On a
    // one-person team there is only one possible sender, so naming them is
    // safe; with more members, guessing is exactly the bug being fixed.
    if (teamMembers.length === 1) return teamMembers[0].username || teamMembers[0].email;
    return "user";
  }

  // No chat interface and no connection at all until an agent is actually
  // chosen - replaces /agents' own per-row "Chat ->" link (KB open decision
  // #19) entirely; picking which agent to talk to now happens only here.
  // Same card content as that page's list view (displayName, Primary badge,
  // name, task count/schedule). Reached while still resolving (agentsLoaded
  // false - a brief instant, not shown as a picker with zero cards), once
  // resolution lands on "genuinely ambiguous" (more than one real agent), or
  // - distinctly - when the team has no real agent at all yet: that case
  // gets its own empty state below rather than falling into an empty grid,
  // since the fix is "go create one," not "pick one."
  if (agentName === null) {
    return (
      <AppShell>
        <PageHeader eyebrow="Live" title="Choose an agent" />
        <div className="mx-auto max-w-4xl">
        {!agentsLoaded && <p className="font-mono text-sm text-muted-foreground">Loading…</p>}
        {agentsLoaded && selectableAgents.length === 0 && (
          <Card className="p-10 text-center">
            <p className="mb-4 font-mono text-sm text-muted-foreground">
              No agents yet — set one up before starting a chat.
            </p>
            <Button onClick={() => router.push("/onboarding")}>Get started</Button>
          </Card>
        )}
        {agentsLoaded && selectableAgents.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {selectableAgents.map((a) => (
              <Card key={a.name} hover className="p-5">
                <button onClick={() => switchAgent(a.name)} className="w-full text-left">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <p className="font-sans text-sm font-bold">{a.displayName}</p>
                    {a.isPrimary && <Badge tone="neutral">Primary</Badge>}
                  </div>
                  <p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    {a.name}
                  </p>
                  <p className="font-mono text-xs text-foreground/70">
                    {a.taskCount} {a.taskCount === 1 ? "task" : "tasks"}
                    {a.scheduleSummary ? ` · ${a.scheduleSummary}` : ""}
                  </p>
                </button>
              </Card>
            ))}
          </div>
        )}
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Live"
        title={agentDisplayName ?? "Chat"}
        action={
          <div className="flex items-center gap-3">
            {selectableAgents.length > 1 && (
              <Button variant="outline" size="sm" onClick={() => router.push("/chat")}>
                Switch agent
              </Button>
            )}
            {canClearChat && displayMessages.length > 0 && (
              <Button variant="outline" size="sm" disabled={clearing} onClick={clearChat}>
                {clearing ? "Clearing…" : "Clear chat"}
              </Button>
            )}
            <Badge tone={STATUS_TONE[status]}>{status}</Badge>
          </div>
        }
      />

      <div className="mx-auto flex h-[calc(100vh-13rem)] max-w-4xl flex-col">
      <Card className="mb-4 flex flex-1 flex-col overflow-hidden">
        {status === "open" && displayMessages.length === 0 && (
          <p className="p-6 font-mono text-sm text-muted-foreground">
            No messages yet — if you haven&apos;t connected an LLM key,{" "}
            <a href="/onboarding" className="underline">
              add one
            </a>{" "}
            first.
          </p>
        )}
        {status === "error" && (
          <p className="p-6 font-mono text-sm text-red-700 dark:text-red-400">
            Couldn&apos;t connect — this agent may no longer exist. Go back to{" "}
            <Link href="/agents" className="underline">
              Agents
            </Link>{" "}
            and try again.
          </p>
        )}
        {/* Chat load/scroll UX: this inner pane, not the page, scrolls - a
            fixed-height viewport is what makes both loadEarlier's scroll-
            preservation math and the stick-to-bottom auto-follow above
            well-defined (same contained-scroll-pane shape WhatsApp/ChatGPT
            use, rather than the whole page growing forever). */}
        <div ref={scrollRef} onScroll={onTranscriptScroll} className="flex-1 overflow-y-auto">
          {hasEarlierMessages && (
            <div className="border-b border-foreground/10 p-3 text-center">
              <button
                type="button"
                onClick={loadEarlier}
                className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Load earlier messages
              </button>
            </div>
          )}
          <div className="divide-y divide-foreground/10">
            {windowedMessages.map((m) => (
              <div
                key={m.id}
                className={cn("px-5 py-4", m.role === "assistant" && "bg-foreground/[0.02]")}
              >
                <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                  {m.role === "user" ? senderLabel(m) : m.role}
                </p>
                <div className="font-mono text-sm leading-relaxed">
                  <ChatMarkdown
                    text={m.parts
                      .filter((p): p is { type: "text"; text?: string } => p.type === "text")
                      .map((p) => p.text)
                      .join("")}
                  />
                </div>
                {m.parts.map((p, i) => {
                  if (p.type === "tool-propose_config" && p.state === "output-available") {
                    return (
                      <ProposeConfigCard
                        key={p.toolCallId ?? i}
                        input={(p.output ?? p.input) as ProposedConfig}
                        currentAgentName={agentName}
                        toolCallId={p.toolCallId}
                        appliedTo={p.toolCallId ? appliedProposals[p.toolCallId] : undefined}
                        onError={sendText}
                      />
                    );
                  }
                  return null;
                })}
                {/* Stage-visibility bug fix: makes a turn that included a
                    memory write (the framework's own set_context tool, see
                    stage's own comment above) visible in the finished
                    transcript, not just as a live spinner that's since
                    disappeared - this is the case that used to render as a
                    blank assistant bubble. One indicator per message, not
                    one per tool call: the model can (and did) call
                    set_context more than once in a single turn, and stacking
                    several `inline-block` pills with no gap between them
                    rendered as illegible run-together boxes. */}
                {m.parts.some(
                  (p) => p.type === "tool-set_context" && p.state === "output-available",
                ) && (
                  <p className="mt-2 block w-fit border border-foreground/20 bg-foreground/[0.03] px-2 py-1 font-mono text-[10px] uppercase tracking-widest text-foreground/70">
                    Updated memory
                  </p>
                )}
              </div>
            ))}
            {showWaitingIndicator && (
              <div className="px-5 py-4">
                <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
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
        {/* Idle-reconnect fix: no longer gated on `status === "open"` - send()
            now reconnects an idle-closed socket itself before sending, so
            disabling here would just be a dead end requiring a page reload. */}
        <button
          type="submit"
          className="border-2 border-foreground bg-foreground px-6 font-mono text-xs font-bold uppercase tracking-widest text-background transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Send
        </button>
      </form>
      </div>
    </AppShell>
  );
}
