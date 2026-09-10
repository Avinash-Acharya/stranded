"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Circle, Square, Triangle } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { GeometricBg, Mark, Reveal } from "./HarmonyComponents";

// The headline is "Your agents / never ___" with the last word on rotation.
// One word per pillar: always-on execution, flat pricing, shared memory, BYOK.
// Keep them short — they share a centred line with the two above them.
const NEVER = ["sleep.", "meter you.", "forget.", "lock you in."] as const;

const ROTATE_MS = 2400;

function RotatingWord() {
  const [index, setIndex] = useState(0);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) return;
    const id = setInterval(() => setIndex((v) => (v + 1) % NEVER.length), ROTATE_MS);
    return () => clearInterval(id);
  }, [reducedMotion]);

  // Uppercase has no descenders, so a box just under 1em clips nothing while
  // still hiding the word sliding in from below and the last one leaving above.
  return (
    <span className="relative block h-[0.95em] w-full overflow-hidden">
      <AnimatePresence initial={false}>
        <motion.span
          key={index}
          className="absolute inset-x-0 block font-normal italic"
          initial={{ y: "100%" }}
          animate={{ y: "0%" }}
          exit={{ y: "-100%" }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          {NEVER[index]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function HeroSection() {
  return (
    <section className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden border-[12px] border-[var(--page-bg)] bg-[var(--page-bg)] text-ink">
      <div className="pointer-events-none fixed inset-0 z-30 m-3 border border-ink" />

      <GeometricBg />

      <div className="z-10 flex w-full flex-col items-center space-y-8 px-4 text-center">
        {/* Open beta, said once and said first. It is above the glyph row
            rather than in the footnote at the bottom of the hero because a
            visitor deciding whether this is production-ready is deciding it
            in the first two seconds, and a caveat found later reads as one
            that was hidden. The accent square is the only hue in the hero;
            /terms carries the same fact at length, in a warn-toned box. */}
        <Reveal delay={100}>
          <span className="inline-flex items-center gap-2 border border-ink px-3 py-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.2em] text-ink/70 md:text-[10px]">
            <span className="h-1 w-1 bg-[var(--accent)]" />
            Open beta
          </span>
        </Reveal>

        <Reveal delay={200}>
          <div className="flex justify-center gap-4">
            <Triangle className="h-4 w-4 stroke-ink" strokeWidth={2} />
            <Square className="h-4 w-4 stroke-ink" strokeWidth={2} />
            <Circle className="h-4 w-4 stroke-ink" strokeWidth={2} />
          </div>
        </Reveal>

        <Reveal delay={400} className="w-full">
          {/* Scaled to the longest rotating word, not to a single short one. */}
          <h1 className="mx-auto flex w-full max-w-4xl flex-col items-center text-[11vw] font-thin uppercase leading-[0.9] tracking-tight sm:text-[9vw] md:text-[7.5vw]">
            <span className="block">Your agents</span>
            <span className="block">never</span>
            <RotatingWord />
          </h1>
        </Reveal>

        <Reveal delay={600}>
          {/* The only body-weight sans above the fold — this is the line that
              makes the hero legible as a product page rather than a poster. */}
          <p className="mx-auto max-w-2xl text-base font-light leading-relaxed text-ink/70 md:text-lg">
            <Mark>A fleet of background agents for your team</Mark> and their coding agent,
            sharing <Mark>one memory</Mark>. Flat price, no per-seat, no per-run.
          </p>

          <div className="pointer-events-auto mx-auto mt-10 flex w-full max-w-sm flex-col items-center gap-5 md:mt-12 md:max-w-none md:flex-row md:justify-center md:gap-10">
            {/* Hand-rolled rather than the themed Button so it can carry the
                landing page's own weight and tracking. It runs on --ink /
                --paper, so it inverts with the page like everything else -
                the landing page no longer opts out of the theme system. */}
            <Link href="/signup" className="w-full md:w-auto">
              <span className="block w-full border border-ink bg-ink px-10 py-4 text-center font-mono text-xs font-bold uppercase tracking-widest text-paper transition-colors duration-200 hover:bg-transparent hover:text-ink md:text-sm">
                Start free
              </span>
            </Link>

            <Link
              href="/login"
              className="font-mono text-xs uppercase tracking-[0.15em] text-ink/60 transition-colors duration-200 hover:text-ink"
            >
              Log in
            </Link>
          </div>
        </Reveal>
      </div>

      {/* Your model, your connections, flat price — the BYO and anti-meter
          points, stated once, quietly.
          Positioning lives on the Reveal itself: its translateY transform makes
          it a containing block, so an absolute child would anchor to it, not
          to the section. */}
      <Reveal
        delay={800}
        className="pb-safe absolute bottom-6 left-0 right-0 z-20 flex justify-center px-6 md:bottom-10"
      >
        <p className="text-center font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground md:text-[11px] md:tracking-[0.3em]">
          Bring your own model <span className="mx-2 text-ink/25">·</span> Your own MCP servers
          <span className="mx-2 text-ink/25">·</span> No per-seat, no per-run
        </p>
      </Reveal>
    </section>
  );
}
