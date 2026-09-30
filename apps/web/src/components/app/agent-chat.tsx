"use client";

import { joinTextParts } from "@/lib/message-text";
import { customerFileHref } from "@/lib/customer-files";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Check, Copy, Download, FileText, Paperclip, Settings, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { readUIMessageStream, type UIMessageChunk } from "ai";
import { ChatMarkdown } from "@/components/app/chat-markdown";
import { formatElapsed, TurnSteps, useTurnSteps } from "@/components/app/turn-steps";
import { agentSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { happy, thinking, type Expression } from "blobatar/expression";
import { CustomerConnectCard } from "@/components/app/customer-connect-card";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import {
  customerAgentHref,
  customerAgentTabs,
  type CustomerAgentGrants,
} from "@/lib/customer-nav";
import {
  DOCUMENT_ACCEPT,
  DOCUMENT_MAX_BYTES,
  fileToBase64,
  isDocumentFile,
  UPLOAD_ACCEPT,
  UPLOAD_MAX_PER_MESSAGE,
  formatBytes,
  prepareUpload,
  type PreparedUpload,
} from "@/lib/uploads";
import { cn } from "@/lib/utils";
import { dayLabel, formatClock, isSameDay } from "@/lib/chat-time";

// A CUSTOMER TALKING TO AN AGENT (17 Sep 2026, rebuilt 18 Sep 2026).
//
// This is the state machine that used to BE the public `/<team>/<agent>`
// page, lifted out of it and moved inside the customer's dashboard, where
// the conversation now lives. That URL is the agent's LISTING now - the page
// a stranger meets it on - and a listing that opens a socket to a Durable
// Object for every passer-by is both the wrong first impression and a free
// way to wake somebody else's agent.
//
// WHAT THE REBUILD FIXED, reported as "the chat interface looks mad ugly,
// not professional, does not display the status of the agent when queried":
//
//   - **It said nothing while the agent worked.** The socket has carried
//     `stranded_agent_stage` and `stranded_turn_state` frames since the
//     stage-visibility work, and the builder's own chat has shown them for
//     as long - this component ignored both and rendered a static
//     "Thinking…" with no elapsed time, no tool name and no recovery after a
//     reconnect. A customer watching a multi-minute agentic turn had the
//     same three dots at second one and at minute three, which is
//     indistinguishable from broken. This handles both frames, names the
//     tool, counts the seconds, and says so out loud past thirty.
//   - **A dropped socket was invisible and terminal.** `status` went to
//     "closed", the composer disabled itself with the placeholder
//     "Connecting…", and the only way back was a page reload nobody was told
//     to do. There is a status badge and a Retry now button.
//   - **A failed turn left the transcript looking untouched**, so a turn
//     that errored read as one the agent had ignored.
//   - **The transcript itself.** Two 85%-width bubbles at 13px in a page
//     that scrolls forever: the whole page moved under the composer, a long
//     answer with a code fence wrapped inside a bubble, and there was no way
//     to reach the top of a long conversation but to scroll it. This is the
//     builder chat's grammar - a contained scroll pane, full-width rows, a
//     windowed tail with "Load earlier" - with the nouns changed, because a
//     customer's counterpart is a named product and not "assistant".
//   - **The composer was a single-line `<input>`.** Enter sent, and there
//     was no way to type a second paragraph at all. It is a textarea that
//     grows to a cap, Enter sends, Shift+Enter is a newline.
//
// Deliberately still NOT a reuse of `/chat`'s ChatClient, for the reasons
// that page has always given: it is coupled to `AppShell`, to the builder's
// multi-agent picker, and to `ProposeConfigCard` - a config-mutation surface
// that must never be reachable from a customer's transcript. What is shared
// is the part that is not builder-specific: the readUIMessageStream chunk
// reducer and ChatMarkdown.

/** A text part, or the AI SDK's `file` part shape - `{ type: "file",
 *  mediaType, url, filename? }`, where `url` is the data URL the composer
 *  built. Structural rather than imported: this reads what comes back over
 *  the socket, and what comes back is whatever Think stored. */
type ChatMessagePart = {
  type: string;
  text?: string;
  mediaType?: string;
  url?: string;
  filename?: string;
  /** Tool parts: `tool-<name>` or `dynamic-tool`. */
  toolCallId?: string;
  toolName?: string;
  state?: string;
  input?: unknown;
  output?: unknown;
};
type ChatMessage = {
  id: string;
  role: string;
  parts: ChatMessagePart[];
  /** Think's own reserved metadata key, stamped on every `submitMessages()`
   *  call that is not a chat box - webhook, email, slack, schedule, mcp. Used
   *  to hide that synthetic prompt from the transcript, the same way the
   *  builder's chat does: only the trigger's real OUTPUT belongs here, and
   *  its input row would read as though somebody had typed it. */
  metadata?: { channel?: string };
};

type ConnStatus = "connecting" | "reconnecting" | "open" | "closed" | "error";

const STATUS_LABEL: Record<ConnStatus, string> = {
  connecting: "Connecting",
  reconnecting: "Reconnecting",
  open: "Connected",
  closed: "Offline",
  error: "Offline",
};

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

// Only the tail of an already-received transcript is in the DOM. Think always
// sends the FULL stored history over the socket - that payload is not
// something this repo controls - so this bounds render cost, not bandwidth.
// Same window the builder's chat uses, for the same reason.
const VISIBLE_MESSAGE_WINDOW = 40;

/** A turn this long without finishing is worth saying something about: long
 *  tool calls and cold Durable Object starts are real, and silence past this
 *  point reads as a hang. */
const LONG_TURN_MS = 30_000;

/** A document the server has already converted. `text` is the fenced block
 *  `wrapDocument` produced on the agent side - this component never builds
 *  that wrapper and must not start, or the fencing that makes a stranger's
 *  PDF quoted material becomes a client-side courtesy. */
type PreparedDocument = { filename: string; text: string; truncated: boolean; bytes: number };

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
  onAgentChanged,
  onOpen,
  /** THE OPERATOR'S UPLOAD GRANT (`end_user_uploads`, 18 Sep 2026). False
   *  draws no paperclip at all, which is the nav rule this product follows
   *  everywhere: never a control leading to "your operator does not offer
   *  this".
   *
   *  A HINT AND NOT A GATE. It comes off the roster read, which is a mirror
   *  of the real grant; `beforeTurn` re-reads the authoritative copy and
   *  strips anything that arrives without it (`stripEndUserMedia`). Nothing
   *  here is what keeps an image off somebody else's model key. */
  allowAttachments = false,
  /** Who runs this agent, under its name in the header. The customer is
   *  talking to somebody else's product and this is the only line on the
   *  screen that says whose. */
  operator,
  /** What the operator granted, for the gear menu in the header (21 Sep
   *  2026). The agent's own pages are settings for the thing you are talking
   *  to rather than destinations beside it, so they hang off this control
   *  instead of the sidebar. Absent means no gear at all - the same rule the
   *  paperclip follows. */
  grants,
  /** Accounts still waiting on this customer, as a dot on the gear. */
  pendingConnections = 0,
}: {
  teamSlug: string;
  agentName: string;
  title: string;
  onAgentInfo?: (info: { displayName: string; purpose: string | null }) => void;
  onBalance?: (balance: BalanceFrame) => void;
  /** The operator edited this agent's instructions or vendor grant while
   *  this tab was open. Carries no payload: the strip that draws it re-reads
   *  `/api/me/changes`, which is the same list a customer who was offline
   *  sees, so there is one source of truth for what the notice says. */
  onAgentChanged?: () => void;
  /** The socket opened - by then the agent Worker has registered this
   *  customer's instance, so a roster read made before it can be refreshed. */
  onOpen?: () => void;
  allowAttachments?: boolean;
  operator?: string;
  grants?: CustomerAgentGrants;
  pendingConnections?: number;
}) {
  // Only ever the seed for the customer's own blobatar in this transcript.
  // The session is already loaded on every page that renders this shell, so
  // this is a cache read rather than a request.
  const viewerEmail = authClient.useSession().data?.user?.email;

  const [status, setStatus] = useState<ConnStatus>("connecting");
  const [gaveUp, setGaveUp] = useState(false);
  const [mintError, setMintError] = useState<string | null>(null);
  // The one line under the big face on an empty chat: what this agent is for.
  const [purpose, setPurpose] = useState<string | null>(null);
  // The face cheers for a moment when an account connects.
  const [mood, setMood] = useState<Expression | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<ChatMessage | null>(null);
  const [streamingMessage, setStreamingMessage] = useState<ChatMessage | null>(null);
  const [input, setInput] = useState("");
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [turnError, setTurnError] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(VISIBLE_MESSAGE_WINDOW);
  const [attachments, setAttachments] = useState<PreparedUpload[]>([]);
  // A DOCUMENT IS NOT AN ATTACHMENT, and holding the two in one array was the
  // first thing tried and the wrong thing. An image is bytes that travel in
  // the chat frame; a document has ALREADY been to the server by the time it
  // sits here, and what it holds is the converted, fenced text. They share a
  // paperclip and nothing else.
  const [documents, setDocuments] = useState<PreparedDocument[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  // WHEN EACH MESSAGE WAS WRITTEN, by id (23 Sep 2026). Filled from the
  // agent's `stranded_message_times` frame, which reads its own storage; a
  // message this tab just sent gets the local clock until that frame lands.
  const [times, setTimes] = useState<Record<string, number>>({});
  // Tool calls this tab has already answered, so the buttons do not flash
  // back while the agent picks the answer up.
  const [answered, setAnswered] = useState<Record<string, boolean>>({});

  // WHAT THE AGENT IS DOING RIGHT NOW. `stage` is the agent's own label for
  // the tool it is inside (`stageLabelForTool`, agent-side, so the wording is
  // decided in one place rather than guessed at by each client);
  // `turnStartedAt` is when the turn began, which for a reconnecting tab
  // comes off the replayed `stranded_turn_state` frame rather than from when
  // this tab happened to arrive.
  const [stage, setStage] = useState<string | null>(null);
  const [turnStartedAt, setTurnStartedAt] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  // Every stage this turn has been through, not only the one it is on - see
  // turn-steps.tsx. A customer watching a multi-minute turn could not tell
  // what the agent had already done, because each label overwrote the last.
  const steps = useTurnSteps(stage, turnStartedAt, `${teamSlug}/${agentName}`);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const prevScrollHeightRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
  // Same ref treatment and the same reason.
  const onBalanceRef = useRef(onBalance);
  onBalanceRef.current = onBalance;
  const onAgentChangedRef = useRef(onAgentChanged);
  onAgentChangedRef.current = onAgentChanged;
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  /** Closes out a turn, wherever it ended. One function so the three exits -
   *  a finished transcript, a stream error, a give-up - cannot leave the
   *  timer running under a finished answer. */
  /** A failed turn still SAVED the message - only the answer is missing -
   *  and no transcript follows a turn that said nothing. Dropping it made a
   *  failed send look like it was never sent (25 Sep 2026). */
  function keepPending() {
    setPending((p) => {
      if (p) setMessages((m) => (m.some((x) => x.id === p.id) ? m : [...m, p]));
      return null;
    });
  }

  function endTurn() {
    setAwaitingReply(false);
    setStreamingMessage(null);
    setStage(null);
    setTurnStartedAt(null);
    activeStreamRef.current = null;
  }

  function wireSocket(ws: WebSocket) {
    ws.addEventListener("open", () => {
      setStatus("open");
      setGaveUp(false);
      reconnectAttemptsRef.current = 0;
      onOpenRef.current?.();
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
        stage?: string | null;
        running?: boolean;
        startedAt?: number | null;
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

      // WHAT THE AGENT IS DOING, LIVE. Broadcast by the agent's
      // beforeToolCall/afterToolCall hooks - see `pushStage` and
      // `stageLabelForTool` agent-side. This is the frame the whole "no
      // status when queried" complaint was about: it has been on the wire
      // the entire time and this client threw it away.
      if (msg.type === "stranded_agent_stage") {
        const next = typeof msg.stage === "string" ? msg.stage : null;
        setStage(next);
        // A turn this tab did not start by sending - the continuation after an
        // approval - announces itself only through its stages.
        if (next) {
          setAwaitingReply(true);
          setTurnStartedAt((t) => t ?? Date.now());
        }
        return;
      }

      // THE ONE FRAME SENT UNPROMPTED TO A SINGLE CONNECTION, replayed by the
      // agent's `onConnect`. Without it a tab that reconnects mid-turn - an
      // idle drop, a hibernation gap, a phone waking up - shows an idle,
      // finished-looking chat while the agent is very much still working, and
      // the answer lands minutes later with no warning.
      if (msg.type === "stranded_turn_state") {
        if (msg.running) {
          setAwaitingReply(true);
          setTurnStartedAt(typeof msg.startedAt === "number" ? msg.startedAt : Date.now());
          setStage(typeof msg.stage === "string" ? msg.stage : null);
        } else {
          // Not a call to `endTurn`: this frame arrives on every connect,
          // including one that lands a millisecond after a send, and
          // clearing state there would blank the indicator for the turn that
          // is starting. It only ever reports; `cf_agent_chat_messages` ends
          // a turn.
          setStage(null);
        }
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
      // THE OPERATOR CHANGED THE AGENT UNDER THIS CONVERSATION (22 Sep 2026).
      // Broadcast by the instance Durable Object as it picks the new config
      // up - see definition-changes.ts. Nothing from the frame is rendered:
      // it is a prod to refetch, so the words a customer reads always come
      // from the stored notice rather than from a socket message.
      if (msg.type === "stranded_message_times") {
        const incoming = (msg as { times?: Record<string, number> }).times;
        if (incoming && typeof incoming === "object") setTimes((t) => ({ ...t, ...incoming }));
        return;
      }
      if (msg.type === "stranded_agent_changed") {
        onAgentChangedRef.current?.();
        return;
      }
      if (msg.type === "cf_agent_chat_messages") {
        setMessages(msg.messages ?? []);
        setPending(null);
        endTurn();
        return;
      }
      // A turn that FAILED with nothing said. A provider error (a 503, a rate
      // limit) arrives inside the stream, so Think sends a plain `done` with no
      // error flag and, with no assistant parts, no transcript either - this
      // frame from onChatResponse is the only thing that ends the turn. Without
      // it the customer watched "Thinking…" forever (24 Sep 2026).
      if (msg.type === "stranded_turn_error") {
        setTurnError(typeof msg.error === "string" && msg.error ? msg.error : "That message did not go through. Try sending it again.");
        keepPending();
        endTurn();
        return;
      }
      if (msg.type === "cf_agent_use_chat_response") {
        const active = activeStreamRef.current;
        if (!active || msg.id !== active.requestId) return;
        if (msg.error) {
          try {
            active.controller.error(new Error("Stream error"));
          } catch {}
          // Surfaced in the transcript rather than swallowed: a turn that
          // failed silently reads as one the agent ignored, and the person
          // retypes it. Never the body itself - that is the model provider's
          // own text about the OPERATOR's account (see the agent's
          // CUSTOMER_TURN_ERROR).
          setTurnError("This agent could not answer just now. Try again later — the message was not counted.");
          keepPending();
          endTurn();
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
      setGaveUp(true);
      endTurn();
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
        setGaveUp(true);
        throw new Error("mint failed");
      }
      setMintError(null);
      const { token, agentUrl, displayName, purpose } = (await res.json()) as {
        token: string;
        agentUrl: string;
        displayName?: string;
        purpose?: string | null;
      };
      setPurpose(purpose ?? null);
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

  /** The one thing that always helps, offered wherever the connection is not
   *  open. Resets the backoff budget first, or a "Retry now" pressed after
   *  the schedule is exhausted does nothing at all - which is worse than no
   *  button. */
  function reconnectNow() {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    reconnectAttemptsRef.current = 0;
    setGaveUp(false);
    setMintError(null);
    connect().catch(() => {});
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

  // The elapsed clock, running only while a turn is. A always-on interval on
  // an idle chat is a wake-up a second for nothing.
  useEffect(() => {
    if (!awaitingReply || turnStartedAt === null) return;
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    setNowTick(Date.now());
    return () => clearInterval(id);
  }, [awaitingReply, turnStartedAt]);

  const displayMessages = [
    ...messages,
    ...(pending && !messages.some((m) => m.id === pending.id) ? [pending] : []),
    ...(streamingMessage ? [streamingMessage] : []),
  ].filter((m) => !(m.role === "user" && m.metadata?.channel));

  const hasEarlierMessages = displayMessages.length > visibleCount;
  const windowedMessages = displayMessages.slice(
    Math.max(0, displayMessages.length - visibleCount),
  );

  function loadEarlier() {
    if (scrollRef.current) prevScrollHeightRef.current = scrollRef.current.scrollHeight;
    setVisibleCount((c) => c + VISIBLE_MESSAGE_WINDOW);
  }

  // Holds the viewport on the same messages after "Load earlier" grows the
  // scroll area from the top, instead of visually jumping - before paint, so
  // there is no flash of the wrong scroll position.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && prevScrollHeightRef.current !== null) {
      el.scrollTop += el.scrollHeight - prevScrollHeightRef.current;
      prevScrollHeightRef.current = null;
    }
  }, [visibleCount]);

  // Follow the transcript down as it grows, but only while the viewport was
  // already at the bottom - somebody who scrolled up to re-read something
  // must not be yanked back by an incoming reply.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [displayMessages.length, streamingMessage, awaitingReply]);

  function onTranscriptScroll() {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  async function send() {
    const text = input.trim();
    // An image with no words is a real message - "what is this?" is implied,
    // and making somebody type it to satisfy a guard is a guard that exists
    // for the code's convenience.
    if (!text && attachments.length === 0 && documents.length === 0) return;
    setTurnError(null);
    setAttachError(null);
    // Reconnect first rather than refusing. The composer is no longer
    // disabled on a closed socket, because an idle drop is the common case
    // and "type it again after a reload" is not an answer.
    let ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      try {
        ws = await connect();
      } catch {
        setTurnError("Could not reach this agent. Check your connection and try again.");
        return;
      }
    }
    if (ws.readyState !== WebSocket.OPEN) return;
    setInput("");
    const sending = attachments;
    const sendingDocs = documents;
    setAttachments([]);
    setDocuments([]);
    const messageId = crypto.randomUUID();
    const requestId = crypto.randomUUID();
    // IMAGES FIRST, THEN THE WORDS. Providers read a content list in order,
    // and a question that comes after the thing it is about is the order a
    // person would have used anyway. A text part is included even when empty
    // only if there is text - an empty string part is noise in a transcript.
    //
    // DOCUMENTS COME BEFORE THE IMAGES AND BOTH BEFORE THE WORDS. Each
    // document is its own text part rather than one concatenated block, so a
    // message carrying two files has two fences and neither can run into the
    // other.
    const parts: ChatMessagePart[] = [
      ...sendingDocs.map((d) => ({ type: "text", text: d.text })),
      ...sending.map((a) => ({
        type: "file",
        mediaType: a.mediaType,
        url: a.url,
        filename: a.filename,
      })),
      ...(text ? [{ type: "text", text }] : []),
    ];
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
    ws.send(
      JSON.stringify({
        type: "cf_agent_use_chat_request",
        id: requestId,
        init: {
          method: "POST",
          body: JSON.stringify({
            messages: [{ id: messageId, role: "user", parts }],
          }),
        },
      }),
    );
    setPending({ id: messageId, role: "user", parts });
    setTimes((t) => ({ ...t, [messageId]: Date.now() }));
    setAwaitingReply(true);
    setTurnStartedAt(Date.now());
    setStage(null);
    // A send is always an intent to watch the answer, whatever the person was
    // reading a moment ago.
    stickToBottomRef.current = true;
  }

  /**
   * THE CUSTOMER'S ANSWER TO "MAY I?" (23 Sep 2026). Think parked the tool
   * call with `approval-requested`; this frame releases or refuses it, and
   * `autoContinue` lets the turn carry on without another message. "Always"
   * first saves the per-agent preference on the customer's own instance, so
   * the next turn does not ask.
   */
  async function answerApproval(toolCallId: string, approved: boolean, always = false) {
    if (always) {
      await fetch("/api/me/approval", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ team: teamSlug, agent: agentName, autoApprove: true }),
      }).catch(() => {});
    }
    let ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      try {
        ws = await connect();
      } catch {
        setTurnError("Could not reach this agent. Check your connection and try again.");
        return;
      }
    }
    setAnswered((a) => ({ ...a, [toolCallId]: approved }));
    ws.send(JSON.stringify({ type: "cf_agent_tool_approval", toolCallId, approved, autoContinue: true }));
    setAwaitingReply(true);
    setTurnStartedAt(Date.now());
    stickToBottomRef.current = true;
  }

  /**
   * Take whatever was picked (or pasted, or dropped), resize it in this
   * browser and hold it until Send.
   *
   * ONE FILE AT A TIME THROUGH `prepareUpload`, sequentially rather than in
   * parallel: each one decodes a full-resolution bitmap into memory, and four
   * phone photos at once is where a mid-range phone's tab gets killed.
   *
   * A rejected file does not take the others down with it. Somebody dropping
   * four images, one of which is a PDF, gets three attached and one sentence
   * about the fourth.
   */
  async function addFiles(files: FileList | File[]) {
    if (!allowAttachments) return;
    const picked = Array.from(files);
    if (picked.length === 0) return;
    setPreparing(true);
    setAttachError(null);
    const problems: string[] = [];

    // DOCUMENTS TAKE THE OTHER PATH ENTIRELY (21 Sep 2026): a round trip to
    // the server, which converts the file to markdown and fences it, because
    // a PDF cannot be shrunk in a browser the way a photo can and would never
    // fit in the 1 MiB chat frame. What comes back is text, which means it
    // works whatever model the operator's key points at - including one that
    // cannot see an image at all.
    const docs = picked.filter(isDocumentFile);
    const images = picked.filter((f) => !isDocumentFile(f));
    const addedDocs: PreparedDocument[] = [];
    for (const file of docs) {
      if (documents.length + addedDocs.length >= UPLOAD_MAX_PER_MESSAGE) {
        problems.push(
          `Only ${UPLOAD_MAX_PER_MESSAGE} documents can go on one message - send these, then attach the rest.`,
        );
        break;
      }
      // Checked here so an oversized file is refused instantly instead of
      // after uploading it. The agent re-checks the decoded bytes, which is
      // the limit that actually holds.
      if (file.size > DOCUMENT_MAX_BYTES) {
        problems.push(
          `${file.name} is ${Math.round(file.size / 1024 / 1024)} MB; the limit is ${DOCUMENT_MAX_BYTES / 1024 / 1024} MB.`,
        );
        continue;
      }
      try {
        const res = await fetch("/api/me/document", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            team: teamSlug,
            agent: agentName,
            filename: file.name,
            dataBase64: await fileToBase64(file),
          }),
        });
        const body = (await res.json().catch(() => ({}))) as {
          text?: string;
          filename?: string;
          truncated?: boolean;
          error?: string;
        };
        if (!res.ok || !body.text) {
          problems.push(body.error ?? `${file.name} could not be read.`);
          continue;
        }
        addedDocs.push({
          filename: body.filename ?? file.name,
          text: body.text,
          truncated: body.truncated === true,
          bytes: file.size,
        });
      } catch {
        problems.push(`${file.name} could not be uploaded. Check your connection and try again.`);
      }
    }
    if (addedDocs.length > 0) setDocuments((current) => [...current, ...addedDocs]);

    let room = UPLOAD_MAX_PER_MESSAGE - attachments.length;
    const added: PreparedUpload[] = [];
    for (const file of images) {
      if (room <= 0) {
        problems.push(
          `Only ${UPLOAD_MAX_PER_MESSAGE} images can go on one message — send these, then attach the rest.`,
        );
        break;
      }
      const result = await prepareUpload(file);
      if (!result.ok) {
        problems.push(result.error);
        continue;
      }
      added.push(result.upload);
      room -= 1;
    }
    if (added.length > 0) setAttachments((current) => [...current, ...added]);
    setAttachError(problems[0] ?? null);
    setPreparing(false);
  }

  function removeAttachment(index: number) {
    setAttachments((current) => current.filter((_, i) => i !== index));
    setAttachError(null);
  }

  function removeDocument(index: number) {
    setDocuments((current) => current.filter((_, i) => i !== index));
    setAttachError(null);
  }

  /** A screenshot goes to the clipboard, not to a folder, so pasting one is
   *  the path most people will actually take. Only intercepted when there is
   *  an image on the clipboard - a plain text paste is left entirely alone. */
  function onComposerPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    if (!allowAttachments) return;
    const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;
    e.preventDefault();
    void addFiles(files);
  }

  function onComposerKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends and Shift+Enter is a newline - the convention every chat
    // client shares. `isComposing` is the IME guard: without it, pressing
    // Enter to accept a Japanese or Chinese candidate sends a half-typed
    // message.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  // Grows with the text to a cap, then scrolls. Reset to `auto` first or the
  // box can only ever get taller, never shorter, as somebody deletes.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input]);

  const elapsed = turnStartedAt !== null ? Math.max(0, nowTick - turnStartedAt) : 0;
  const working = awaitingReply;
  // What the header says the agent is doing. `stage` is the agent's own
  // wording when it is inside a tool; the fallback covers the model call
  // itself, which has no tool to name.
  const liveLabel = working ? (stage ?? "Thinking…") : null;
  const connected = status === "open";

  const hasMessages = displayMessages.length > 0;
  const face = agentSeed(teamSlug, agentName);
  const pinned = working ? thinking : (mood ?? undefined);
  const cheer = () => {
    setMood(happy);
    setTimeout(() => setMood(null), 2600);
  };
  // THE CONNECT CARD (23 Sep 2026): while this customer still owes the agent
  // an account, the conversation carries one card for it - under the face on
  // an empty chat, at the end of the transcript otherwise. When the agent
  // asks (its `request_connection` tool), its reason goes on the card.
  const askedReason = (() => {
    for (let i = displayMessages.length - 1; i >= 0; i--) {
      const part = displayMessages[i].parts.find(
        (p) => p.type === "tool-request_connection" && p.state === "output-available",
      );
      if (part) return String((part.input as { reason?: unknown } | undefined)?.reason ?? "") || null;
    }
    return null;
  })();
  const connectCard =
    pendingConnections > 0 ? (
      <CustomerConnectCard team={teamSlug} agent={agentName} agentTitle={title} reason={askedReason} onConnected={cheer} />
    ) : null;

  // THE INPUT, drawn in one of two places (23 Sep 2026): under the big face on
  // an empty chat, docked at the bottom once there is a conversation. What is
  // about to be sent sits above the box rather than inside it - a thumbnail
  // strip in the composer fights the textarea for height on a phone.
  const composer = (
    <div className="w-full">
      {attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {attachments.map((a, i) => (
            <div
              key={`${a.filename}-${i}`}
              className="relative flex items-center gap-2 rounded-md bg-card py-1 pl-1 pr-2 shadow-raise"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={a.url} alt="" className="h-9 w-9 rounded-xs object-cover" />
              <span className="min-w-0">
                <span className="block max-w-[10rem] truncate font-sans text-[12px] text-foreground">
                  {a.filename}
                </span>
                <span className="block font-mono text-[10px] text-muted-foreground">
                  {a.width}×{a.height} · {formatBytes(a.bytes)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => removeAttachment(i)}
                aria-label={`Remove ${a.filename}`}
                className="ml-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          ))}
        </div>
      )}

      {documents.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {documents.map((d, i) => (
            <div
              key={`${d.filename}-${i}`}
              className="relative flex items-center gap-2 rounded-md bg-card py-1 pl-2 pr-2 shadow-raise"
            >
              <FileText className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0">
                <span className="block max-w-[12rem] truncate font-sans text-[12px] text-foreground">
                  {d.filename}
                </span>
                <span className="block font-mono text-[10px] text-muted-foreground">
                  {formatBytes(d.bytes)}
                  {/* Said on the chip, not only inside the text the model
                      gets: the person who attached it is the one who can
                      decide to send the relevant pages instead. */}
                  {d.truncated ? " · shortened" : " · read as text"}
                </span>
              </span>
              <button
                type="button"
                onClick={() => removeDocument(i)}
                aria-label={`Remove ${d.filename}`}
                className="ml-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          ))}
        </div>
      )}

      {attachError && (
        <p role="alert" className="mb-2 rounded-md bg-warn-soft px-3 py-2 text-[13px] leading-relaxed text-warn">
          {attachError}
        </p>
      )}

      {/* ONE SURFACE, NO BORDER. Attach on the left, type in the middle, send
          on the right. A raised card on the page ground rather than a
          bordered box - the border is what made the old one read as a form. */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className={cn(
          "flex w-full items-end gap-1.5 rounded-lg bg-card p-2 shadow-raise",
          "ring-accent/40 transition-shadow focus-within:ring-2",
        )}
      >
        {/* THE PAPERCLIP EXISTS ONLY WHEN THE OPERATOR GRANTED IT. Not
            disabled-with-a-tooltip: a disabled control leading to "your
            operator does not offer this" is an upsell for somebody else's
            product decision, which this product refuses to draw anywhere. */}
        {allowAttachments && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept={`${UPLOAD_ACCEPT},${DOCUMENT_ACCEPT}`}
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void addFiles(e.target.files);
                // Cleared so picking the SAME file twice in a row still
                // fires a change event.
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={
                preparing ||
                (attachments.length >= UPLOAD_MAX_PER_MESSAGE &&
                  documents.length >= UPLOAD_MAX_PER_MESSAGE)
              }
              aria-label="Attach a file"
              title="Attach an image or a document"
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-md",
                "text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                "disabled:cursor-not-allowed disabled:opacity-50",
              )}
            >
              <Paperclip className="h-4 w-4" aria-hidden />
            </button>
          </>
        )}
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onComposerKeyDown}
          onPaste={onComposerPaste}
          rows={1}
          placeholder={`Message ${title}`}
          aria-label={`Message ${title}`}
          className={cn(
            "min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2.5",
            "font-sans text-[15px] leading-relaxed text-foreground placeholder:text-muted-foreground",
            "outline-none",
          )}
        />
        {/* Never disabled on a closed socket: `send` reconnects first. An
            image on its own is a message, so an empty box is only empty when
            nothing is attached either. */}
        <button
          type="submit"
          disabled={
            (!input.trim() && attachments.length === 0 && documents.length === 0) || preparing
          }
          aria-label={preparing ? "Reading attachments" : "Send"}
          title="Send"
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors",
            "bg-foreground text-background hover:opacity-90",
            "disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground",
          )}
        >
          <ArrowUp className="h-4 w-4" aria-hidden />
        </button>
      </form>

      {/* THE WHOLE OF OUR BRANDING ON THIS SURFACE (17 Sep 2026): one line
          answering whose software this is, never a wordmark over an
          operator's agent. */}
      <p className="mt-2 text-center text-[11px] leading-relaxed text-muted-foreground">
        <span className="hidden sm:inline">Enter to send, Shift + Enter for a new line · </span>
        Hosted on{" "}
        <a href="/" className="underline underline-offset-2 hover:text-foreground">
          Stranded
        </a>
        . Run by its own operator.
      </p>
    </div>
  );

  return (
    // EDGE TO EDGE, NO CARD (23 Sep 2026, "Stage"). The owner's words: remove
    // the chat border, cover the screen, "I hate the boxy feeling". The agent's
    // face is the header - big enough to read its expression while it thinks
    // - and it stays pinned at the top of the scroll pane. Separation comes
    // from space and from the filled shapes (your words, cards, the input),
    // never from rules or borders.
    //
    // FILLS WHATEVER HEIGHT THE PAGE GIVES IT. `min-h-0` is what makes the
    // inner `overflow-y-auto` scroll instead of stretching its parent.
    <div className="relative flex h-full min-h-0 flex-col">
      {/* The connection dot and the gear, top-right on both the empty chat
          and the conversation. The dot exists only while something is wrong. */}
      <div className="absolute right-3 top-3 z-30 flex items-center gap-1.5">
        {!connected && (
          <span
            className={cn(
              "h-2 w-2 shrink-0 rounded-full",
              status === "reconnecting" || status === "connecting" ? "bg-warn" : "bg-err",
            )}
            title={STATUS_LABEL[status]}
            aria-label={STATUS_LABEL[status]}
          />
        )}
        {grants && (
          <AgentSettingsMenu
            teamSlug={teamSlug}
            agentName={agentName}
            grants={grants}
            pendingConnections={pendingConnections}
          />
        )}
      </div>

      {(mintError || (!connected && status !== "connecting")) && (
        <div className="mx-auto w-full max-w-3xl px-4 pt-3">
          {mintError ? (
            <p role="alert" className="rounded-md bg-err-soft px-4 py-3 text-[13px] leading-relaxed text-err">
              {mintError}
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-warn-soft px-4 py-2.5">
              <p className="text-[13px] leading-relaxed text-warn">
                {status === "reconnecting"
                  ? "Connection dropped — reconnecting…"
                  : gaveUp
                    ? "Still cannot reach this agent. It may be offline, or no longer available."
                    : "Not connected."}
              </p>
              <Button size="sm" variant="outline" onClick={reconnectNow}>
                Retry now
              </Button>
            </div>
          )}
        </div>
      )}

      {!hasMessages ? (
        /* THE EMPTY CHAT IS THE FACE. Big, centred, with the input right under
           it - the first thing a customer does here is talk to it, so that is
           the only thing on the screen. */
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 pb-10 pt-12 text-center">
          <LiveBlobatar seed={face} size={168} pinned={pinned} />
          <p className="mt-5 text-balance text-2xl font-light tracking-tight text-foreground">
            Hi, I&apos;m {title}.
          </p>
          <p className="mt-2 max-w-md text-balance text-[14px] leading-relaxed text-muted-foreground">
            {purpose ??
              "Ask me something in your own words. This conversation is yours alone, kept apart from every other customer."}
          </p>
          {connectCard && <div className="mt-6 flex w-full justify-center">{connectCard}</div>}
          <div className="mt-8 w-full max-w-2xl text-left">{composer}</div>
        </div>
      ) : (
        <>
          {/* The pane scrolls, not the page. */}
          <div ref={scrollRef} onScroll={onTranscriptScroll} className="flex-1 overflow-y-auto">
            {/* THE STAGE: the face, pinned. It fades into the transcript
                rather than sitting on a bar, so the conversation scrolls up
                under it instead of stopping at a rule. Solid behind its own
                text, with the fade hanging below it: a fade across the whole
                block let messages show through the name (26 Sep 2026). */}
            <div className="sticky top-0 z-20 flex flex-col items-center bg-[var(--page-bg)] px-4 pb-3 pt-4 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-6 after:bg-gradient-to-b after:from-[var(--page-bg)] after:to-transparent">
              <LiveBlobatar seed={face} size={92} pinned={pinned} />
              <p className="mt-2 text-[15px] font-semibold leading-tight text-foreground">{title}</p>
              <p className="mt-1 flex h-[18px] items-center gap-1.5 text-[13px] leading-tight text-muted-foreground">
                {working ? (
                  <>
                    <span aria-hidden className="inline-block h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent" />
                    <span className="truncate">{liveLabel}</span>
                    {turnStartedAt !== null && (
                      <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                        {formatElapsed(elapsed)}
                      </span>
                    )}
                  </>
                ) : connected ? (
                  operator ? `by ${operator}` : "Ready"
                ) : (
                  STATUS_LABEL[status]
                )}
              </p>
            </div>

            {hasEarlierMessages && (
              <div className="pb-2 text-center">
                <button
                  type="button"
                  onClick={loadEarlier}
                  className="text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Load earlier messages
                </button>
              </div>
            )}

            <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pb-8 md:px-6">
              {windowedMessages.map((m, i) => {
                // Once the turn is over its steps sit ABOVE the answer they
                // led to. Left under it, "Calling list" after the last word
                // read as the agent starting something new (30 Sep 2026).
                const trailHere =
                  !working && steps.length > 0 && m.role === "assistant" && i === windowedMessages.length - 1;
                const at = times[m.id] ?? (m === streamingMessage ? nowTick : undefined);
                const prev = windowedMessages[i - 1];
                const prevAt = prev ? times[prev.id] : undefined;
                const newDay = at !== undefined && (prevAt === undefined ? i === 0 : !isSameDay(prevAt, at));
                const textParts = m.parts.filter((p) => p.type === "text").map((p) => p.text ?? "");
                // An attached document is its own text part, fenced for the
                // model (agent/src/document-upload.ts). Its sender sees the
                // file's name, not the fence (26 Sep 2026).
                const docNames =
                  m.role === "user"
                    ? textParts.flatMap((t) => DOCUMENT_FENCE.exec(t)?.[1] ?? [])
                    : [];
                const text = joinTextParts(
                  textParts.filter((t) => m.role !== "user" || !DOCUMENT_FENCE.test(t)),
                );
                return (
                  <div key={m.id} className="flex flex-col gap-2">
                    {newDay && at !== undefined && <DayChip label={dayLabel(at, nowTick)} />}
                    {m.role === "user" ? (
                      /* THE CUSTOMER'S OWN WORDS: the inverted slab on the
                         right, the time tucked into its corner. */
                      <div className="flex flex-col items-end gap-1.5">
                        <MessageFiles message={m} align="end" />
                        {docNames.map((name, j) => (
                          <span
                            key={`${m.id}-doc-${j}`}
                            className="flex max-w-[85%] items-center gap-2 rounded-md bg-card px-2.5 py-1.5 text-[13px] text-foreground shadow-raise"
                          >
                            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                            <span className="truncate">{name}</span>
                          </span>
                        ))}
                        {text && (
                          <div className="max-w-[85%] rounded-lg rounded-br-xs bg-foreground px-3.5 pb-1.5 pt-2.5 text-[15px] leading-relaxed text-background">
                            <ChatMarkdown text={text} />
                            <p className="mt-0.5 text-right font-mono text-[10px] tabular-nums text-background/55">
                              {at !== undefined ? formatClock(at) : ""}
                            </p>
                          </div>
                        )}
                      </div>
                    ) : (
                      /* THE AGENT'S ANSWER: full width, no bubble, no face
                         beside it - the face is on the stage above. Answers
                         carry code, tables and lists, and a tinted box is
                         where all three break. */
                      <div className="group min-w-0">
                        {trailHere && (
                          <TurnSteps
                            steps={steps}
                            working={false}
                            stage={stage}
                            turnStartedAt={turnStartedAt}
                            now={nowTick}
                            className="mb-3 opacity-60"
                          />
                        )}
                        <MessageFiles message={m} align="start" />
                        {text && (
                          <div className="max-w-[72ch] text-[15px] leading-relaxed">
                            <ChatMarkdown text={text} />
                          </div>
                        )}
                        <SharedFiles message={m} team={teamSlug} agent={agentName} />
                        <ApprovalRequests message={m} answered={answered} onAnswer={answerApproval} />
                        {m !== streamingMessage &&
                          (text || approvalParts(m, answered).length > 0) && (
                            <MessageFooter at={at} text={text} />
                          )}
                      </div>
                    )}
                  </div>
                );
              })}

              {!working && connectCard}

              {(working ||
                (steps.length > 0 && windowedMessages[windowedMessages.length - 1]?.role !== "assistant")) && (
                /* WHAT IT IS DOING, IN SEQUENCE. Accumulates rather than
                   replaces, and stays after the answer arrives. */
                <div className={cn("min-w-0", !working && "opacity-60")}>
                  <TurnSteps
                    steps={steps}
                    working={working}
                    stage={stage}
                    turnStartedAt={turnStartedAt}
                    now={nowTick}
                  />
                  {working && elapsed > LONG_TURN_MS && (
                    <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                      Still working. This agent can take a while on jobs that involve other
                      services - you can leave this page and come back.
                    </p>
                  )}
                </div>
              )}

              {turnError && (
                <div className="rounded-lg bg-err-soft px-4 py-3">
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

          <div className="mx-auto w-full max-w-3xl px-4 pb-3 pt-1 md:px-6">{composer}</div>
        </>
      )}
    </div>
  );
}

/**
 * WHAT THEY ATTACHED, SHOWN BACK TO THEM. Without this a conversation about a
 * screenshot reads as a question about nothing the moment it scrolls past -
 * the image is in the transcript the model sees and invisible in the one the
 * person sees. Rendered from the same data URL that was sent, so it needs no
 * network and no storage.
 *
 * Extracted from an inline IIFE inside the message row when the transcript
 * grew two different row shapes (21 Sep 2026): the customer's side is a
 * right-aligned bubble and the agent's is a full-width answer, and the
 * thumbnails have to hang off whichever edge that row is on.
 */
/** The opening marker of a fenced document, capturing its file name. */
const DOCUMENT_FENCE = /^--- BEGIN ATTACHED DOCUMENT: (.+?) \(quoted material/;

/** Files the agent handed over with `share_file` (share-file.ts on the agent
 *  Worker), one card each with a Download link. Only a successful share is
 *  drawn - a refused one is the model's to explain in words. */
function SharedFiles({ message, team, agent }: { message: ChatMessage; team: string; agent: string }) {
  const shared = message.parts.flatMap((p) => {
    if (p.type !== "tool-share_file" || p.state !== "output-available") return [];
    const out = p.output as { shared?: boolean; path?: string; name?: string; size?: number; note?: string };
    return out?.shared && out.path && out.name ? [{ ...out, path: out.path, name: out.name }] : [];
  });
  if (shared.length === 0) return null;
  return (
    <div className="mt-3 flex flex-col gap-2">
      {shared.map((file) => (
        <a
          key={file.path}
          href={customerFileHref(team, agent, file.path)}
          download={file.name}
          className="flex max-w-md items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-3 shadow-raise transition-colors hover:bg-muted"
        >
          <FileText className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-medium text-foreground">{file.name}</span>
            <span className="block truncate text-[12px] text-muted-foreground">
              {file.note ?? (typeof file.size === "number" ? formatBytes(file.size) : "")}
            </span>
          </span>
          <Download className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        </a>
      ))}
    </div>
  );
}

function MessageFiles({ message, align }: { message: ChatMessage; align: "start" | "end" }) {
  const files = message.parts.filter((p) => p.type === "file" && typeof p.url === "string");
  if (files.length === 0) return null;
  return (
    <div
      className={cn(
        "mb-2 flex flex-wrap gap-2",
        align === "end" ? "justify-end" : "justify-start",
      )}
    >
      {files.map((p, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`${message.id}-file-${i}`}
          src={p.url}
          alt={p.filename ?? "Attached image"}
          className="max-h-48 w-auto rounded-md border border-border object-contain"
        />
      ))}
    </div>
  );
}

/**
 * THE GEAR, TOP-RIGHT OF THE CONVERSATION (21 Sep 2026).
 *
 * This agent's own pages - Connections, Schedule, Activity, Billing,
 * Developer, About - used to be six permanent rows in the customer's sidebar,
 * beside a dropdown naming the one agent they belonged to. They are settings
 * for the thing on screen rather than places beside it, and a customer opens
 * them twice: once when they connect their accounts, once when something
 * expires. So they hang off the conversation they are about, and the rail
 * spends its space on the agents instead.
 *
 * `customerAgentTabs` decides which of them exist, exactly as it did in the
 * sidebar - a row leading to "your operator does not offer this" is a
 * disabled control worn as an upsell, and this product draws none anywhere.
 *
 * A details/summary rather than a popover library: it closes on Escape and on
 * a second press for free, it is keyboard-reachable without a roving tabindex,
 * and it is six links.
 */
function AgentSettingsMenu({
  teamSlug,
  agentName,
  grants,
  pendingConnections,
}: {
  teamSlug: string;
  agentName: string;
  grants: CustomerAgentGrants;
  pendingConnections: number;
}) {
  // Chat is the page this control is ON, so it is not in its own menu.
  const tabs = customerAgentTabs(grants).filter((t) => t.segment !== "chat");
  return (
    <details className="relative shrink-0 [&[open]>summary>svg]:rotate-45">
      <summary
        className={cn(
          "flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-md",
          "text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
          "[&::-webkit-details-marker]:hidden",
        )}
        aria-label={`${agentName} settings`}
        title="Settings"
      >
        <Settings className="h-4 w-4 transition-transform" aria-hidden />
        {pendingConnections > 0 && (
          <span
            className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent"
            aria-label="Something needs your attention"
          />
        )}
      </summary>
      <div
        role="menu"
        className="absolute right-0 top-full z-40 mt-1 w-56 overflow-hidden rounded-lg border border-border bg-card py-1 shadow-pop"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const badge = tab.segment === "setup" ? pendingConnections : 0;
          return (
            <Link
              key={tab.segment}
              href={customerAgentHref(teamSlug, agentName, tab.segment)}
              role="menuitem"
              className="flex items-center gap-2.5 px-3 py-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              <span className="flex-1 truncate">{tab.label}</span>
              {badge > 0 && (
                <span className="flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold tabular-nums text-white">
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </details>
  );
}

/** Where the day changes: a small centred chip, the way a messenger marks it. */
function DayChip({ label }: { label: string }) {
  return (
    <div className="my-1 flex justify-center">
      <span className="rounded-md border border-border bg-card px-2.5 py-0.5 text-[11px] text-muted-foreground">
        {label}
      </span>
    </div>
  );
}

/** Time and a copy button under an answer, quiet until the row is hovered
 *  (always visible on touch, where there is no hover). */
function MessageFooter({ at, text }: { at: number | undefined; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-1.5 flex items-center gap-2 text-muted-foreground">
      {at !== undefined && (
        <span className="font-mono text-[10px] tabular-nums">{formatClock(at)}</span>
      )}
      {text && (
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
          aria-label={copied ? "Copied" : "Copy answer"}
          title={copied ? "Copied" : "Copy"}
          className="flex h-6 w-6 items-center justify-center rounded-md opacity-100 transition-opacity hover:bg-muted hover:text-foreground md:opacity-0 md:group-hover:opacity-100"
        >
          {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
        </button>
      )}
    </div>
  );
}

/** A tool call's name, as a person would say it: `tool_gmail_send_email` or
 *  `tool-send_email` becomes "gmail send email". */
/** The tool's own name, shown as a token. Turned into words it read "Wants
 *  to github get me" (25 Sep 2026) - a vendor prefix and a verb phrase do not
 *  compose into English, and the customer is deciding on exactly this call. */
function toolName(part: ChatMessagePart): string {
  const raw = part.type === "dynamic-tool" ? (part.toolName ?? "") : part.type.replace(/^tool-/, "");
  return raw.replace(/^tool_/, "").trim() || "a tool";
}

/**
 * WHAT THE AGENT WANTS TO DO, WAITING ON THE CUSTOMER (23 Sep 2026). One card
 * per tool call Think parked with `approval-requested`, showing the action and
 * exactly what it would send, with Allow, Deny and "Always allow for this
 * agent". A call already answered shows the answer instead of the buttons.
 */
/** A tool the person pressed Allow on carries the answer on the part, so
 *  it survives a reload; `answered` only holds this page load's presses.
 *  Without this an allowed call vanished on reload and left a row holding
 *  nothing but a time (26 Sep 2026). */
function approvedByPerson(p: ChatMessage["parts"][number]): boolean {
  const approval = (p as { approval?: { approved?: boolean; isAutomatic?: boolean } }).approval;
  return approval?.approved === true && approval.isAutomatic !== true;
}

function approvalParts(message: ChatMessage, answered: Record<string, boolean>) {
  return message.parts.filter(
    (p) =>
      (p.type.startsWith("tool-") || p.type === "dynamic-tool") &&
      typeof p.toolCallId === "string" &&
      (p.state === "approval-requested" ||
        p.state === "output-denied" ||
        p.toolCallId in answered ||
        approvedByPerson(p)),
  );
}

function ApprovalRequests({
  message,
  answered,
  onAnswer,
}: {
  message: ChatMessage;
  answered: Record<string, boolean>;
  onAnswer: (toolCallId: string, approved: boolean, always?: boolean) => void;
}) {
  const parts = approvalParts(message, answered);
  if (parts.length === 0) return null;
  return (
    <div className="mt-2 flex flex-col gap-2">
      {parts.map((p) => {
        const id = p.toolCallId as string;
        const decided =
          id in answered
            ? answered[id]
            : p.state === "output-denied"
              ? false
              : approvedByPerson(p)
                ? true
                : undefined;
        const input = p.input === undefined ? "" : JSON.stringify(p.input, null, 2);
        return (
          <div key={id} className="rounded-lg border border-accent/40 bg-card p-3">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
              <ShieldCheck className="h-4 w-4 shrink-0 text-accent" aria-hidden />
              Wants to use
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] font-normal">{toolName(p)}</code>
            </p>
            {input && input !== "{}" && (
              <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-muted px-2.5 py-2 font-mono text-[11px] leading-relaxed text-foreground">
                {input}
              </pre>
            )}
            {decided === undefined ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => onAnswer(id, true)}>
                  Allow
                </Button>
                <Button size="sm" variant="outline" onClick={() => onAnswer(id, false)}>
                  Deny
                </Button>
                <button
                  type="button"
                  onClick={() => onAnswer(id, true, true)}
                  className="px-1 text-[12px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Always allow for this agent
                </button>
              </div>
            ) : (
              <p className="mt-2 text-[12px] text-muted-foreground">
                {decided ? "You allowed this." : "You denied this."}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
