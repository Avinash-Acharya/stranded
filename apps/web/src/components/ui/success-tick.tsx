"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// The payoff moment (Sep 2026).
//
// This exists for a retention reason, not a decorative one, and the reason is
// worth keeping next to the code: Stranded's value only arrives *after* a long
// manual setup — an LLM key, an agent, MCP connections, a trigger. Everything
// before that is work the person does for a promise. The owner's framing: give
// them dopamine along the way so they stay, because a user who quits at step 3
// of 5 never sees the product they signed up for.
//
// So the rule for using this: fire it on every crucial step, not only at the
// end, and say what that step *unlocked* rather than that it succeeded.
// "Connected" is a receipt. "Your agent can read GitHub issues now" is a
// payout. Prefer the payout — that's the `unlocked` prop.
//
// The tick is drawn, not faded in: a stroke-dashoffset sweep reads as
// *something happening* in a way an opacity change does not, which is the
// entire point. Green comes from --ok, never a literal — a green thing in this
// product means a working thing (globals.css), and this is the most literal
// possible case of that.

export function SuccessTick({
  size = 44,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      {/* The ring that pulses outward once. Sits behind the mark and is purely
          the "something just landed" cue. */}
      <span
        aria-hidden
        className="absolute inset-0 rounded-full border-2 border-ok-line motion-safe:animate-tick-ring"
      />
      <svg
        viewBox="0 0 52 52"
        className="relative h-full w-full"
        role="img"
        aria-label="Done"
        fill="none"
      >
        <circle
          cx="26"
          cy="26"
          r="24"
          className="stroke-ok-line"
          strokeWidth="2"
          // 151 ≈ 2πr at r=24. Drawn clockwise before the check lands on it.
          strokeDasharray="151"
          strokeDashoffset="151"
          style={{ animation: "tick-circle 480ms cubic-bezier(0.65,0,0.45,1) forwards" }}
        />
        <path
          d="M14 27.5 L22.5 36 L38 18"
          className="stroke-ok"
          strokeWidth="3.5"
          strokeLinecap="square"
          strokeLinejoin="miter"
          strokeDasharray="48"
          strokeDashoffset="48"
          style={{ animation: "tick-check 320ms cubic-bezier(0.65,0,0.45,1) 360ms forwards" }}
        />
      </svg>
    </span>
  );
}

/**
 * The tick plus its copy, which is the form almost every call site wants.
 *
 * `unlocked` is the half that does the retention work — what the person can do
 * now that they could not do a second ago. Omit it only when there genuinely
 * isn't one.
 */
export function SuccessNote({
  title,
  unlocked,
  action,
  className,
}: {
  title: string;
  unlocked?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      // role=status, not alert: this is good news, and an alert interrupts a
      // screen reader mid-sentence to say so.
      role="status"
      className={cn(
        "flex items-start gap-4 rounded-lg border border-ok-line bg-ok-soft p-4",
        className,
      )}
    >
      <SuccessTick size={36} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {unlocked && (
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{unlocked}</p>
        )}
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}

/**
 * A one-shot celebration that shows for a beat and then gets out of the way.
 *
 * Steps that keep a permanent "done" banner turn the page into a wall of old
 * receipts by step four — the reward should be the moment, not the residue.
 * Returns nothing once elapsed.
 */
export function SuccessFlash({
  title,
  unlocked,
  ms = 6000,
  className,
}: {
  title: string;
  unlocked?: ReactNode;
  ms?: number;
  className?: string;
}) {
  const [show, setShow] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setShow(false), ms);
    return () => clearTimeout(id);
  }, [ms]);
  if (!show) return null;
  return <SuccessNote title={title} unlocked={unlocked} className={className} />;
}
