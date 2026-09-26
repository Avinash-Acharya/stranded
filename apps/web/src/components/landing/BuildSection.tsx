"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import {
  Check,
  Clock,
  Folder,
  MessageCircle,
  Plug,
  ShieldCheck,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { Reveal, StoryStep, useReveal } from "./HarmonyComponents";

// STEP TWO: HOW YOU BUILD IT (26 Sep 2026, from the storefront direction,
// animated at the owner's request). One 12s loop plays the three cards in
// order - the interview, the tools, going live - so the section shows the
// setup chat rather than describing it.
//
// The clock is React state rather than CSS keyframes because the three cards
// share ONE timeline that resets together; a CSS animation per element with
// its own delay drifts out of step after the first cycle. Before the section
// is on screen, and always under reduced motion, the clock is null and every
// card shows its finished state. The progress bar under the cards is the one
// thing that moves every frame, so it is a CSS sweep of the same period
// (`.lp-progress`) rather than a width written on every tick.
const PERIOD = 12_000;

function useLoop(running: boolean): number | null {
  const reduced = useReducedMotion();
  const [t, setT] = useState<number | null>(null);
  useEffect(() => {
    if (!running || reduced) return;
    const start = performance.now();
    const id = setInterval(() => setT(((performance.now() - start) % PERIOD) / PERIOD), 120);
    return () => clearInterval(id);
  }, [running, reduced]);
  return reduced ? null : t;
}

// What wakes an agent, one icon each. Email is not here on purpose: a
// customer's agent cannot be woken by mail today, and this row is read as a
// list of what their copy can do.
const WAKES: { icon: LucideIcon | "slack"; label: ReactNode }[] = [
  { icon: Clock, label: "Schedule" },
  { icon: Webhook, label: "Webhook" },
  { icon: "slack", label: "Slack" },
  { icon: Plug, label: "MCP call" },
  { icon: MessageCircle, label: "A message" },
  {
    icon: ShieldCheck,
    label: (
      <>
        An approval,
        <br />
        days later
      </>
    ),
  },
];

