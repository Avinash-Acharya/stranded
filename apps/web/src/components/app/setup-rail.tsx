"use client";

import { Check } from "lucide-react";
import { SETUP_STEPS, type SetupJourney, type SetupStep } from "@/lib/agent-config";
import { cn } from "@/lib/utils";

// THE PROGRESS RAIL (23 Sep 2026). Bigger and plainer than the mockup's -
// "the stages are hard to read" was the owner's note on it: sans, 13px,
// full contrast for the step you are on.

const LABEL: Record<SetupStep, string> = {
  name: "Name",
  brain: "Brain",
  job: "Job",
  tools: "Tools",
  customers: "Customers",
};

/**
 * Status for every step. A step the model forgot to mark still counts as
 * passed once any later step has moved - the rail follows the conversation
 * rather than stalling on a missed call.
 */
export function railState(
  journey: SetupJourney | null,
  brainDone: boolean,
): { status: Record<SetupStep, "done" | "skipped" | "current" | "todo">; finished: number } {
  const progress = { ...(journey?.progress ?? {}), name: "done" as const };
  if (brainDone) progress.brain = "done";
  let lastMoved = -1;
  SETUP_STEPS.forEach((s, i) => {
    if (progress[s]) lastMoved = i;
  });
  const status = {} as Record<SetupStep, "done" | "skipped" | "current" | "todo">;
  let finished = 0;
  SETUP_STEPS.forEach((s, i) => {
    const p = progress[s];
    if (p === "done" || (!p && i < lastMoved)) status[s] = "done";
    else if (p === "skipped") status[s] = "skipped";
    else status[s] = i === lastMoved + 1 ? "current" : "todo";
    if (status[s] === "done" || status[s] === "skipped") finished++;
  });
  return { status, finished };
}

export function SetupRail({
  journey,
  brainDone,
  compact = false,
}: {
  journey: SetupJourney | null;
  brainDone: boolean;
  /** One row under the title, beside the face: no "Setting up" line. */
  compact?: boolean;
}) {
  const { status, finished } = railState(journey, brainDone);
  return (
    <div className="w-full max-w-3xl">
      {!compact && (
        <div className="mb-2 flex items-center justify-between px-1 text-[13px]">
          <span className="font-medium text-foreground">Setting up</span>
          <span className="font-mono tabular-nums text-muted-foreground">
            {finished}/{SETUP_STEPS.length}
          </span>
        </div>
      )}
      <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", compact && "mt-1.5")}>
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-700 ease-out"
          style={{ width: `${(finished / SETUP_STEPS.length) * 100}%` }}
        />
      </div>
      <ol className={cn("flex gap-1 overflow-x-auto pb-1 [scrollbar-width:none]", compact ? "-ml-2 mt-1" : "mt-3")}>
        {SETUP_STEPS.map((s) => {
          const st = status[s];
          return (
            <li
              key={s}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[13px] transition-colors",
                st === "current" && "bg-accent/15 font-semibold text-foreground",
                st === "done" && "text-foreground/80",
                st === "skipped" && "text-muted-foreground line-through decoration-muted-foreground/50",
                st === "todo" && "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex h-4 w-4 items-center justify-center rounded-full",
                  st === "done" && "bg-ok text-background motion-safe:animate-[pop_300ms_ease-out]",
                  st === "current" && "bg-accent motion-safe:animate-pulse",
                  (st === "todo" || st === "skipped") && "bg-muted ring-1 ring-inset ring-border",
                )}
              >
                {st === "done" && <Check className="h-2.5 w-2.5" strokeWidth={3.5} />}
              </span>
              {/* Beside the face on a phone the five labels do not fit: only
                  the step you are on keeps its word on screen. */}
              <span className={cn(compact && st !== "current" && "max-sm:sr-only")}>{LABEL[s]}</span>
            </li>
          );
        })}
      </ol>
      <style>{`@keyframes pop{0%{transform:scale(.4)}70%{transform:scale(1.25)}100%{transform:scale(1)}}`}</style>
    </div>
  );
}

/** The payoff for a big moment (a brain, going live): one soft ring that
 *  ripples out from the agent's face and fades. Deliberately quiet - no
 *  confetti (owner, 23 Sep 2026: "professional but satisfying"). Nothing at
 *  all under prefers-reduced-motion. */
export function Ripple({ burst }: { burst: number }) {
  if (burst === 0) return null;
  return (
    <span key={burst} aria-hidden className="pointer-events-none absolute inset-0 motion-reduce:hidden">
      <span className="absolute inset-0 rounded-full border-2 border-accent/60 [animation:ripple_1100ms_cubic-bezier(.2,.7,.3,1)_forwards]" />
      <span className="absolute inset-0 rounded-full border border-accent/40 [animation:ripple_1100ms_180ms_cubic-bezier(.2,.7,.3,1)_forwards] opacity-0" />
      <style>{`@keyframes ripple{0%{transform:scale(.9);opacity:.9}100%{transform:scale(1.9);opacity:0}}`}</style>
    </span>
  );
}
