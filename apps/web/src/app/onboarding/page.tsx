"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { readUIMessageStream, type UIMessageChunk } from "ai";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageHeader } from "@/components/app/app-shell";
import { ChatMarkdown } from "@/components/app/chat-markdown";
import { LlmKeyForm } from "@/components/app/llm-key-form";
import {
  ProposeConfigCard,
  type ProposedConfig,
  type ProposedTask,
} from "@/components/app/propose-config-card";
import {
  VendorConnections,
  type RecommendedConnection,
} from "@/components/app/vendor-connections";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Redesigned onboarding (per the user's own spec, given verbatim): LLM key
// -> a real chat with the agent, which asks what job it should do and ends
// in a propose_config confirm-card (the exact same mechanism /chat already
// uses for an unconfigured agent - server.ts's BUILDER_MODE_INSTRUCTIONS)
// -> name the agent (editable) -> connect whatever tools that config
// actually needs -> Meet your agent. Every step from "chat" onward is
// skippable; the one guarantee is an agent with an LLM key and model even
// if everything else was skipped - never a silently seeded tool/task/name.
type Step = "llm" | "chat" | "name" | "connect" | "meet";
type StepperKey = "setup" | "meet";

// The task row the "Meet your agent" card displays and can trigger, once a
// human has created one - only the fields that card needs (apps/agent's
// AgentTaskRow has more; see apps/web/src/app/agents/[name]/page.tsx for the
// full shape).
type AgentTask = { id: string; name: string; schedule: string; timezone: string };

// Mirrors apps/agent/src/agent-destroy.ts's PRIMARY_AGENT_NAME. Per-agent
// chat routing exists now (KB open decision #19, closed) - this stays a
// literal, not a lookup, because onboarding always sets up a team's first,
// zero-config agent specifically, never an arbitrary one.
const PRIMARY_AGENT_NAME = "agent_default";

// The bucket-A catalog entry shape GET /api/team/connections returns -
// mirrors apps/web/src/app/connections/page.tsx's own BucketAEntry (page-
// local, not a shared type, same convention every other response shape in
// this app already follows). Bucket A is IMAP-only now - Sentry moved to
// its own remote MCP server, connected the same generic way any other
// vendor's MCP server is (paste its URL, from Connections) - never a
// paste-a-token-and-two-slugs form again.
type BucketAEntry = {
  id: string;
  label: string;
  fields: string[];
  connected: boolean;
  details: Record<string, string> | null;
  warning: string | null;
};

type ChatMessagePart =
  | { type: "text"; text?: string }
  | { type: string; toolCallId?: string; state?: string; input?: unknown; output?: unknown };
type ChatMessage = { id: string; role: string; parts: ChatMessagePart[] };

const STEPS: { key: StepperKey; label: string }[] = [
  { key: "setup", label: "Set up" },
  { key: "meet", label: "Meet your agent" },
];

function stepperKey(step: Step): StepperKey {
  return step === "meet" ? "meet" : "setup";
}

function fireFunnelEvent(kind: string) {
  void fetch("/api/team/funnel", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind }),
  });
}

function Stepper({ current }: { current: StepperKey }) {
  const currentIndex = STEPS.findIndex((s) => s.key === current);
  return (
    <div className="mb-10 flex items-center justify-center gap-2 sm:gap-4">
      {STEPS.map((s, i) => (
        <div key={s.key} className="flex items-center gap-2 sm:gap-4">
          <div className="flex flex-col items-center gap-2">
            <div
              className={cn(
                "rounded-lg flex h-9 w-9 items-center justify-center border border-border-strong font-mono text-xs font-bold",
                i <= currentIndex ? "bg-foreground text-background" : "bg-card text-foreground",
              )}
            >
              {String(i + 1).padStart(2, "0")}
            </div>
            <span className="hidden font-mono text-[11px] uppercase tracking-widest text-muted-foreground sm:block">
              {s.label}
            </span>
          </div>
          {i < STEPS.length - 1 && (
            <div className={cn("h-px w-8 sm:w-16", i < currentIndex ? "bg-foreground" : "bg-foreground/20")} />
          )}
        </div>
      ))}
    </div>
  );
}

