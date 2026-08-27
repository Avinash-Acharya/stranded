"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { readUIMessageStream, type UIMessageChunk } from "ai";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { ProposeConfigCard, type ProposedConfig } from "@/components/app/propose-config-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Model replies come back as markdown (headings, lists, code, tables) - this
// maps it onto the site's mono, hard-edged "Modern-Brutalist" look instead
// of pulling in @tailwindcss/typography's own opinions. react-markdown never
// uses dangerouslySetInnerHTML (renders to real React elements), so this
// stays safe even though the source text is model output, not our own copy.
const MARKDOWN_COMPONENTS: Components = {
  p: ({ children }) => <p className="mb-2 leading-relaxed last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-bold">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => <ul className="mb-2 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>,
  ol: ({ children }) => <ol className="mb-2 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">
      {children}
    </a>
  ),
  h1: ({ children }) => (
    <h1 className="mb-2 mt-3 font-sans text-base font-bold uppercase tracking-tight first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mb-2 mt-3 font-sans text-sm font-bold uppercase tracking-tight first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="mb-1 mt-2 font-sans text-sm font-bold uppercase tracking-tight first:mt-0">
      {children}
    </h3>
  ),
  blockquote: ({ children }) => (
    <blockquote className="mb-2 border-l-2 border-black/20 pl-3 text-gray-600 italic last:mb-0">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-3 border-black/10" />,
  code: ({ className, children }) =>
    // remark/rehype tag fenced-block code with a `language-*` class; inline
    // code has none - that's the one signal available here to tell them
    // apart (react-markdown gives inline vs. block code the same element
    // type).
    className ? (
      <code className={cn("font-mono text-[13px]", className)}>{children}</code>
    ) : (
      <code className="bg-black/5 px-1 py-0.5 font-mono text-[13px]">{children}</code>
    ),
  pre: ({ children }) => (
    <pre className="mb-2 overflow-x-auto border border-black/10 bg-black/[0.04] p-3 last:mb-0">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="mb-2 overflow-x-auto last:mb-0">
      <table className="border-collapse border border-black/10">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border border-black/10 px-2 py-1 text-left font-bold">{children}</th>
  ),
  td: ({ children }) => <td className="border border-black/10 px-2 py-1">{children}</td>,
};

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

  const agentDisplayName = agents.find((a) => a.name === agentName)?.displayName ?? null;

  // Navigates this tab into a specific agent's chat - always an explicit
  // `?agent=`, never bare `/chat`, even for the default agent: bare `/chat`
  // is what means "show the picker" now (see agentName's resolution above),
  // so collapsing back to it here would bounce a just-picked default agent
  // straight back to the picker instead of into its chat.
  function switchAgent(name: string) {
    router.push(`/chat?agent=${encodeURIComponent(name)}`);
  }

  useEffect(() => {
    // No connection at all until there's a real agent to talk to - either
    // resolution is still pending or the picker needs to be shown instead
    // (both are agentName === null, see its resolution above).
    if (!org || agentName === null) return;
    let cancelled = false;
    let ws: WebSocket | null = null;
    setStatus("connecting");
    setMessages([]);
    setPending(null);
    setAwaitingReply(false);
    setStreamingMessage(null);
    setStage(null);
    setVisibleCount(VISIBLE_MESSAGE_WINDOW);
    stickToBottomRef.current = true;
    activeStreamRef.current = null;

    (async () => {
      const res = await fetch(`/api/agent-token?agent=${encodeURIComponent(agentName)}`);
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
    })();

    return () => {
      cancelled = true;
      ws?.close();
    };
  }, [org, agentName]);

  function send(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || wsRef.current?.readyState !== WebSocket.OPEN) return;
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
    setStage(null);
    setInput("");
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

  // The real transcript wins once the DO reports it; `pending` and
  // `streamingMessage` only fill the gap until the first `cf_agent_chat_messages`
  // update after send() lands (see the WS message handler above, which clears
  // both).
  const displayMessages = [
    ...messages,
    ...(pending && !messages.some((m) => m.id === pending.id) ? [pending] : []),
    ...(streamingMessage ? [streamingMessage] : []),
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

  // Visible text only, ignoring tool-call parts - a turn whose only content
  // so far is a tool call (e.g. the framework's set_context) must still show
  // the waiting indicator below, not hide it the instant that first chunk
  // arrives with no text in it yet (the root cause of the "looks stalled"
  // bug - see stage's own comment above).
  const streamingText = (streamingMessage?.parts ?? [])
    .filter((p): p is { type: "text"; text?: string } => p.type === "text")
    .map((p) => p.text ?? "")
    .join("");
  const showWaitingIndicator = awaitingReply && !streamingText.trim();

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
        {!agentsLoaded && <p className="font-mono text-sm text-gray-500">Loading…</p>}
        {agentsLoaded && selectableAgents.length === 0 && (
          <Card className="p-8 text-center">
            <p className="mb-4 font-mono text-sm text-gray-500">
              No agents yet — set one up before starting a chat.
            </p>
            <Button onClick={() => router.push("/onboarding")}>Get started</Button>
          </Card>
        )}
        {agentsLoaded && selectableAgents.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {selectableAgents.map((a) => (
              <Card key={a.name} hover className="p-4">
                <button onClick={() => switchAgent(a.name)} className="w-full text-left">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <p className="font-sans text-sm font-bold">{a.displayName}</p>
                    {a.isPrimary && <Badge tone="neutral">Primary</Badge>}
                  </div>
                  <p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-gray-500">
                    {a.name}
                  </p>
                  <p className="font-mono text-xs text-gray-600">
                    {a.taskCount} {a.taskCount === 1 ? "task" : "tasks"}
                    {a.scheduleSummary ? ` · ${a.scheduleSummary}` : ""}
                  </p>
                </button>
              </Card>
            ))}
          </div>
        )}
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

      <Card className="mb-4 flex h-[65vh] flex-col overflow-hidden">
        {status === "open" && displayMessages.length === 0 && (
          <p className="p-6 font-mono text-sm text-gray-500">
            No messages yet — if you haven&apos;t connected an LLM key,{" "}
            <a href="/onboarding" className="underline">
              add one
            </a>{" "}
            first.
          </p>
        )}
        {status === "error" && (
          <p className="p-6 font-mono text-sm text-red-700">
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
            <div className="border-b border-black/10 p-3 text-center">
              <button
                type="button"
                onClick={loadEarlier}
                className="font-mono text-[11px] uppercase tracking-widest text-gray-500 underline-offset-4 hover:text-black hover:underline"
              >
                Load earlier messages
              </button>
            </div>
          )}
          <div className="divide-y divide-black/10">
            {windowedMessages.map((m) => (
              <div
                key={m.id}
                className={cn("px-5 py-4", m.role === "assistant" && "bg-black/[0.02]")}
              >
                <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-gray-500">
                  {m.role}
                </p>
                <div className="font-mono text-sm leading-relaxed">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
                    {m.parts
                      .filter((p): p is { type: "text"; text?: string } => p.type === "text")
                      .map((p) => p.text)
                      .join("")}
                  </ReactMarkdown>
                </div>
                {m.parts.map((p, i) => {
                  if (p.type === "tool-propose_config" && p.state === "output-available") {
                    return (
                      <ProposeConfigCard
                        key={p.toolCallId ?? i}
                        input={(p.output ?? p.input) as ProposedConfig}
                        currentAgentName={agentName}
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
                  <p className="mt-2 block w-fit border border-black/20 bg-black/[0.03] px-2 py-1 font-mono text-[10px] uppercase tracking-widest text-gray-600">
                    Updated memory
                  </p>
                )}
              </div>
            ))}
            {showWaitingIndicator && (
              <div className="px-5 py-4">
                <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-gray-500">
                  assistant
                </p>
                <p className="font-mono text-sm text-gray-400">{stage ?? "Thinking…"}</p>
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
