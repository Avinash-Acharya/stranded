"use client";

import { useEffect, useState } from "react";
import { Blobatar as AnimatedBlobatar } from "@blobatar/react";
import { happy, idle, sleepy, smug, surprised, wink, type Expression } from "blobatar/expression";
// REQUIRED - nothing animates without it, and the failure mode is a face
// that renders perfectly and never moves. It is the package's own
// stylesheet, imported here rather than in globals.css so a page that never
// draws a live blobatar never carries it.
import "blobatar/motion.css";
import { cn } from "@/lib/utils";

// A BLOBATAR THAT IS ALIVE (21 Sep 2026).
//
// The first version of this cycled expressions on an <img>, which changed
// the pose and animated nothing: a static blobatar is a single <img>, and
// content inside an <img> is an isolated document that CSS cannot reach - no
// breathe, no blink, and an expression change that CUTS rather than morphs.
// That is the package's documented trade and not a bug, so the fix is to
// render the other mode. This component is the one place that does: inline
// SVG, roughly a dozen nodes, which idles (a soft breathe, a bob, a blink,
// the occasional glance) and morphs between poses over 300ms.
//
// The static `Blobatar` stays for the places motion would be a lie about
// how much attention they deserve - a 20px face inside a list row's icon
// slot, where the whole effect is a fraction of a pixel.
//
// SIX POSES, NOT FOURTEEN. The roster's other eight are states with meaning
// (`sad`, `mad`, `scared`, `sick`, `shy`, `unsure`, `love`, `thinking`), and
// an agent that looks upset on a timer for no reason is telling the customer
// something untrue about their agent. What cycles here is small talk:
// neutral, pleased, a blink of a wink, a bit smug, mildly surprised, sleepy.
//
// `thinking` IS NOT IN THE CYCLE, deliberately - it is the one pose that
// means something, and the chat pins it while the agent is actually working.
// A pinned pose stops the cycle entirely, so the face cannot wander off
// mid-thought, and the morph into it is what makes the change readable.
const SMALL_TALK: Expression[] = [idle, happy, wink, smug, surprised, sleepy];

/** Long enough that the face is a detail somebody notices twice, not a
 *  flicker they have to look away from. The morph itself is 300ms. */
const CYCLE_MS = 7_000;

export function LiveBlobatar({
  seed,
  size = 36,
  pinned,
  title,
  motion = "always",
  className,
}: {
  seed: string;
  size?: number;
  /** A pose to HOLD - `thinking` while a turn is in flight. While this is
   *  set nothing cycles, and clearing it drops the face back into small talk
   *  from wherever the rotation had got to. */
  pinned?: Expression;
  title?: string;
  /** "always" for the one face a surface is about; "hover" for a face in a
   *  list, where ambient motion on every row is both visual noise and one
   *  live animation per row. */
  motion?: "always" | "hover";
  className?: string;
}) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (pinned) return;
    // Cycling is a repeating visual change, which is exactly what somebody
    // asking for reduced motion is asking to be spared. The stylesheet
    // already stands the idle loop down for them; this is the half of it
    // that lives in JS. Read once per mount rather than watched - the cost
    // of missing a mid-session change is a face that keeps posing until the
    // next navigation.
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
    <AnimatedBlobatar
      name={seed}
      size={size}
      animate={motion}
      title={title}
      expression={pinned ?? SMALL_TALK[step % SMALL_TALK.length]}
      className={cn("shrink-0 overflow-visible", className)}
    />
  );
}
