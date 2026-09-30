"use client";

import { joinTextParts } from "@/lib/message-text";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { readUIMessageStream, type UIMessageChunk } from "ai";
import { ArrowUp, Lock } from "lucide-react";
import { happy, love, sad, thinking, type Expression } from "blobatar/expression";
import { ChatMarkdown } from "@/components/app/chat-markdown";
import {
  ProposeConfigCard,
  type ProposedConfig,
  type ProposedTask,
} from "@/components/app/propose-config-card";
import {
  BrainCard,
  ConnectionCard,
  CustomerFeatureCard,
  SetupContext,
  type SecureRequest,
  type SetupCtx,
} from "@/components/app/setup-cards";
import { Ripple, SetupRail } from "@/components/app/setup-rail";
import { agentSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { agentTabHref } from "@/lib/agent-nav";
import { SETUP_STEPS, type SetupJourney, type SetupStep } from "@/lib/agent-config";
import { openGoLiveOnArrival } from "@/components/app/go-live-banner";
import { cn } from "@/lib/utils";

/** The steps that happen in this chat; the way out waits for all of them. */
const CHAT_STEPS = SETUP_STEPS.slice(SETUP_STEPS.indexOf("job"));

// THE WHOLE SETUP, IN ONE CHAT (23 Sep 2026, owner's spec).
//
// The builder names the team and the agent on the page before this; from
// here on the agent's face does the talking. First it asks for a brain (the
// one scripted step - it cannot think without a key), then the real model
// walks them through the job, connections and customer features, drawing a
// card for each (setup-cards.tsx). Any step can be skipped by saying so. Then
// the builder opens the dashboard on the go-live checklist: listing,
// pricing, a test as a customer (owner, 25 Sep 2026 - those three left the
// chat; go-live-banner.tsx). Go live is where the wallet is paid (28 Sep 2026).
//
// SECRETS NEVER BECOME MESSAGES. A card that needs a token turns the input
// box into a locked field (`requestSecure`); what is typed there goes to our
// API from this component and the chat only ever gets a receipt.
//
// Shares the WS wire protocol and stream reducer with chat-client.tsx by
// necessity (both talk to the same Think endpoint).

type ChatMessagePart =
  | { type: "text"; text?: string }
  | { type: string; toolCallId?: string; state?: string; input?: unknown; output?: unknown };
type ChatMessage = {
  id: string;
  role: string;
  parts: ChatMessagePart[];
  metadata?: { channel?: string };
};

/** The just-born face, centred. */
const BIRTH_SIZE = 176;

export function AgentSetupChat({
  agentName,
  title,
  needsBrain,
  birth = false,
}: {
  agentName: string;
  title: string;
  /** The team has no model key yet: open on the scripted brain step. */
  needsBrain: boolean;
  /** Just named: the face is born in the middle of the screen, then moves up
   *  to its place and the rest of the page fades in around it. */
  birth?: boolean;
}) {
  const orgSlug = authClient.useActiveOrganization().data?.slug ?? "";
  const router = useRouter();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<"connecting" | "open" | "closed" | "error">("connecting");
  const [pending, setPending] = useState<ChatMessage | null>(null);
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [streamingMessage, setStreamingMessage] = useState<ChatMessage | null>(null);
  const [brainDone, setBrainDone] = useState(!needsBrain);
  const [journey, setJourney] = useState<SetupJourney | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [appliedProposals, setAppliedProposals] = useState<Record<string, string>>({});
  const [mood, setMood] = useState<Expression | null>(null);
  // A failed turn (24 Sep 2026): the agent broadcasts `stranded_turn_error`
  // and this chat used to drop it, so a free OpenRouter model answering 429
  // looked like a face that never replied.
  const [turnError, setTurnError] = useState<string | null>(null);
  const [changingBrain, setChangingBrain] = useState(false);
  const [burst, setBurst] = useState(0);
  const proposedTasksRef = useRef<ProposedTask[] | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectingRef = useRef<Promise<WebSocket> | null>(null);
  const activeStreamRef = useRef<{
    requestId: string;
    controller: ReadableStreamDefaultController<UIMessageChunk>;
  } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const moodTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // THE BIRTH (24 Sep 2026, owner's ask). Until it lands, the face is drawn
  // alone in the middle of an opaque overlay, popping in, and the chat behind
  // it is invisible. Then FLIP: measure the centred face, swap to the real one in
  // the stage, start it from the centred rect and let it slide home. The
  // first version translated the in-place face in a layout effect, and the
  // chat (face at the top) showed before it jumped to the middle.
  const faceRef = useRef<HTMLDivElement | null>(null);
  const birthRef = useRef<HTMLDivElement | null>(null);
  const birthFrom = useRef<DOMRect | null>(null);
  const [landed, setLanded] = useState(!birth);
  useEffect(() => {
    if (landed) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(
      () => {
        if (!reduced) birthFrom.current = birthRef.current?.getBoundingClientRect() ?? null;
        setLanded(true);
      },
      reduced ? 0 : 1400,
    );
    return () => clearTimeout(t);
  }, [landed]);
  useLayoutEffect(() => {
    const from = birthFrom.current;
    const el = faceRef.current;
    if (!landed || !from || !el) return;
    birthFrom.current = null;
    const to = el.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    el.style.transition = "none";
    el.style.transform = `translate(${dx}px, ${dy}px) scale(${from.width / to.width})`;
    void el.offsetWidth; // commit the start frame before transitioning off it
    el.style.transition = "transform 800ms cubic-bezier(.3,.9,.3,1)";
    el.style.transform = "";
  }, [landed]);
  const fadeIn = cn("transition-opacity duration-700", landed ? "opacity-100" : "opacity-0");

  // --------------------------------------------------------- the secure box
  const [secure, setSecure] = useState<SecureRequest | null>(null);
  const [secureIdx, setSecureIdx] = useState(0);
  const [secureVals, setSecureVals] = useState<Record<string, string>>({});
  const [secureValue, setSecureValue] = useState("");
  const [secureErr, setSecureErr] = useState<string | null>(null);
  const [secureBusy, setSecureBusy] = useState(false);
  const secureInputRef = useRef<HTMLInputElement | null>(null);

  const flash = useCallback((e: Expression, ms = 2600) => {
    if (moodTimer.current) clearTimeout(moodTimer.current);
    setMood(e);
    moodTimer.current = setTimeout(() => setMood(null), ms);
  }, []);

  const refreshJourney = useCallback(async () => {
    const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/config`).catch(() => null);
    if (!res?.ok) return;
    const cfg = (await res.json().catch(() => ({}))) as { setupJourney?: SetupJourney | null };
    setJourney(cfg.setupJourney ?? null);
  }, [agentName]);

  useEffect(() => {
    void refreshJourney();
    fetch(`/api/team/agent/${encodeURIComponent(agentName)}/applied-proposals`)
      .then((res) => res.json() as Promise<{ applied?: { toolCallId: string; targetAgent: string }[] }>)
      .then((data) =>
        setAppliedProposals(Object.fromEntries((data.applied ?? []).map((a) => [a.toolCallId, a.targetAgent]))),
      )
      .catch(() => {});
  }, [agentName, refreshJourney]);

  // ------------------------------------------------------------ the socket
  function wireSocket(ws: WebSocket) {
    ws.addEventListener("open", () => setStatus("open"));
    ws.addEventListener("close", () => {
      setStatus("closed");
      // The footer says "Reconnecting…", so reconnect - before this, nothing
      // did until the next send. Unmount clears wsRef first, so a socket we
      // closed on purpose never comes back.
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      reconnectTimer.current = setTimeout(() => connect().catch(() => {}), 3000);
    });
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
        // The model may have moved the rail itself (mark_setup_step).
        void refreshJourney();
        return;
      }
      if (msg.type === "stranded_agent_stage") {
        setStage(msg.stage ?? null);
        return;
      }
      if (msg.type === "stranded_turn_error") {
        setTurnError(typeof msg.error === "string" && msg.error ? msg.error : "That turn failed - try again.");
        setAwaitingReply(false);
        setStage(null);
        setStreamingMessage(null);
        activeStreamRef.current = null;
        flash(sad, 1800);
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
          setAwaitingReply(false);
          setTurnError(typeof msg.body === "string" && msg.body.trim() ? msg.body : "That message did not go through - try again.");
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
        ws.addEventListener("error", () => reject(new Error("WebSocket failed to connect")), { once: true });
      });
      return ws;
    })();
    connectingRef.current = attempt;
    attempt
      .catch(() => {})
      .finally(() => {
        if (connectingRef.current === attempt) connectingRef.current = null;
      });
    return attempt;
  }

  // Only once there is a brain: a socket to a keyless agent answers every
  // message with the "add a key" canned reply.
  useEffect(() => {
    if (!brainDone) return;
    connect().catch(() => {});
    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      const ws = wsRef.current;
      wsRef.current = null;
      ws?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentName, brainDone]);

  async function sendText(text: string) {
    if (!text) return;
    const messageId = crypto.randomUUID();
    // Shown before the socket is awaited (25 Sep 2026): after an idle drop the
    // reconnect took seconds, and a message that only appeared once it came
    // back got typed again - "sure", three times.
    setPending({ id: messageId, role: "user", parts: [{ type: "text", text }] });
    setTurnError(null);
    let ws = wsRef.current;
    if (ws?.readyState !== WebSocket.OPEN) {
      try {
        ws = await connect();
      } catch {
        setPending(null);
        setTurnError("Could not reach your agent - check your connection and send that again.");
        return;
      }
    }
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
        // The end-of-turn broadcast is the source of truth either way.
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
    setAwaitingReply(true);
    setStage(null);
  }

  // ------------------------------------------------------- card callbacks
  const markStep = useCallback(
    async (step: SetupStep, s: "done" | "skipped") => {
      setJourney((j) =>
        j ? { ...j, progress: { ...j.progress, [step]: j.progress[step] === "done" ? "done" : s } } : j,
      );
      await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/config`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ setupStep: { step, status: s } }),
      }).catch(() => {});
    },
    [agentName],
  );

  /** Arm the schedules the job proposed. They were written disabled so none
   *  could fire mid-setup, into this very conversation. Without the proposal
   *  in memory (a reload), every task is armed - the only tasks this agent
   *  has are the ones setup created. */
  async function armTasks() {
    const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/config`);
    if (!res.ok) return;
    const cfg = (await res.json().catch(() => ({}))) as {
      tasks?: { id: string; name: string; schedule: string; timezone: string; prompt?: string }[];
    };
    const rows = cfg.tasks ?? [];
    if (rows.length === 0) return;
    const wanted = new Map((proposedTasksRef.current ?? []).map((t) => [t.name, t.enabled]));
    const tasks = rows.map((r) => ({ ...r, prompt: r.prompt ?? "", enabled: wanted.get(r.name) ?? true }));
    if (!tasks.some((t) => t.enabled)) return;
    await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/config`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tasks }),
    });
  }

  const ctx: SetupCtx = useMemo(
    () => ({
      agentName,
      orgSlug,
      journey,
      requestSecure: (r) => {
        setSecure(r);
        setSecureIdx(0);
        setSecureVals({});
        setSecureValue("");
        setSecureErr(null);
        setTimeout(() => secureInputRef.current?.focus(), 50);
      },
      receipt: (text) => void sendText(text),
      markStep,
      celebrate: (big) => {
        // Every finished step gets the ring; only the big ones get love.
        flash(big ? love : happy);
        setBurst((b) => b + 1);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [agentName, orgSlug, journey, markStep, flash, refreshJourney],
  );

  /** Setup is done: arm the schedules, end the journey, and hand the builder
   *  their dashboard, opened on the go-live checklist. Stranded's own bill is
   *  paid at Go live now (owner, 28 Sep 2026), not here. */
  async function finishSetup() {
    await armTasks();
    await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/config`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ setupJourneyEnd: true }),
    }).catch(() => {});
    openGoLiveOnArrival(agentName);
    router.push(agentTabHref(agentName));
  }
  // The way out waits for the agent's reply to the last step, so the builder
  // reads "that's the chat done" first. Every chat step, not only the last
  // (25 Sep 2026): a mark that arrived out of order ended setup at the start.
  const setupDone =
    journey?.active === true &&
    CHAT_STEPS.every((s) => Boolean(journey.progress[s])) &&
    !awaitingReply &&
    !pending;

  async function secureNext(e: React.FormEvent) {
    e.preventDefault();
    if (!secure || secureBusy) return;
    const field = secure.fields[secureIdx];
    const value = secureValue.trim();
    if (!value && !field.optional) return;
    const vals = { ...secureVals, [field.key]: value };
    setSecureValue("");
    if (secureIdx < secure.fields.length - 1) {
      setSecureVals(vals);
      setSecureIdx(secureIdx + 1);
      return;
    }
    setSecureBusy(true);
    setSecureErr(null);
    const err = await secure.submit(vals).catch(() => "Something went wrong - try again.");
    setSecureBusy(false);
    if (err) {
      flash(sad, 1800);
      setSecureErr(err);
      setSecureVals({});
      setSecureIdx(0);
      return;
    }
    setSecure(null);
  }

  // -------------------------------------------------------------- the view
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
  ].filter((m) => !(m.role === "user" && m.metadata?.channel));

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [displayMessages.length, streamingMessage, secure]);

  function renderPart(part: ChatMessagePart, i: number) {
    if (part.type === "text") return null;
    const p = part as { type: string; toolCallId?: string; state?: string; input?: unknown; output?: unknown };
    if (p.state !== "output-available") return null;
    // A card the agent asked for too early (setup-journey.ts, blockingStep).
    if ((p.output as { shown?: boolean } | undefined)?.shown === false) return null;
    const key = p.toolCallId ?? i;
    const inp = (p.input ?? {}) as Record<string, unknown>;
    switch (p.type) {
      case "tool-propose_config":
        if ((p.output as { incomplete?: boolean } | undefined)?.incomplete) return null;
        return (
          <ProposeConfigCard
            key={key}
            input={(p.output ?? p.input) as ProposedConfig}
            currentAgentName={agentName}
            toolCallId={p.toolCallId}
            appliedTo={p.toolCallId ? appliedProposals[p.toolCallId] : undefined}
            onSaved={(_name, tasks) => {
              proposedTasksRef.current = tasks;
              flash(happy);
              void markStep("job", "done").then(() => sendText("✓ Job confirmed."));
            }}
            onError={sendText}
            deferTaskStart
          />
        );
      case "tool-request_connection":
        return (
          <ConnectionCard
            key={key}
            vendorId={typeof inp.vendorId === "string" ? inp.vendorId : null}
            label={String(inp.label ?? "that tool")}
            reason={String(inp.reason ?? "")}
            signIn={inp.signIn === "none" || inp.signIn === "token" || inp.signIn === "oauth" ? inp.signIn : null}
          />
        );
      case "tool-offer_to_customers":
        return <CustomerFeatureCard key={key} feature={String(inp.feature)} reason={String(inp.reason ?? "")} />;
      default:
        return null;
    }
  }

  const face = agentSeed(orgSlug, agentName);
  const pinned = awaitingReply ? thinking : (mood ?? undefined);
  const secureField = secure?.fields[secureIdx];
  // THE STAGE SHRINKS ONCE THERE IS A CONVERSATION (28 Sep 2026). Centred and
  // big it is ~290px, pinned over a chat that on a laptop had less room than
  // that left - the start of every reply was under it. Big only on the empty
  // "tell me the job" screen; everywhere else it is one row.
  const intro = displayMessages.length === 0 && !needsBrain;
  const statusLine = awaitingReply
    ? (stage ?? "Thinking…")
    : status === "error" || status === "closed"
      ? "Reconnecting…"
      : "";
  const changeModel = brainDone && !changingBrain && (
    <button
      type="button"
      onClick={() => setChangingBrain(true)}
      className={cn(
        "shrink-0 text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline",
        intro && "mt-2",
      )}
    >
      Change model
    </button>
  );

  return (
    <SetupContext.Provider value={ctx}>
      {!landed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--page-bg)]">
          <div ref={birthRef} className="motion-safe:animate-[blob-in_700ms_cubic-bezier(.2,1.5,.4,1)]">
            <LiveBlobatar seed={agentSeed(orgSlug, agentName)} size={BIRTH_SIZE} />
          </div>
        </div>
      )}
      <div className="relative flex h-dvh min-h-[30rem] w-full flex-col">
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          {/* THE STAGE: the face, pinned, and the rail beside or under it.
              The face stays the first child in both layouts so it is never
              remounted (no second pop, and the birth's FLIP target holds). */}
          <div
            className={cn(
              "sticky top-0 z-20 flex bg-[var(--page-bg)] after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-6 after:bg-gradient-to-b after:from-[var(--page-bg)] after:to-transparent",
              intro
                ? "flex-col items-center px-4 pb-3 pt-4"
                : "mx-auto w-full max-w-3xl items-center gap-3 pb-2 pl-4 pr-12 pt-3 md:pl-6",
            )}
          >
            <div ref={faceRef} className={cn("relative z-10 shrink-0", !landed && "invisible")}>
              <div className={cn("relative", !birth && "motion-safe:animate-[blob-in_700ms_cubic-bezier(.2,1.5,.4,1)]")}>
                <Ripple burst={burst} />
                <LiveBlobatar seed={face} size={intro ? 132 : 52} pinned={pinned} />
              </div>
            </div>
            {intro ? (
              <div className={cn("flex flex-col items-center", fadeIn)}>
                <h1 className="mt-2 text-[16px] font-semibold tracking-tight text-foreground">{title}</h1>
                <p className="mb-3 h-[18px] text-[13px] text-muted-foreground">{statusLine}</p>
                <SetupRail journey={journey} brainDone={brainDone} />
                {changeModel}
              </div>
            ) : (
              <div className={cn("min-w-0 flex-1", fadeIn)}>
                <div className="flex items-baseline gap-2">
                  <h1 className="truncate text-[15px] font-semibold tracking-tight text-foreground">{title}</h1>
                  <p className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{statusLine}</p>
                  {changeModel}
                </div>
                <SetupRail journey={journey} brainDone={brainDone} compact />
              </div>
            )}
          </div>

          <div className={cn("mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pb-8 md:px-6", fadeIn)}>
            {/* The scripted opening. No model yet, so these words are ours. */}
            {needsBrain && (
              <div className="min-w-0">
                <div className="max-w-[72ch] text-[15px] leading-relaxed">
                  <p>
                    Hi, I&apos;m <b>{title}</b>! I just came into existence, and I&apos;m going to help you set
                    me up - one step at a time, right here.
                  </p>
                  <p className="mt-2">First, I need a brain: a model key from an AI provider.</p>
                  <p className="mt-2 text-muted-foreground">
                    It&apos;s your key, not ours, so you pick the model and tune it to your niche. Your
                    customers&apos; runs use it too.
                  </p>
                </div>
                <BrainCard
                  onSaved={() => {
                    setBrainDone(true);
                    flash(happy, 3000);
                    setBurst((b) => b + 1);
                    setTimeout(() => void sendText("✓ Brain connected. Let's set you up!"), 400);
                  }}
                />
              </div>
            )}
            {!needsBrain && displayMessages.length === 0 && (
              <p className="text-center text-[15px] leading-relaxed text-muted-foreground">
                Tell {title} what job it should do, in your own words. You can skip any step by saying so.
              </p>
            )}

            {displayMessages.map((m) => {
              const text = joinTextParts(
                m.parts
                  .filter((p): p is { type: "text"; text?: string } => p.type === "text")
                  .map((p) => p.text),
              );
              if (m.role === "user") {
                const isReceipt = /^(✓|Skipped)/.test(text);
                return (
                  <div key={m.id} className="flex justify-end">
                    <div
                      className={cn(
                        "max-w-[85%] rounded-lg rounded-br-xs px-3.5 py-2.5 text-[15px] leading-relaxed",
                        isReceipt ? "bg-ok-soft text-ok" : "bg-foreground text-background",
                      )}
                    >
                      <ChatMarkdown text={text} />
                    </div>
                  </div>
                );
              }
              return (
                <div key={m.id} className="min-w-0">
                  {text.trim() && (
                    <div className="max-w-[72ch] text-[15px] leading-relaxed">
                      <ChatMarkdown text={text} />
                    </div>
                  )}
                  {m.parts.map(renderPart)}
                </div>
              );
            })}
            {turnError && !changingBrain && (
              <div role="alert" className="rounded-md bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                <p>{turnError}</p>
                <button
                  type="button"
                  onClick={() => setChangingBrain(true)}
                  className="mt-1.5 font-medium underline underline-offset-2 hover:opacity-80"
                >
                  Change model or key
                </button>
              </div>
            )}
            {/* The way back (24 Sep 2026): once the brain step is done it is
                gone, and a key that saves fine can still fail every turn (a
                rate-limited free model) - the rest of setup needs a working
                model, so this is the only way forward. It saves a config for
                THIS agent and points the agent at it (see BrainCard). */}
            {changingBrain && (
              <BrainCard
                forAgent={{ name: agentName, title }}
                onSaved={(model) => {
                  setChangingBrain(false);
                  setTurnError(null);
                  flash(happy, 3000);
                  setTimeout(() => void sendText(`✓ Brain changed${model ? ` to ${model}` : ""}. Let's carry on!`), 400);
                }}
              />
            )}
          </div>
        </div>

        <div className={cn("mx-auto w-full max-w-3xl px-4 pb-3 pt-1 md:px-6", fadeIn)}>
          {setupDone ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-card p-3 pl-4 shadow-raise">
              <p className="text-[14px] leading-relaxed text-foreground">
                Setup is done. Your dashboard walks you through going live.
              </p>
              <button
                type="button"
                disabled={finishing}
                onClick={() => {
                  setFinishing(true);
                  void finishSetup();
                }}
                className="flex h-9 shrink-0 items-center justify-center rounded-md bg-foreground px-4 text-[13px] text-background hover:opacity-90 disabled:opacity-60"
              >
                {finishing ? "Opening…" : "Open my dashboard"}
              </button>
            </div>
          ) : secure && secureField ? (
            <form onSubmit={secureNext} className="rounded-lg bg-card p-2 shadow-raise ring-2 ring-accent/50">
              <div className="flex items-center justify-between gap-2 px-2 pb-1.5 pt-1">
                <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-foreground">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-accent" />
                  <span className="truncate">
                    {secure.title}
                    {secure.fields.length > 1 && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {secureIdx + 1} of {secure.fields.length}
                      </span>
                    )}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setSecure(null)}
                  className="shrink-0 text-[12px] text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
              </div>
              <div className="flex items-end gap-1.5">
                <input
                  ref={secureInputRef}
                  type={secureField.secret ? "password" : "text"}
                  value={secureValue}
                  onChange={(e) => setSecureValue(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={secureField.placeholder ?? secureField.label}
                  aria-label={secureField.label}
                  className="min-h-[40px] flex-1 bg-transparent px-2 font-mono text-[14px] text-foreground outline-none placeholder:font-sans placeholder:text-muted-foreground"
                />
                <button
                  type="submit"
                  disabled={secureBusy || (!secureValue.trim() && !secureField.optional)}
                  className="flex h-9 shrink-0 items-center justify-center rounded-md bg-foreground px-3 text-[13px] text-background hover:opacity-90 disabled:bg-muted disabled:text-muted-foreground"
                >
                  {secureBusy ? "Checking…" : secureIdx < secure.fields.length - 1 ? "Next" : "Save"}
                </button>
              </div>
              <p className="px-2 pt-1.5 text-[12px] leading-relaxed text-muted-foreground">
                {secureField.label}. Goes straight to your encrypted vault - {title} never sees it.
              </p>
              {secureErr && (
                <p role="alert" className="mx-2 mt-2 rounded-md bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                  {secureErr}
                </p>
              )}
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const text = input.trim();
                if (!text || !brainDone) return;
                setInput("");
                void sendText(text);
              }}
              className="flex items-end gap-1.5 rounded-lg bg-card p-2 shadow-raise ring-accent/40 transition-shadow focus-within:ring-2"
            >
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                rows={1}
                disabled={!brainDone}
                autoComplete="off"
                placeholder={brainDone ? `Message ${title}` : "Pick a provider above first"}
                aria-label={`Message ${title}`}
                className="min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2.5 text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
              />
              <button
                type="submit"
                disabled={!input.trim() || !brainDone}
                aria-label="Send"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-foreground text-background hover:opacity-90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
              >
                <ArrowUp className="h-4 w-4" aria-hidden />
              </button>
            </form>
          )}
        </div>
      </div>
      <style>{`@keyframes blob-in{0%{transform:scale(.2);opacity:0}100%{transform:scale(1);opacity:1}}`}</style>
    </SetupContext.Provider>
  );
}
