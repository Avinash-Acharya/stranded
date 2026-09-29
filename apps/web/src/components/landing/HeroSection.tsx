"use client";

import Link from "next/link";
import { agentSeed, SHAPE_TRAIT } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { BookCallButton, GeometricBg, hand, Reveal } from "./HarmonyComponents";

// THE HEADLINE IS THE ANALOGY (29 Sep 2026). It was "Monetize your AI agent"
// (26 Sep, the "D" rewrite). The owner replaced it with "Gumroad for AI
// agents": Stranded is closer to Gumroad than to a store builder - you make
// one thing, share one link, and strangers pay you for it. It replaced the two
// analogies under the old headline ("Dropshipping for agents", "Shopify for
// agents") too.
//
// "GUMROAD" IS PLAIN TYPE, in our headline font at the line's own weight, with
// no highlighter (owner, 30 Sep 2026). For one day it was Gumroad's own
// wordmark on the bar; the legal problem with a comparison is a LOOKALIKE,
// not the word, so the logo went and the word stayed. Do not bring back their
// lettering, their colours or a bar that makes the name read as a brand
// lockup. The footer carries the trademark disclaimer.
//
// THE NAME IS PENCILLED IN rather than set in the line. "Gumroad for
// stranded AI agents" is the joke and the positioning at once - the agent that
// works on your laptop and has nowhere to go - but a headline that has to be
// parsed around a proper noun is a worse headline. So it is a proofreader's
// insertion: a caret in the gap and the word written underneath, drawn after
// the line has landed. Everything in that note is sized in em, so it scales
// with the headline at every breakpoint rather than being re-placed per
// screen. It is aria-hidden; the heading a screen reader gets is the plain
// one.
//
// THE THREE FACES AND THE THREE RINGS stay from the page this replaced -
// the owner asked for both by name. The faces wear the old silhouettes
// (SHAPE_TRAIT; nothing in the app may pin a shape) and the rings are
// GeometricBg unchanged.
const FACES = [
  { seed: agentSeed("northwind", "lease-review"), traits: SHAPE_TRAIT.triangle },
  { seed: agentSeed("cadence", "weekly-digest"), traits: SHAPE_TRAIT.boxy },
  { seed: agentSeed("harbour", "inbox-triage"), traits: SHAPE_TRAIT.round },
];

function StrandedInsert() {
  return (
    <span className="relative">
      {" "}
      <span aria-hidden className="pointer-events-none absolute left-1/2 top-[0.99em] h-0 w-0">
        <svg
          viewBox="0 0 160 80"
          fill="none"
          className="absolute left-[-1.45em] top-0 h-[0.8em] w-[1.6em] overflow-visible text-[var(--accent)]"
        >
          <path
            className="lp-draw"
            pathLength={1}
            d="M132 17 Q139 9 145 1 Q151 9 158 17"
            stroke="currentColor"
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            className="lp-draw"
            pathLength={1}
            d="M88 50 C 108 58, 136 50, 144 22"
            stroke="currentColor"
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        </svg>
        <span
          // Its own em is 0.42 of the headline's, hence the larger offsets.
          className={`lp-pop absolute left-[-4.75em] top-[0.62em] rotate-[-6deg] text-[0.42em] leading-none tracking-normal text-[var(--accent)] ${hand.className}`}
        >
          stranded
        </span>
      </span>
    </span>
  );
}

export function HeroSection() {
  return (
    <section className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[var(--page-bg)] px-4 pb-20 pt-28 text-center text-ink md:pt-32">
      <GeometricBg />

      <div className="relative z-10 flex w-full flex-col items-center">
        <Reveal atLoad delay={100}>
          <div className="flex items-end justify-center gap-5 md:gap-8">
            {FACES.map(({ seed, traits }, i) => (
              <span
                key={seed}
                className="hero-float"
                // Out of phase and at slightly different speeds, so the row
                // drifts rather than marching.
                style={{ animationDelay: `${i * 1.4}s`, animationDuration: `${7 + i}s` }}
              >
                <LiveBlobatar
                  seed={seed}
                  traits={traits}
                  size={56}
                  className="md:h-[72px] md:w-[72px]"
                />
              </span>
            ))}
          </div>
        </Reveal>

        <Reveal atLoad delay={250} className="w-full">
          <h1 className="mt-8 pb-[0.75em] text-[13vw] font-light leading-[0.98] tracking-[-0.045em] sm:text-7xl md:text-8xl lg:text-[108px]">
            Gumroad
            <br />
            for
            <StrandedInsert />
            AI agents.
          </h1>
        </Reveal>

        <Reveal atLoad delay={400} className="flex w-full flex-col items-center">
          <p className="max-w-[720px] text-lg leading-relaxed text-muted-foreground md:text-xl">
            Build a domain-specific AI agent in 10 minutes. No code, just chat.{" "}
            <span className="text-ink">Get a link and start selling.</span>
          </p>

          <div className="mt-9 flex w-full max-w-sm flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row">
            <Link
              href="/signup"
              className="inline-flex h-[52px] items-center justify-center rounded-md bg-ink px-8 text-[15px] font-medium text-paper transition-opacity hover:opacity-85"
            >
              Start free
            </Link>
            <BookCallButton className="h-[52px] border-ink/15 bg-paper text-ink hover:border-ink/40" />
          </div>

          <p className="mt-14 max-w-xl text-base leading-relaxed text-muted-foreground">
            Gumroad made selling a digital product as easy as sharing a link.{" "}
            <span className="font-semibold text-ink">We&apos;re doing the same for AI agents.</span>
          </p>
        </Reveal>
      </div>
    </section>
  );
}