// The "chat" step's embedded conversation - deliberately a smaller, purpose-
// built pane rather than a reuse of /chat's ChatClient: this is always a
// short, fresh, single-agent conversation (no picker, no switch-agent, no
// clear-chat, no message windowing), and keeping it separate means the
// redesign here can't regress the general chat page. Shares the WS wire
// protocol and streaming reducer with chat-client.tsx by necessity (both
// talk to the same Think-harness endpoint), not by copy-paste convenience.
function OnboardingChat({
  onConfigSaved,
}: {
  // Second argument is the proposal's own task list, carried through so the
  // wizard can arm those schedules at the end - see armDeferredTasks.
  onConfigSaved: (agentName: string, tasks: ProposedTask[]) => void;
}) {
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
  // applied must not re-offer Confirm after a refresh. It matters more here
  // than there, since onboarding's proposals are the ones that *create* an
  // agent - a second click made a duplicate. Best-effort and tolerant of a
  // 404: mid-onboarding the primary agent may not be in the team registry
  // yet, which just yields an empty map and the old behaviour.
  const [appliedProposals, setAppliedProposals] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/applied-proposals`)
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
  }, []);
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
      const res = await fetch(`/api/agent-token?agent=${encodeURIComponent(PRIMARY_AGENT_NAME)}`);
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
  }, []);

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

  const displayMessages = [
    ...messages,
    ...(pending && !messages.some((m) => m.id === pending.id) ? [pending] : []),
    ...(streamingMessage && streamingVisible ? [streamingMessage] : []),
  ];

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
            <p className="p-6 font-mono text-sm text-muted-foreground">
              Say what you want this agent to do — how often, what to watch or check. It'll ask
              follow-ups if it needs them.
            </p>
          )}
          {status === "error" && displayMessages.length === 0 && (
            <p className="p-6 font-mono text-sm text-err">
              Couldn't connect — sending a message will retry.
            </p>
          )}
          <div className="divide-y divide-border">
            {displayMessages.map((m) => (
              <div
                key={m.id}
                className={cn("px-5 py-4", m.role === "assistant" && "bg-sunken")}
              >
                <p className="mb-1 font-mono text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                  {m.role}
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
                        currentAgentName={PRIMARY_AGENT_NAME}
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
                <p className="mb-1 font-mono text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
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
          className="rounded-lg border border-border-strong bg-foreground px-6 font-mono text-xs font-bold uppercase tracking-widest text-background transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </>
  );
}

export default function OnboardingPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [step, setStep] = useState<Step>("llm");

  // "name" step
  const [agentName, setAgentName] = useState("");
  const [nameSubmitting, setNameSubmitting] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  // "connect" step - only the specific bucket-A tools the confirmed config
  // actually named, filtered to what's still unconnected. Never the full
  // catalog: showing IMAP (or anything else) unprompted is exactly what
  // this redesign removes - it only appears here once the chat above
  // decided it's actually needed.
  const [neededTools, setNeededTools] = useState<BucketAEntry[]>([]);
  // The vendor half of the same question. Read back from the agent's stored
  // config rather than held from the chat's own confirm-card payload, so a
  // refresh (or an OAuth round-trip out to a vendor and back) doesn't drop it
  // and leave this step showing a cold catalog.
  const [neededConnections, setNeededConnections] = useState<RecommendedConnection[]>([]);
  const [connectLoading, setConnectLoading] = useState(false);
  const [toolFormValues, setToolFormValues] = useState<Record<string, Record<string, string>>>({});
  const [toolError, setToolError] = useState<Record<string, string>>({});
  const [toolSubmitting, setToolSubmitting] = useState<string | null>(null);

  function setToolField(providerId: string, field: string, value: string) {
    setToolFormValues((prev) => ({ ...prev, [providerId]: { ...prev[providerId], [field]: value } }));
  }

  // "meet" step state: loading whatever tasks the chat step's confirmed
  // config actually created is distinct from running one on demand.
  const [meetLoading, setMeetLoading] = useState(false);
  const [meetError, setMeetError] = useState<string | null>(null);
  const [task, setTask] = useState<AgentTask | null>(null);

  const [runState, setRunState] = useState<
    "idle" | "running" | "done" | "no_credentials" | "error"
  >("idle");
  const [runReply, setRunReply] = useState<string | null>(null);

  // Task 8 brief item 2, still true in this redesign: the team's primary
  // agent is created as a direct, visible consequence of finishing the LLM-
  // key step - never a background side effect of a page load or sign-in.
  // It starts with no agent_profile row at all, which is what puts it in
  // builder mode (server.ts's BUILDER_MODE_INSTRUCTIONS) for the chat step
  // right after. POST /api/team/agent/primary is idempotent
  // (needsPrimaryBackfill), so re-entering this step is safe.
  async function onLlmKeySaved() {
    fireFunnelEvent("llm_key_pasted");
    const res = await fetch("/api/team/agent/primary", { method: "POST" });
    if (!res.ok) {
      // Rare (only a real backend failure - the route itself has no
      // validation to fail here). Stay on this step; LlmKeyForm's own
      // "Save key" button can just be pressed again once whatever broke
      // clears, same retry story every other step in this flow already has.
      return;
    }
    setStep("chat");
  }

  // What the confirmed proposal wanted each task's `enabled` flag to be.
  // The card writes them all disabled (`deferTaskStart`) so no alarm is armed
  // while the human is still three steps from finishing; this is what gets
  // them switched back on at the end. Lost by a page reload, which
  // armDeferredTasks handles - see there.
  const [proposedTasks, setProposedTasks] = useState<ProposedTask[] | null>(null);

  // Fires once the chat step's confirm-card actually writes a config -
  // moves on to naming, then to connecting whatever it decided this agent
  // needs.
  function onConfigSaved(_agentName: string, tasks: ProposedTask[]) {
    setProposedTasks(tasks);
    setStep("name");
  }

  /**
   * Arm the schedules the chat step proposed - at the END of the flow.
   *
   * Confirming the config used to write its tasks enabled, which arms their
   * alarms immediately; a daily task proposed at 09:00 could therefore fire
   * while the person was still on the "connect your tools" step, against an
   * agent that had none of them yet. Every path through this wizard passes
   * through `enterMeetStep`, so this is the one place that can mean "the
   * setup is done."
   *
   * Restores each task's originally proposed flag rather than blanket-
   * enabling, so a task the model deliberately proposed as disabled stays
   * that way. The fallback - no remembered proposal, because the page was
   * reloaded somewhere between the chat step and here - enables everything,
   * which is safe precisely here and nowhere else: the only tasks this
   * agent has are the ones that proposal just created.
   */
  async function armDeferredTasks() {
    const res = await fetch(`/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/config`);
    if (!res.ok) return;
    const config = (await res.json().catch(() => ({}))) as {
      tasks?: (AgentTask & { prompt?: string; enabled?: number | boolean })[];
    };
    const rows = config.tasks ?? [];
    if (rows.length === 0) return;
    const wanted = new Map((proposedTasks ?? []).map((t) => [t.name, t.enabled]));
    const tasks = rows.map((row) => ({
      id: row.id,
      name: row.name,
      schedule: row.schedule,
      timezone: row.timezone,
      prompt: row.prompt ?? "",
      enabled: wanted.get(row.name) ?? true,
    }));
    // Nothing to arm - every task was proposed disabled on purpose.
    if (!tasks.some((t) => t.enabled)) return;
    await fetch(`/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/config`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tasks }),
    });
  }

  async function onSubmitName(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = agentName.trim();
    if (!trimmed) {
      setStep("connect");
      return;
    }
    setNameSubmitting(true);
    setNameError(null);
    const res = await fetch(`/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/config`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ displayName: trimmed }),
    });
    setNameSubmitting(false);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setNameError(data.error ?? "Could not save that name — try again.");
      return;
    }
    setStep("connect");
  }

  // Entering "connect": read back what the just-confirmed config actually
  // named in its `tools` array, then cross-reference GET /api/team/connections
  // so only the specific ones still unconnected get a form - never the full
  // bucket-A catalog, and never IMAP unless the chat itself decided this job
  // needs it.
  useEffect(() => {
    if (step !== "connect") return;
    setConnectLoading(true);
    (async () => {
      const [configRes, connectionsRes] = await Promise.all([
        fetch(`/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/config`),
        fetch("/api/team/connections"),
      ]);
      const config = (await configRes.json().catch(() => ({}))) as {
        tools?: string[];
        recommendedConnections?: RecommendedConnection[];
      };
      const connections = (await connectionsRes.json().catch(() => ({}))) as {
        bucketA?: BucketAEntry[];
      };
      const wantedIds = new Set(config.tools ?? []);
      setNeededTools((connections.bucketA ?? []).filter((p) => wantedIds.has(p.id) && !p.connected));
      setNeededConnections(config.recommendedConnections ?? []);
      setConnectLoading(false);
    })();
  }, [step]);

  async function onSubmitToolKey(provider: BucketAEntry, e: React.FormEvent) {
    e.preventDefault();
    setToolError((prev) => ({ ...prev, [provider.id]: "" }));
    setToolSubmitting(provider.id);
    const values = toolFormValues[provider.id] ?? {};
    const res = await fetch("/api/team/credential", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider: provider.id, ...values }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    setToolSubmitting(null);
    if (!res.ok || !data.ok) {
      setToolError((prev) => ({ ...prev, [provider.id]: data.error ?? "request failed" }));
      return;
    }
    fireFunnelEvent("tool_key_pasted");
    setNeededTools((prev) => prev.filter((p) => p.id !== provider.id));
  }

  async function enterMeetStep() {
    setStep("meet");
    setMeetLoading(true);
    setMeetError(null);
    // Onboarding's own back-and-forth (builder-mode Q&A, any failed
    // propose_config attempts) was never meant to be this agent's first real
    // conversation - this is the one point every path through the wizard
    // funnels through before "meet" (chat skipped, named or not, tools
    // connected or skipped), so it's the right single place to wipe it.
    // clearMessages() (Think's own base-class method, same one the chat
    // page's "Clear chat" toolbar button calls) only clears the transcript -
    // the agent_default DO itself, and the config just saved to it, are
    // untouched. Best-effort and fire-and-forget: a failure here (e.g. the
    // onboarding user somehow isn't owner/admin) shouldn't block "meet".
    void fetch(`/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/messages`, {
      method: "DELETE",
    }).catch(() => {});
    try {
      // Before the tasks are read back below, so this card shows them in the
      // state they will actually be in. Awaited, not fire-and-forget: a
      // schedule that silently never armed is the bug this whole change is
      // about, and it must not be replaced by a racier version of itself.
      await armDeferredTasks();
      const configRes = await fetch(
        `/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/config`,
      );
      const config = (await configRes.json()) as { tasks?: AgentTask[]; error?: string };
      if (!configRes.ok || config.error) {
        setMeetError(config.error ?? "Could not load your agent's tasks — try again.");
        return;
      }
      setTask(config.tasks?.[0] ?? null);
    } catch {
      setMeetError("Something went wrong — try again.");
    } finally {
      setMeetLoading(false);
    }
  }

  async function onRunNow() {
    if (!task) return;
    setRunState("running");
    const res = await fetch(
      `/api/team/agent/${encodeURIComponent(PRIMARY_AGENT_NAME)}/tasks/${encodeURIComponent(task.id)}/run`,
      { method: "POST" },
    );
    const data = (await res.json()) as { ok?: boolean; reply?: string | null; error?: string };
    if (!res.ok || !data.ok) {
      setRunState(data.error === "missing_credentials" ? "no_credentials" : "error");
      return;
    }
    setRunReply(data.reply ?? null);
    setRunState("done");
    fireFunnelEvent("first_successful_run");
  }

  if (isPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }

  return (
    <AppShell hideNav>
      <PageHeader eyebrow="First run" title="Get started" />
      <Stepper current={stepperKey(step)} />

      <div className="mx-auto max-w-xl">
        {step === "llm" && (
          <Card className="p-6 sm:p-8">
            <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
              Add your LLM key
            </h2>
            {/* What this said before was a warning nobody could act on -
                "encrypted, but on a stopgap scheme we haven't hardened yet"
                asks the reader to weigh a risk we did not describe, at the
                exact moment they are deciding whether to trust us at all.
                The engineering caveat is real and it belongs in the KB and
                in server.ts, where the people who can fix it will read it.
                What a user needs here is what actually happens to the key. */}
            <p className="mb-6 font-mono text-xs leading-relaxed text-muted-foreground">
              Your key is encrypted before it is stored, used only to run your own agents, and
              never shown again. You can replace or remove it at any time.
            </p>
            <LlmKeyForm submitLabel="Save key" onSaved={onLlmKeySaved} />
          </Card>
        )}

        {step === "chat" && (
          <>
            <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
              What should it do?
            </h2>
            <p className="mb-6 font-mono text-xs leading-relaxed text-muted-foreground">
              Tell it what you want, in your own words. Once you agree on a job, it&apos;ll show
              you a proposed configuration to confirm before anything is saved.
            </p>
            <OnboardingChat onConfigSaved={onConfigSaved} />
            <div className="mt-4 text-center">
              <button
                onClick={() => setStep("connect")}
                className="font-mono text-xs uppercase tracking-widest text-muted-foreground underline-offset-4 hover:underline"
              >
                Skip for now
              </button>
            </div>
          </>
        )}

        {step === "name" && (
          <Card className="p-6 sm:p-8">
            <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
              Name your agent <span className="italic">(optional)</span>
            </h2>
            <p className="mb-6 font-mono text-xs leading-relaxed text-muted-foreground">
              Defaults to &quot;Default Agent&quot; — you can always rename it later from its
              settings.
            </p>
            <form onSubmit={onSubmitName} className="space-y-4">
              <Field label="Name">
                <Input
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  placeholder="Default Agent"
                />
              </Field>
              {nameError && (
                <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 font-mono text-xs leading-relaxed text-err">
                  {nameError}
                </p>
              )}
              <Button type="submit" disabled={nameSubmitting} className="w-full justify-center">
                {nameSubmitting ? "Saving…" : "Continue"}
              </Button>
            </form>
          </Card>
        )}

        {step === "connect" && (
          <Card className="p-6 sm:p-8">
            <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
              Connect what it needs <span className="italic">(optional)</span>
            </h2>
            <p className="mb-6 font-mono text-xs leading-relaxed text-muted-foreground">
              {connectLoading
                ? "Checking what's needed…"
                : neededTools.length + neededConnections.length > 0
                  ? "Your agent asked for these. Connect them one at a time — each is saved as you go, and you can add more with +."
                  : "Nothing needs connecting for what you described. You can add connections any time from this agent's page."}
            </p>

            <div className="space-y-5">
              {neededTools.map((provider) => (
                <div key={provider.id} className="rounded-lg border border-border p-4">
                  <p className="mb-3 font-sans text-base font-bold">{provider.label}</p>
                  {provider.warning && (
                    <p className="rounded-lg mb-3 border border-border bg-foreground/[0.03] px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground/70">
                      {provider.warning}
                    </p>
                  )}
                  <form onSubmit={(e) => onSubmitToolKey(provider, e)} className="space-y-3">
                    {provider.fields.map((field) => (
                      <Field key={field} label={field}>
                        <Input
                          type={/token|password|secret/i.test(field) ? "password" : "text"}
                          placeholder={provider.id === "imap" && field === "port" ? "993" : undefined}
                          value={toolFormValues[provider.id]?.[field] ?? ""}
                          onChange={(e) => setToolField(provider.id, field, e.target.value)}
                          required
                        />
                      </Field>
                    ))}
                    {toolError[provider.id] && (
                      <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 font-mono text-xs leading-relaxed text-err">
                        {toolError[provider.id]}
                      </p>
                    )}
                    <Button
                      type="submit"
                      disabled={toolSubmitting === provider.id}
                      className="w-full justify-center"
                    >
                      {toolSubmitting === provider.id ? "Checking…" : `Save ${provider.label} key`}
                    </Button>
                  </form>
                </div>
              ))}
            </div>

            {/* The same card the agent page uses (components/app/
                vendor-connections.tsx), not a second copy of it - one-click
                vendors first when the chat named one, the paste-a-URL form
                behind a "+" so connections are added and saved one at a
                time. Only rendered once the read above has settled, so a
                recommendation never flashes as "not one-click" while the
                catalog is still loading. */}
            {!connectLoading && (
              <div className="mt-8 border-t border-border pt-6">
                <VendorConnections
                  agentName={PRIMARY_AGENT_NAME}
                  canManage
                  recommended={neededConnections}
                  collapsibleCustomForm
                />
              </div>
            )}

            <div className="mt-8 flex items-center justify-between border-t border-border pt-4">
              <button
                onClick={() => void enterMeetStep()}
                className="font-mono text-xs uppercase tracking-widest text-muted-foreground underline-offset-4 hover:underline"
              >
                {neededTools.length + neededConnections.length > 0 ? "Skip for now" : "Continue"}
              </button>
              <LinkButton href="/connections" variant="ghost" size="sm">
                Connections →
              </LinkButton>
            </div>
          </Card>
        )}

        {step === "meet" && (
          <Card className="p-6 text-center sm:p-8">
            <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
              Meet your agent
            </h2>

            {meetLoading && (
              <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Loading…
              </p>
            )}
            {meetError && (
              <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 font-mono text-xs leading-relaxed text-err">
                {meetError}
              </p>
            )}

            {!meetLoading && !meetError && task && (
              <div className="rounded-lg mb-6 border border-border bg-foreground/[0.03] p-4 text-left">
                <p className="mb-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                  Scheduled
                </p>
                <p className="mb-4 font-sans text-lg">
                  {task.name}, {task.schedule} {task.timezone}
                </p>
                <Button onClick={onRunNow} disabled={runState === "running"}>
                  {runState === "running" ? "Running…" : "Run now"}
                </Button>

                {runState === "no_credentials" && (
                  <p className="mt-4 font-mono text-xs text-muted-foreground">
                    This task needs a tool that isn&apos;t connected yet — connect it from
                    Connections, or try the chat below instead.
                  </p>
                )}
                {runState === "error" && (
                  <p role="alert" className="mt-4 rounded-md border border-err-line bg-err-soft px-3 py-2 font-mono text-xs leading-relaxed text-err">
                    Something went wrong — try again.
                  </p>
                )}
                {runState === "done" && (
                  <>
                    <p className="mb-2 mt-4 font-mono text-xs uppercase tracking-widest text-muted-foreground">
                      It works. The agent replied:
                    </p>
                    <blockquote className="border-l-2 border-foreground bg-card px-4 py-3 font-serif text-lg italic leading-snug">
                      &ldquo;{runReply}&rdquo;
                    </blockquote>
                  </>
                )}
              </div>
            )}

            {!meetLoading && !meetError && !task && (
              <p className="mb-6 font-mono text-xs text-muted-foreground">
                No scheduled tasks yet — describe one in chat, or add it from this agent&apos;s
                settings.
              </p>
            )}

            <div className="border-t border-border pt-6">
              <p className="mb-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Want to change what it does, or add another job?
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <LinkButton href="/chat" variant="outline">
                  Open chat
                </LinkButton>
                <LinkButton href="/org">Go to your team</LinkButton>
              </div>
            </div>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
