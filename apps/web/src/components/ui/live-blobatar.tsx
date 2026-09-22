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
 *  flicker they have to look away from. The morph itself is 300ms. The
 *  actual period is this give or take `CYCLE_JITTER_MS`, per name. */
const CYCLE_MS = 7_000;
const CYCLE_JITTER_MS = 2_500;

/**
 * EVERY BLOBATAR ON A PAGE HAD THE SAME IDEA AT THE SAME MOMENT. The cycle
 * started at index 0 and ticked on a fixed interval from mount, so a sidebar,
 * a card grid and a transcript all posed in unison - a drill team, which is
 * exactly what the package's own motion layer avoids by drawing every timing
 * from the name.
 *
 * So this does the same thing, from the same input: a name decides where in
 * the rotation it starts, how long it holds a pose, and how far into the
 * first one it already is when the page loads. Deterministic rather than
 * `Math.random()`, which matters twice - the same face behaves the same way
 * every visit, and the first render matches on the server and the client.
 *
 * FNV-1a over the code units. Thirteen lines beats a dependency, and nothing
 * here is security-sensitive: the only requirement is that two names that
 * differ land somewhere different.
 */
export function hashSeed(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Where one name sits in the rotation, how long it holds a pose, and how
 *  far into its first one it already is when the page opens - so a grid that
 *  mounts in a single frame does not also turn over in a single frame. */
export function cycleFor(seed: string): { start: number; period: number; offset: number } {
  const hash = hashSeed(seed);
  const period = CYCLE_MS + ((hash >>> 8) % (CYCLE_JITTER_MS * 2)) - CYCLE_JITTER_MS;
  return {
    start: hash % SMALL_TALK.length,
    period,
    offset: (hash >>> 16) % period,
  };
}

export function LiveBlobatar({
  seed,
  size = 36,
  pinned,
  traits,
  title,
  className,
}: {
  seed: string;
  size?: number;
  /** A pose to HOLD - `thinking` while a turn is in flight. While this is
   *  set nothing cycles, and clearing it drops the face back into small talk
   *  from wherever the rotation had got to. */
  pinned?: Expression;
  /** Trait positions the seed does not get to decide - in practice only
   *  `SHAPE_TRAIT`, and only on the landing page. See the note beside it in
   *  `blobatar.tsx`: a face that stands for a real agent must come entirely
   *  from that agent's address. */
  traits?: Record<string, number | number[]>;
  title?: string;
  className?: string;
}) {
  // Computed per render rather than memoised: two multiplies and three
  // modulos over a string this component already holds.
  const { start, period, offset } = cycleFor(seed);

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
    // Two timers, not one: the first fire lands at this name's own offset
    // into the period, and only then does it settle into its own rhythm. One
    // interval alone would still have every blobatar mounted in the same
    // frame turning over in the same frame, just at different rates.
    let interval: ReturnType<typeof setInterval> | undefined;
    const lead = setTimeout(() => {
      setStep((n) => n + 1);
      interval = setInterval(() => setStep((n) => n + 1), period);
    }, period - offset);
    return () => {
      clearTimeout(lead);
      if (interval) clearInterval(interval);
    };
  }, [pinned, period, offset]);

  return (
    <AnimatedBlobatar
      name={seed}
      size={size}
      // ALWAYS, NEVER "hover" (21 Sep 2026). The package's hover mode leaves
      // `--mo-amp` at 0 until the pointer is over the face, and `--mo-amp` is
      // the multiplier on EVERY idle channel - breathe, bob, blink, saccade.
      // So a `motion="hover"` blobatar is a static drawing that morphs
      // between poses on the timer and does nothing in between, which is
      // exactly the report: expressions changing, nothing alive. It also
      // never moves at all on a touch screen, where there is no hover.
      animate="always"
      traits={traits}
      title={title}
      expression={pinned ?? SMALL_TALK[(start + step) % SMALL_TALK.length]}
      className={cn("shrink-0 overflow-visible", className)}
    />
  );
}
