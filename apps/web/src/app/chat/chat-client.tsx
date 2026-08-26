"use client";

import { useEffect, useRef, useState } from "react";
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
// Absent AND only one real agent exists, this still means that agent,
// same as before - existing single-agent bookmarks/links to plain /chat
// keep working unchanged. Absent with more than one agent now means the
// picker instead (see the agentName resolution below) - no chat interface
// or connection opens until a card is actually clicked, updated behavior
// from decision #19's original "always defaults to the primary" text.
const DEFAULT_AGENT_NAME = "agent_default";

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

  // The agent this tab actually connects to - null means "not yet", either
  // because the choice is still being resolved (agents haven't loaded) or
  // because it's genuinely ambiguous and the picker below needs to render
  // instead. An explicit `?agent=` always wins outright, without waiting on
  // the fetch above, since a direct link already states its own answer.
  const agentName: string | null =
    explicitAgentParam ??
    (!agentsLoaded ? null : selectableAgents.length > 1 ? null : DEFAULT_AGENT_NAME);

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
          activeStreamRef.current = null;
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
  // name, task count/schedule). Reached either while still resolving
  // (agentsLoaded false - a brief instant, not shown as a picker with zero
  // cards) or once resolution lands on "genuinely ambiguous."
  if (agentName === null) {
    return (
      <AppShell>
        <PageHeader eyebrow="Live" title="Choose an agent" />
        {!agentsLoaded && <p className="font-mono text-sm text-gray-500">Loading…</p>}
        {agentsLoaded && (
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

      <Card className="mb-4 min-h-[50vh]">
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
        <div className="divide-y divide-black/10">
          {displayMessages.map((m) => (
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
              {m.parts.map((p, i) =>
                p.type === "tool-propose_config" && p.state === "output-available" ? (
                  <ProposeConfigCard
                    key={p.toolCallId ?? i}
                    input={(p.output ?? p.input) as ProposedConfig}
                    currentAgentName={agentName}
                  />
                ) : null,
              )}
            </div>
          ))}
          {awaitingReply && !streamingMessage && (
            <div className="px-5 py-4">
              <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-gray-500">
                assistant
              </p>
              <p className="font-mono text-sm text-gray-400">Thinking…</p>
            </div>
          )}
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
