"use client";

import { useEffect, useState } from "react";
import { happy, idle, sleepy, smug, surprised, wink, type Expression } from "blobatar/expression";
import { Blobatar } from "@/components/ui/blobatar";

// A BLOBATAR THAT CHANGES ITS MIND (21 Sep 2026).
//
// The static one is the default everywhere and stays that way: a directory
// grid of forty faces all pulling expressions is a slot machine, not a list.
// This is for the few places a page is ABOUT one blobatar - a listing hero,
// an empty chat waiting to be talked to - where a face that never moves
// reads as a picture rather than as somebody.
//
// SIX POSES, NOT FOURTEEN. The roster's other eight are states with meaning
// (`sad`, `mad`, `scared`, `sick`, `shy`, `unsure`, `love`, `thinking`), and
// an agent that looks upset on a timer for no reason is telling the customer
// something untrue about their agent. What cycles here is small talk:
// neutral, pleased, a blink of a wink, a bit smug, mildly surprised, sleepy.
//
// `thinking` IS NOT IN THE CYCLE, deliberately - it is the one pose that
// means something, and the chat pins it while the agent is actually working.
// A pinned pose stops the cycle entirely (see the effect below), so the face
// cannot wander off mid-thought.
const SMALL_TALK: Expression[] = [idle, happy, wink, smug, surprised, sleepy];

/** Long enough that the face is a detail somebody notices twice, not a
 *  flicker they have to look away from. */
const CYCLE_MS = 7_000;

export function LiveBlobatar({
  seed,
  size = 24,
  pinned,
  title,
  className,
}: {
  seed: string;
  size?: number;
  /** A pose to HOLD - `thinking` while a turn is in flight. While this is
   *  set nothing cycles, and clearing it drops the face back into small talk
   *  from wherever the rotation had got to. */
  pinned?: Expression;
  title?: string;
  className?: string;
}) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (pinned) return;
    // Cycling is a repeating visual change, which is exactly what somebody
    // asking for reduced motion is asking to be spared. They keep the
    // blobatar; it just holds one face. Read once per mount rather than
    // watched - the cost of missing a mid-session change here is a face that
    // keeps blinking until the next navigation.
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const timer = setInterval(() => setStep((n) => n + 1), CYCLE_MS);
    return () => clearInterval(timer);
  }, [pinned]);

  return (
    <Blobatar
      seed={seed}
      size={size}
      title={title}
      className={className}
      expression={pinned ?? SMALL_TALK[step % SMALL_TALK.length]}
    />
  );
}
