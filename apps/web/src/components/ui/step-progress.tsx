"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

// Visible accumulation (Sep 2026).
//
// Same retention reason as SuccessTick: setup here is long and the payoff is
// at the end, so a person needs to see that they are getting somewhere while
// they are still doing the work. A bar that fills is the cheapest honest
// version of that - it makes "three of four done" a fact on screen instead of
// something they have to hold in their head and guess at.
//
// Two rules this follows, both learned from setup flows that get this wrong:
// the count never changes mid-flow (a step total that grows as you go is
// actively demoralising), and a completed step keeps its tick rather than
// being replaced by the next one, because the ticks are the receipt.

export interface Step {
  id: string;
  label: string;
}

export function StepProgress({
  steps,
  currentIndex,
  className,
}: {
  steps: Step[];
  /** Index of the step being worked on. Everything before it reads as done. */
  currentIndex: number;
  className?: string;
}) {
  const done = Math.min(currentIndex, steps.length);
  const pct = Math.round((done / steps.length) * 100);

  return (
    <div className={className}>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
          Step {Math.min(currentIndex + 1, steps.length)} of {steps.length}
        </span>
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{pct}%</span>
      </div>

      {/* The bar and the step list say the same thing twice on purpose: the bar
          is read at a glance, the list is read when someone wants to know what
          is actually left. */}
      <div
        className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-sunken"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Setup progress"
      >
        <div
          className="h-full rounded-full bg-ok transition-[width] duration-500 ease-out motion-reduce:transition-none"
          style={{ width: `${pct}%` }}
        />
      </div>

      <ol className="flex flex-wrap gap-x-5 gap-y-2">
        {steps.map((step, i) => {
          const isDone = i < currentIndex;
          const isCurrent = i === currentIndex;
          return (
            <li
              key={step.id}
              className={cn(
                "flex items-center gap-1.5 text-[12px]",
                isDone && "text-ok",
                isCurrent && "font-semibold text-foreground",
                !isDone && !isCurrent && "text-muted-foreground/60",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-bold",
                  isDone && "border-ok-line bg-ok-soft",
                  isCurrent && "border-foreground",
                  !isDone && !isCurrent && "border-border-strong",
                )}
              >
                {isDone ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : i + 1}
              </span>
              {step.label}
              {isDone && <span className="sr-only">(done)</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
