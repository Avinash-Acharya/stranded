"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { readUIMessageStream, type UIMessageChunk } from "ai";
import { authClient } from "@/lib/auth-client";
import { useTeamMembers } from "@/components/app/actor-label";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { ChatMarkdown } from "@/components/app/chat-markdown";
import { agentSeed, personSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { thinking } from "blobatar/expression";
import { ProposeConfigCard, type ProposedConfig } from "@/components/app/propose-config-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SkeletonCardGrid } from "@/components/ui/skeleton";
import { formatElapsed, TurnSteps, useTurnSteps } from "@/components/app/turn-steps";
import { TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";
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
   *  messages stored before that shipped. `channel` is a separate stamp -
   *  Think's own reserved metadata key, set on every submitMessages() call
   *  that isn't this chat box (webhook/email/slack/schedule/mcp) - used to
   *  hide that synthetic prompt from the transcript entirely. */
  metadata?: { senderId?: string; channel?: string };
};

// team.ts's SCHEDULER_ATTRIBUTION, as a literal rather than an import: the
// two Workers deliberately share no code (CLAUDE.md), the same way
// CURRENT_AGENT_NAME and agent-token.ts's "agent_default" default are
// literals here too.
const SCHEDULER_SENDER_ID = "scheduler";
// The picker below shares lib/team-agents.ts's shape and query key with
// /agents, /overview and an agent's own edit page - deliberately the same
// card, not a slimmer lookup type, since it now replaces that page's
// per-row "Chat ->" link entirely, and sharing the key means opening this
// page after any of the others shows the list instantly instead of
// re-fetching it.

type ConnStatus = "connecting" | "reconnecting" | "open" | "closed" | "error";

const STATUS_TONE: Record<ConnStatus, "wait" | "ok" | "neutral" | "err"> = {
  connecting: "wait",
  reconnecting: "wait",
  open: "ok",
  closed: "neutral",
  error: "err",
};

// "Sometimes it goes blank not knowing what's going on." A dropped socket
// used to be terminal: `status` went to "closed" and stayed there, no frames
// arrived, and the page showed a finished-looking chat while the agent kept
// working - the only way back was a full reload. These back off rather than
// hammering the agent Worker: a drop is usually the DO hibernating or a
// flaky network, and both are fixed by waiting a moment, not by retrying
// sixty times a minute.
const RECONNECT_DELAYS_MS = [500, 1_000, 2_000, 5_000, 10_000, 15_000];
// After this many failures in a row, stop and let the person decide - an
// agent that was archived or destroyed will never accept a connection again,
// and silently retrying it forever is how a tab burns a laptop battery.
const MAX_RECONNECT_ATTEMPTS = RECONNECT_DELAYS_MS.length;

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
  const { data: agentsData } = useQuery({
    queryKey: TEAM_AGENTS_QUERY_KEY,
    queryFn: fetchTeamAgents,
    enabled: !!org,
  });
  const agents = agentsData ?? [];
  // Distinct from `agents.length === 0`: that's also true before the first
  // fetch resolves, and the agentName resolution below needs to tell "no
  // agents yet" apart from "don't know yet" - the latter must not be
  // treated as "only one agent, connect straight to the default" even for
  // a single instant, or a multi-agent team would flash a connecting chat
  // interface before the picker below has any data to decide it shouldn't.
  const agentsLoaded = agentsData !== undefined;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<ConnStatus>("connecting");
  // Optimistic send: the DO only reports back what the user actually typed
  // once it broadcasts the next `cf_agent_chat_messages` update, which can
  // take a while (cold DO, LLM round-trip). Without this, hitting Enter
  // clears the input with zero feedback until that update lands - reads as
  // "my message vanished" and invites resending the same thing.
  const [pending, setPending] = useState<ChatMessage | null>(null);
  const [awaitingReply, setAwaitingReply] = useState(false);
  // When the turn currently being waited on started, so the waiting
  // indicator can show elapsed time instead of an unchanging "Thinking…"
  // that gives a person no way to tell "slow" from "hung". Survives a
  // reconnect: the agent replays the real start time in `stranded_turn_state`
  // (server.ts's onConnect), so the count doesn't restart at zero just
  // because the socket did.
  const [turnStartedAt, setTurnStartedAt] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  // A turn that *failed*. Previously this ended in silence: no assistant
  // message is appended for a failed turn, so the end-of-turn transcript
  // broadcast redrew the chat exactly as it was before the message was sent,
  // and the only trace was a row in the activity log. Broadcast by the agent
  // as `stranded_turn_error`; transient by design, so it clears the moment
  // anything else happens.
  const [turnError, setTurnError] = useState<string | null>(null);
  // Set when the socket closed after MAX_RECONNECT_ATTEMPTS, so the UI can
  // offer a manual retry instead of pretending to still be live.
  const [gaveUpReconnecting, setGaveUpReconnecting] = useState(false);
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
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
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
  // Distinguishes a close *we* asked for (unmount, agent switch, manual
  // reconnect) from one that just happened - only the latter should trigger
  // the automatic reconnect below, or switching agents would race a doomed
  // reconnect against the new agent's socket.
  const intentionalCloseRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  // Every stage this turn has been through, rather than only the current one
  // - see turn-steps.tsx. Cleared by the next turn starting, so the account
  // of the work survives the answer landing on top of it.
  const steps = useTurnSteps(stage, turnStartedAt, agentName ?? undefined);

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
    ws.addEventListener("open", () => {
      setStatus("open");
      reconnectAttemptsRef.current = 0;
      setGaveUpReconnecting(false);
    });
    // The reconnect trigger. Only an *unintended* close schedules a retry;
    // an "error" event is always followed by "close", so wiring the retry to
    // close alone avoids two overlapping attempts for one failure.
    ws.addEventListener("close", () => {
      if (intentionalCloseRef.current) return;
      if (wsRef.current !== ws) return; // superseded by a newer socket
      scheduleReconnect();
    });
    ws.addEventListener("error", () => {
      if (!intentionalCloseRef.current && wsRef.current === ws) setStatus("error");
    });
    ws.addEventListener("message", (event) => {
      // Guarded: an unparseable frame used to throw straight out of this
      // listener. Nothing crashed visibly, but the handler stopped before
      // any of the branches below ran, so the frame was dropped with no
      // trace - one more way the chat could quietly stop updating.
      let msg: {
        type?: string;
        messages?: ChatMessage[];
        stage?: string | null;
        running?: boolean;
        startedAt?: number | null;
        error?: string | boolean;
        id?: string;
        body?: string;
        done?: boolean;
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
        setTurnStartedAt(null);
        setStreamingMessage(null);
        setStage(null);
        activeStreamRef.current = null;
        return;
      }
      // Replayed to this connection alone the moment it opens (server.ts's
      // onConnect). This is what makes a reconnect mid-turn show the agent
      // still working instead of an idle, empty-looking chat - the case the
      // "it goes blank" report is really about.
      if (msg.type === "stranded_turn_state") {
        if (msg.running) {
          setAwaitingReply(true);
          setTurnStartedAt(msg.startedAt ?? Date.now());
          setStage(msg.stage ?? null);
          setTurnError(null);
        } else {
          // Authoritative "no turn is running": clears a spinner left behind
          // by a send whose socket died before any reply came back.
          setAwaitingReply(false);
          setTurnStartedAt(null);
          setStage(null);
        }
        return;
      }
      if (msg.type === "stranded_turn_error") {
        setTurnError(typeof msg.error === "string" ? msg.error : "The turn failed.");
        setAwaitingReply(false);
        setTurnStartedAt(null);
        setStage(null);
        setStreamingMessage(null);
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
  // Queues the next automatic reconnect attempt, backing off per
  // RECONNECT_DELAYS_MS. Idempotent: a pending timer is never replaced, so
  // a close and an error arriving together can't double the retry rate.
  function scheduleReconnect() {
    if (reconnectTimerRef.current !== null) return;
    if (reconnectAttemptsRef.current >= MAX_RECONNECT_ATTEMPTS) {
      setStatus("closed");
      setGaveUpReconnecting(true);
      // A turn may genuinely still be running agent-side, but this tab can
      // no longer hear about it - leaving a live-looking spinner would be
      // the same lie in a new place. The banner explains the real state.
      setAwaitingReply(false);
      setTurnStartedAt(null);
      setStage(null);
      return;
    }
    const delay = RECONNECT_DELAYS_MS[reconnectAttemptsRef.current];
    reconnectAttemptsRef.current += 1;
    setStatus("reconnecting");
    reconnectTimerRef.current = setTimeout(() => {
      reconnectTimerRef.current = null;
      connect().catch(() => {
        // connect() already set "error"; its own close event drives the next
        // attempt, so nothing to do here.
      });
    }, delay);
  }

  // Called by the banner's Retry button - a deliberate human "try again"
  // resets the backoff, rather than inheriting an exhausted attempt count
  // and giving up instantly.
  function reconnectNow() {
    if (reconnectTimerRef.current !== null) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    reconnectAttemptsRef.current = 0;
    setGaveUpReconnecting(false);
    intentionalCloseRef.current = true;
    wsRef.current?.close();
    wsRef.current = null;
    intentionalCloseRef.current = false;
    connect().catch(() => {});
  }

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
      // Cleared here, not at the call sites: every path that deliberately
      // closes a socket sets this, and forgetting to unset it would silently
      // disable automatic reconnection for the rest of the session.
      intentionalCloseRef.current = false;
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

  // Agents whose "is this still the onboarding transcript?" question has
  // already been asked and answered in this browser session. The server side
  // is once-only on its own (the marker is deleted when consumed), so this
  // only avoids a redundant round trip when switching between agents.
  const freshChatCheckedRef = useRef<Set<string>>(new Set());

  // Ask before connecting, never after: the answer can clear the transcript,
  // and a socket that is already open would have been handed the old
  // messages a moment earlier and shown them. Failure is swallowed on
  // purpose - a chat that opens with a stale transcript is bad, and a chat
  // that will not open at all because this call failed is worse.
  async function clearOnboardingTranscriptIfPending(name: string): Promise<void> {
    if (freshChatCheckedRef.current.has(name)) return;
    freshChatCheckedRef.current.add(name);
    try {
      await fetch(`/api/team/agent/${encodeURIComponent(name)}/fresh-chat`, { method: "POST" });
    } catch {
      // Ignored - see above.
    }
  }

  useEffect(() => {
    // No connection at all until there's a real agent to talk to - either
    // resolution is still pending or the picker needs to be shown instead
    // (both are agentName === null, see its resolution above).
    if (!org || agentName === null) return;
    setMessages([]);
    setPending(null);
    setAwaitingReply(false);
    setTurnStartedAt(null);
    setTurnError(null);
    setStreamingMessage(null);
    setStage(null);
    setVisibleCount(VISIBLE_MESSAGE_WINDOW);
    stickToBottomRef.current = true;
    activeStreamRef.current = null;
    reconnectAttemptsRef.current = 0;
    setGaveUpReconnecting(false);
    if (reconnectTimerRef.current !== null) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    intentionalCloseRef.current = true;
    wsRef.current?.close();
    wsRef.current = null;

    // Sequenced, not parallel: connecting first would race the clear and
    // could paint the onboarding Q&A for the instant before it lands.
    let cancelled = false;
    void (async () => {
      await clearOnboardingTranscriptIfPending(agentName);
      if (cancelled) return;
      connect().catch(() => {});
    })();

    return () => {
      cancelled = true;
      // Marked intentional so unmounting (or switching agents) doesn't leave
      // a reconnect timer chasing a socket nobody is listening to.
      intentionalCloseRef.current = true;
      if (reconnectTimerRef.current !== null) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [org, agentName]);

  // Drives the elapsed-time readout on the waiting indicator. Only ticking
  // while a turn is actually in flight, so an idle tab isn't re-rendering
  // once a second forever.
  useEffect(() => {
    if (!awaitingReply || turnStartedAt === null) return;
    setNowTick(Date.now());
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [awaitingReply, turnStartedAt]);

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
    setTurnError(null);
    let ws = wsRef.current;
    if (ws?.readyState !== WebSocket.OPEN) {
      // A manual send is a fresh intent, so it resets the backoff the same
      // way the Retry button does - otherwise a tab that had already given
      // up would refuse to reconnect for a message the person just typed.
      reconnectAttemptsRef.current = 0;
      setGaveUpReconnecting(false);
      try {
        ws = await connect();
      } catch {
        // Was a silent `return`: the text stayed in the box and nothing said
        // why nothing happened. Now it says so.
        setTurnError("Couldn't reach the agent to send that. Check the connection and try again.");
        return;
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
    setTurnStartedAt(Date.now());
    setStage(null);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput("");
    // A send is always an intent to watch the answer, whatever was being
    // read a moment ago.
    stickToBottomRef.current = true;
    await sendText(text);
  }

  // Enter sends, Shift+Enter is a newline - the convention every chat client
  // shares, and the reason this box is a textarea and no longer a one-line
  // <input> that could not hold a second paragraph at all. `isComposing` is
  // the IME guard: without it, pressing Enter to accept a Japanese or Chinese
  // candidate sends a half-typed message.
  function onComposerKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      const text = input.trim();
      if (!text) return;
      setInput("");
      stickToBottomRef.current = true;
      void sendText(text);
    }
  }

  // Grows with the text to a cap, then scrolls. Reset to `auto` first, or the
  // box can only ever get taller as somebody deletes.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input]);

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
      setTurnError(null);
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
  // A user message stamped with a `channel` never came from this box - it's
  // the synthetic prompt a webhook/email/Slack/schedule/MCP trigger built.
  // Only that trigger's real output belongs in the transcript, so the input
  // row is dropped entirely rather than shown as if someone had typed it.
  const displayMessages = [
    ...messages,
    ...(pending && !messages.some((m) => m.id === pending.id) ? [pending] : []),
    ...(streamingMessage && streamingVisible ? [streamingMessage] : []),
  ].filter((m) => !(m.role === "user" && m.metadata?.channel));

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

  // The face beside that label. Seeded on the EMAIL wherever the sender is a
  // real member, never on the label itself: a member shows as their username
  // here and as their email in /org, and a person whose face changed between
  // two screens would not be an identity.
  function senderBlobSeed(m: ChatMessage): string {
    const senderId = m.metadata?.senderId;
    const member = senderId
      ? teamMembers.find((tm) => tm.userId === senderId)
      : teamMembers.length === 1
        ? teamMembers[0]
        : undefined;
    return personSeed(member?.email ?? senderLabel(m));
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
        <div className="mx-auto w-full max-w-5xl xl:max-w-6xl">
        {!agentsLoaded && <SkeletonCardGrid count={3} columns="sm:grid-cols-2 lg:grid-cols-3" />}
        {agentsLoaded && selectableAgents.length === 0 && (
          <Card className="p-10 text-center">
            <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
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
                  <p className="mb-2 text-[13px] text-muted-foreground">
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
    // `agent` because this page is about one agent without saying so in its
    // path - the shell keeps the sidebar on it rather than emptying the picker
    // the moment somebody opens a chat.
    <AppShell agent={agentName}>
      {/* NO PageHeader (23 Sep 2026). The page's title WAS the agent, drawn
          as a 20px line of text with a "Live" eyebrow over it and the
          connection state as a lowercase badge beside it - a settings-page
          header on the one screen that is a conversation. The header is the
          agent itself now: its face at a size somebody can actually read, its
          name, and the team it belongs to. */}
      <div className="mx-auto flex h-[calc(100vh-9rem)] w-full max-w-5xl flex-col xl:max-w-6xl 2xl:max-w-7xl">
      <Card className="mb-3 flex flex-1 flex-col overflow-hidden">
        <div className="flex items-center gap-4 border-b border-border px-5 py-4">
          <LiveBlobatar
            seed={agentSeed(org.slug, agentName)}
            size={64}
            pinned={awaitingReply ? thinking : undefined}
          />
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-sans text-lg font-semibold leading-tight tracking-tight">
              {agentDisplayName ?? agentName}
            </h1>
            {awaitingReply ? (
              <p className="mt-1 flex items-center gap-1.5 truncate text-[12px] leading-tight text-muted-foreground">
                <span
                  aria-hidden
                  className="inline-block h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent"
                />
                <span className="truncate">{stage ?? "Thinking…"}</span>
                {turnStartedAt !== null && (
                  <span className="shrink-0 font-mono tabular-nums text-muted-foreground/70">
                    {formatElapsed(Math.max(0, nowTick - turnStartedAt))}
                  </span>
                )}
              </p>
            ) : (
              /* WHOSE AGENT THIS IS. The team name is prose and the agent's
                 registry name is an id, so only the second is mono. */
              <p className="mt-1 truncate text-[12px] leading-tight text-muted-foreground">
                {org.name || org.slug} · <span className="font-mono">{agentName}</span>
              </p>
            )}
          </div>
          {/* The socket matters exactly when it is broken: a badge reading
              "open" 99% of the time spends the best row on the page saying
              nothing. The strip below still appears in full when there is
              something to say. */}
          {status !== "open" && <Badge tone={STATUS_TONE[status]}>{status}</Badge>}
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
        </div>

        {/* Was a bare "couldn't connect" paragraph shown only for `error`,
            with no way to act on it but a page reload - and nothing at all
            for a plain `closed`, which is what an idle-dropped socket
            actually produces. This covers every not-open state, says which
            one it is, and always offers the one thing that helps. */}
        {status !== "open" && status !== "connecting" && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-warn-line bg-warn-soft px-5 py-2.5">
            <p className="text-[13px] leading-relaxed text-warn">
              {status === "reconnecting"
                ? "Connection dropped — reconnecting…"
                : gaveUpReconnecting
                  ? "Still cannot reach this agent. It may have been deleted."
                  : "Not connected."}
            </p>
            <div className="flex items-center gap-3">
              <Button size="sm" variant="outline" onClick={reconnectNow}>
                Retry now
              </Button>
              {gaveUpReconnecting && (
                <Link href="/overview" className="text-[13px] underline-offset-4 hover:underline">
                  Overview
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Chat load/scroll UX: this inner pane, not the page, scrolls - a
            fixed-height viewport is what makes both loadEarlier's scroll-
            preservation math and the stick-to-bottom auto-follow above
            well-defined (the same contained-scroll-pane shape every chat
            client uses, rather than the whole page growing forever). */}
        <div ref={scrollRef} onScroll={onTranscriptScroll} className="flex-1 overflow-y-auto">
          {hasEarlierMessages && (
            <div className="border-b border-border p-3 text-center">
              <button
                type="button"
                onClick={loadEarlier}
                className="text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Load earlier messages
              </button>
            </div>
          )}

          {status === "open" && displayMessages.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center px-6 py-16 text-center">
              <LiveBlobatar
                seed={agentSeed(org.slug, agentName)}
                size={128}
                pinned={awaitingReply ? thinking : undefined}
                className="mb-4"
              />
              <p className="mb-1 font-sans text-lg font-semibold">
                {agentDisplayName ?? agentName}
              </p>
              <p className="max-w-sm text-[13px] leading-relaxed text-muted-foreground">
                Tell it what the job is, in your own words. If you have not connected an LLM key,{" "}
                <a href="/onboarding" className="underline underline-offset-2">
                  add one
                </a>{" "}
                first.
              </p>
            </div>
          )}

          {/* BUBBLES, AND A SIDE EACH (23 Sep 2026). What was here was a stack
              of full-width rows separated by hairlines, each labelled in 11px
              uppercase mono with the literal role string - "assistant" - and
              the assistant's rows tinted. Nothing about it said
              "conversation", and the label said the model's word for itself
              rather than the agent's name.

              The agent's answer keeps a bubble but not a narrow one: an answer
              carries code fences and tables, so it is `w-fit` up to 80ch and
              its own <pre> scrolls inside it. */}
          <div className="flex flex-col gap-5 px-4 py-5 md:px-5">
            {windowedMessages.map((m) => {
              const text = m.parts
                .filter((p): p is { type: "text"; text?: string } => p.type === "text")
                .map((p) => p.text)
                .join("");
              if (m.role === "user") {
                // On a one-person team every message on this side is the
                // reader's own and a name over it is noise. On a real team -
                // or for the scheduler's synthetic prompt - it is the only
                // thing that says who spoke.
                const named =
                  teamMembers.length > 1 || m.metadata?.senderId === SCHEDULER_SENDER_ID;
                return (
                  <div key={m.id} className="flex flex-col items-end gap-1">
                    {named && (
                      <div className="flex items-center gap-1.5 pr-1 text-[11px] text-muted-foreground">
                        <LiveBlobatar seed={senderBlobSeed(m)} size={18} />
                        <span className="truncate">{senderLabel(m)}</span>
                      </div>
                    )}
                    <div className="max-w-[85%] rounded-lg rounded-br-xs bg-accent px-3.5 py-2.5 text-sm leading-relaxed text-white">
                      <ChatMarkdown text={text} />
                    </div>
                  </div>
                );
              }
              return (
                <div key={m.id} className="flex items-start gap-3">
                  {/* `thinking`, and the ambient idle with it, only on the
                      message being streamed: a finished answer whose face is
                      still pondering reads as an agent stuck on it. */}
                  <LiveBlobatar
                    seed={agentSeed(org.slug, agentName)}
                    size={34}
                    pinned={m === streamingMessage && awaitingReply ? thinking : undefined}
                  />
                  <div className="min-w-0 flex-1">
                    {text.trim() && (
                      <div className="w-fit max-w-full rounded-lg rounded-bl-xs border border-border bg-sunken px-3.5 py-2.5 text-sm leading-relaxed lg:max-w-[80ch]">
                        <ChatMarkdown text={text} />
                      </div>
                    )}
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
                            onError={sendText}
                          />
                        );
                      }
                      return null;
                    })}
                    {/* Makes a turn that included a memory write (the
                        framework's own set_context tool) visible in the
                        finished transcript. One indicator per message, not one
                        per tool call: the model can call set_context more than
                        once in a single turn. */}
                    {m.parts.some(
                      (p) => p.type === "tool-set_context" && p.state === "output-available",
                    ) && (
                      <p className="mt-2 block w-fit rounded-md border border-border bg-sunken px-2 py-1 text-[12px] text-muted-foreground">
                        Updated memory
                      </p>
                    )}
                  </div>
                </div>
              );
            })}

            {/* THE WORK, IN SEQUENCE. One block for the whole turn rather than
                a line inside each message: the steps belong to the turn, not
                to whichever chunk happened to arrive first, and keeping them
                in one place is what lets the trail stay on screen after the
                answer lands instead of being wiped by it. */}
            {(awaitingReply || (steps.length > 0 && displayMessages.length > 0)) && (
              <div className="flex items-start gap-3">
                <LiveBlobatar
                  seed={agentSeed(org.slug, agentName)}
                  size={34}
                  pinned={awaitingReply ? thinking : undefined}
                  className={awaitingReply ? undefined : "opacity-50"}
                />
                <div className="min-w-0 flex-1 pt-1.5">
                  <TurnSteps
                    steps={steps}
                    working={awaitingReply}
                    stage={stage}
                    turnStartedAt={turnStartedAt}
                    now={nowTick}
                  />
                  {/* Long turns are real (a cold DO, a slow provider, a tool
                      round-trip), and the honest thing is to say so rather
                      than let the person conclude it has hung. */}
                  {awaitingReply && turnStartedAt !== null && nowTick - turnStartedAt > 30_000 && (
                    <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground/80">
                      Still working — long tool calls and cold starts can take a minute.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* A failed turn used to leave the transcript looking untouched.
                Rendered in the scroll flow, after the last message, so it
                reads as the answer to what was just sent. */}
            {turnError && (
              <div className="rounded-lg border border-err-line bg-err-soft px-4 py-3">
                <p className="text-sm leading-relaxed text-err">{turnError}</p>
                <button
                  type="button"
                  onClick={() => setTurnError(null)}
                  className="mt-2 text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* ONE FIELD, NOT A ROW OF CONTROLS. The same composer the customer's
          chat settled on: type in the middle, send as a round button on the
          right that lights up when there is something to send. Enter sends,
          Shift+Enter is a newline - this was a one-line <input> that could not
          hold a second paragraph at all. */}
      <form
        onSubmit={send}
        className={cn(
          "flex items-end gap-1.5 rounded-lg border border-border-strong bg-card p-1.5",
          "transition-colors focus-within:border-foreground",
        )}
      >
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onComposerKeyDown}
          rows={1}
          autoComplete="off"
          // Empty-state chat copy offers a couple of example jobs as
          // placeholder text only - never a second selectable canned template.
          // Once a conversation exists the generic placeholder is enough.
          placeholder={
            displayMessages.length === 0
              ? `e.g. "Watch our Sentry project and summarize new issues every morning"`
              : `Message ${agentDisplayName ?? agentName}…`
          }
          aria-label={`Message ${agentDisplayName ?? agentName}`}
          className={cn(
            "min-h-[36px] flex-1 resize-none bg-transparent px-2 py-2",
            "font-sans text-sm leading-relaxed text-foreground placeholder:text-muted-foreground",
            "outline-none",
          )}
        />
        {/* Never disabled on a closed socket: sendText() reconnects first, so
            disabling here would be a dead end needing a page reload. */}
        <button
          type="submit"
          disabled={!input.trim()}
          aria-label="Send"
          title="Send"
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors",
            "bg-foreground text-background hover:opacity-90",
            "disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground",
          )}
        >
          <ArrowUp className="h-4 w-4" aria-hidden />
        </button>
      </form>
      <p className="mt-2.5 text-center text-[11px] leading-relaxed text-muted-foreground">
        Enter to send, Shift + Enter for a new line
      </p>
      </div>
    </AppShell>
  );
}