function Card({
  active,
  step,
  title,
  body,
  children,
}: {
  active: boolean;
  step: string;
  title: string;
  body: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`overflow-hidden rounded-lg border bg-paper shadow-raise transition-colors duration-300 ${
        active ? "border-ink" : "border-ink/15"
      }`}
    >
      <div aria-hidden className="flex h-[216px] flex-col gap-2.5 border-b border-ink/15 bg-sunken p-[18px]">
        {children}
      </div>
      <div className="p-5">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{step}</p>
        <p className="mt-1.5 text-[19px] font-semibold">{title}</p>
        <p className="mt-1.5 text-sm leading-normal text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

const fade = (on: boolean) =>
  `transition-[opacity,transform] duration-300 ${on ? "opacity-100" : "translate-y-1.5 opacity-0"}`;

export function BuildSection() {
  const [ref, visible] = useReveal<HTMLDivElement>();
  const f = useLoop(visible);
  const at = (a: number) => f === null || (f >= a && f < 0.97);
  const between = (a: number, b: number) => f !== null && f >= a && f < b;

  const driveDone = at(0.45);
  const mcpDone = at(0.57);
  const live = at(0.875);
  const pressed = between(0.86, 0.875);

  return (
    <StoryStep
      id="build"
      n="02"
      label="How you build it"
      headline={
        <>
          One chat. <em>No code.</em>
        </>
      }
      lead="Your agent interviews you: model, job, tools, what customers may connect. Each answer is a card you confirm."
    >
      <div ref={ref} className="mt-10 grid grid-cols-1 gap-4 md:mt-11 md:grid-cols-3">
        <Card
          active={between(0, 0.32)}
          step="Step 1"
          title="Describe the job"
          body="Plain English. Bring your own model key; pick the model and effort."
        >
          <div className="flex-1" />
          <div className={`max-w-[240px] rounded-lg border border-ink/15 bg-paper px-3 py-2.5 text-[13px] leading-normal ${fade(at(0.03))}`}>
            What should I do for your customers?
          </div>
          <div className={`max-w-[240px] self-end rounded-lg bg-ink px-3 py-2.5 text-[13px] leading-normal text-paper ${fade(at(0.13))}`}>
            Flag lease renewals in their Drive before the notice deadline.
          </div>
          <span className={`inline-flex h-7 items-center gap-1.5 self-start rounded-full bg-ok-soft px-2.5 text-xs text-[var(--ok)] ${fade(at(0.23))}`}>
            <Check className="h-3.5 w-3.5" strokeWidth={2} />
            Job saved
          </span>
        </Card>

        <Card
          active={between(0.33, 0.65)}
          step="Step 2"
          title="Plug in tools"
          body="Any MCP server, or your own OAuth app. Customers bring their own accounts."
        >
          <div className="flex flex-1 flex-col justify-center gap-2.5">
            <div className={`flex items-center gap-2.5 rounded-lg border border-ink/15 bg-paper p-3 ${fade(at(0.37))}`}>
              <Folder className="h-[18px] w-[18px] shrink-0" strokeWidth={1.5} />
              <span className="flex-1 text-[13px] leading-snug">
                Google Drive
                <br />
                <span className="text-xs text-muted-foreground">customers connect theirs</span>
              </span>
              <Status done={driveDone} label="Offered" />
            </div>
            <div className={`flex items-center gap-2.5 rounded-lg border border-ink/15 bg-paper p-3 ${fade(at(0.47))}`}>
              <Plug className="h-[18px] w-[18px] shrink-0" strokeWidth={1.5} />
              <span className="min-w-0 flex-1 truncate font-mono text-[11px]">your-server.dev/mcp</span>
              <Status done={mcpDone} label="Connected" />
            </div>
          </div>
        </Card>

        <Card
          active={between(0.66, 0.98)}
          step="Step 3"
          title="Price it, go live"
          body="Paste your payment link per tier. Your page and share card are ready."
        >
          <div className="flex flex-1 flex-col justify-center gap-2">
            {[
              [0.69, "Listing drafted by the agent"],
              [0.73, "Pro tier · your payment link"],
              [0.77, "Tried it as a customer"],
            ].map(([a, text]) => (
              <p key={text} className={`flex items-center gap-2 text-[13px] ${fade(at(a as number))}`}>
                <Check className="h-[15px] w-[15px] text-[var(--ok)]" strokeWidth={2} />
                {text}
              </p>
            ))}
            <div
              className={`mt-1.5 grid h-[38px] place-items-center rounded-md text-sm font-medium transition-[background-color,transform,opacity] duration-200 ${
                live ? "bg-[var(--ok)] text-paper" : "bg-ink text-paper"
              } ${pressed ? "scale-[0.96]" : ""} ${at(0.81) ? "opacity-100" : "opacity-0"}`}
            >
              {live ? "Live" : "Go live"}
            </div>
            <div className={`flex h-7 items-center justify-center rounded-md border border-ink/15 bg-paper font-mono text-[11px] text-muted-foreground ${fade(at(0.88))}`}>
              stranded.page/northwind/lease-review
            </div>
          </div>
        </Card>
      </div>

      <div aria-hidden className="mt-4 h-0.5 overflow-hidden rounded-sm bg-ink/10">
        <div className={`h-0.5 origin-left bg-ink ${visible ? "lp-progress" : ""}`} />
      </div>

      <Reveal delay={100}>
        <div className="mt-9 flex flex-col gap-6 md:flex-row md:items-center md:gap-8">
          <p className="w-24 shrink-0 font-mono text-[11px] font-semibold uppercase leading-[1.7] tracking-[0.16em]">
            It wakes on its own
          </p>
          <ul className="grid flex-1 grid-cols-3 gap-y-6 sm:grid-cols-6">
            {WAKES.map(({ icon: Icon, label }, i) => (
              <li key={i} className="flex flex-col items-center gap-2.5 text-center">
                <span
                  className="lp-wake flex h-12 w-12 items-center justify-center rounded-full bg-sunken text-ink"
                  style={{ animationDelay: `${i}s` } as CSSProperties}
                >
                  {Icon === "slack" ? (
                    <BrandMark brand="slack" className="h-5 w-5" />
                  ) : (
                    <Icon className="h-5 w-5" strokeWidth={1.5} />
                  )}
                </span>
                <span className="text-[13px] leading-snug">{label}</span>
              </li>
            ))}
          </ul>
        </div>
      </Reveal>
    </StoryStep>
  );
}

function Status({ done, label }: { done: boolean; label: string }) {
  return (
    <span className={`whitespace-nowrap text-xs ${done ? "text-[var(--ok)]" : "text-muted-foreground"}`}>
      {done ? label : "Connecting…"}
    </span>
  );
}
