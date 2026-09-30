"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

// WHAT THE AGENT DID, IN ORDER (23 Sep 2026).
//
// Both chats already received `stranded_agent_stage` and both rendered it
// the same wrong way: one line of text, replaced in place. A turn that
// searched knowledge, called a vendor and then wrote a note showed three
// labels for a second or two each and left nothing behind - reported as the
// status "wiping out one by one". A person watching a two-minute turn could
// not tell what it had already done, and once the answer landed the whole
// account of the work was gone.
//
// So the stage frames accumulate into a list instead. A finished step keeps
// its place with a tick and the seconds it took; the step in flight carries
// the live clock. The trail survives the end of the turn - it is cleared by
// the NEXT turn starting, not by this one finishing.
//
// THE GENERIC "Thinking…" IS NOT A STEP. The agent sends it after every tool
// result (server.ts's afterToolCall) purely to clear the specific label, so
// keeping it would put a "Thinking…" row between every real pair of steps.
// It is the live row at the bottom instead, which is exactly what it means:
// the model is generating, between or before tools.
const GENERIC_STAGE = "Thinking…";

export type TurnStep = { label: string; startedAt: number; endedAt: number | null };

export function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

/**
 * One stage frame folded into the trail. Pure, and separate from the hook,
 * so the rule that actually has edges - what closes a step, what starts one,
 * what is ignored - is testable without a DOM.
 */
export function applyStage(steps: TurnStep[], stage: string | null, now: number): TurnStep[] {
  const last = steps[steps.length - 1];
  // A repeat of the label already running is the same step, not a second one.
  if (last && last.endedAt === null && last.label === stage) return steps;
  // Any other stage frame closes whatever was open - including the generic
  // one, which is precisely the agent saying "that tool came back".
  const closed =
    last && last.endedAt === null ? [...steps.slice(0, -1), { ...last, endedAt: now }] : steps;
  if (!stage || stage === GENERIC_STAGE) return closed;
  return [...closed, { label: stage, startedAt: now, endedAt: null }];
}

/**
 * Turns the stream of stage labels into the list above.
 *
 * `turnStartedAt` is the reset, and only when it becomes a NEW non-null
 * value: clearing on null would wipe the trail at the end of the very turn
 * it describes, which is the behaviour this replaces.
 */
export function useTurnSteps(
  stage: string | null,
  turnStartedAt: number | null,
  /** Which conversation this trail belongs to. The builder's chat switches
   *  agents without unmounting, and one agent's steps left hanging under
   *  another agent's empty transcript would be an account of work that
   *  never happened here. */
  scope?: string,
): TurnStep[] {
  const [steps, setSteps] = useState<TurnStep[]>([]);
  const turnRef = useRef<number | null>(null);

  // Declared before the stage effect on purpose: a send sets a new
  // `turnStartedAt` and a null `stage` in the same render, and the reset has
  // to land before anything can be appended to the new turn.
  useEffect(() => {
    if (turnStartedAt !== null && turnStartedAt !== turnRef.current) {
      turnRef.current = turnStartedAt;
      setSteps([]);
    }
  }, [turnStartedAt]);

  useEffect(() => {
    setSteps([]);
  }, [scope]);

  useEffect(() => {
    setSteps((current) => applyStage(current, stage, Date.now()));
  }, [stage]);

  return steps;
}

/**
 * The list. `now` comes from the caller's own once-a-second tick rather than
 * a timer in here, so a transcript does not run one interval per turn it has
 * ever shown.
 */
export function TurnSteps({
  steps,
  working,
  stage,
  turnStartedAt,
  now,
  className,
}: {
  steps: TurnStep[];
  working: boolean;
  stage: string | null;
  turnStartedAt: number | null;
  now: number;
  className?: string;
}) {
  const last = steps[steps.length - 1];
  // Between tools (or before the first one) there is no open step, and the
  // model is generating - that is the row that carries the clock.
  const showLive = working && (!last || last.endedAt !== null);
  const liveSince = last?.endedAt ?? turnStartedAt ?? now;
  if (steps.length === 0 && !showLive) return null;

  return (
    <ol className={cn("flex flex-col gap-1.5", className)}>
      {steps.map((step, i) => {
        const open = step.endedAt === null;
        return (
          <li
            key={`${step.startedAt}-${i}`}
            className="flex items-center gap-2 text-[12px] leading-tight"
          >
            {open ? (
              <span
                aria-hidden
                className="inline-block h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent"
              />
            ) : (
              <Check className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
            )}
            <span className={cn("truncate", open ? "text-foreground" : "text-muted-foreground")}>
              {/* "Calling list…" is a thing happening; once it has its tick
                  the ellipsis says it still is. */}
              {open ? step.label : step.label.replace(/…$/, "")}
            </span>
            <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
              {formatElapsed((step.endedAt ?? now) - step.startedAt)}
            </span>
          </li>
        );
      })}
      {showLive && (
        <li className="flex items-center gap-2 text-[12px] leading-tight">
          <span
            aria-hidden
            className="inline-block h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent"
          />
          <span className="truncate text-foreground">{stage ?? GENERIC_STAGE}</span>
          <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
            {formatElapsed(Math.max(0, now - liveSince))}
          </span>
        </li>
      )}
    </ol>
  );
}
