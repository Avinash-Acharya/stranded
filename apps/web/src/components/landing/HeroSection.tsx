"use client";

import Link from "next/link";
import { agentSeed, SHAPE_TRAIT } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { GeometricBg, Mark, Reveal } from "./HarmonyComponents";

// THE HEADLINE IS THE NAME (21 Sep 2026, second pass).
//
// It was "Your agent / already has / ___" with the third line rotating
// through customers, logins, a paywall, receipts. The rotation was the wrong
// kind of clever: a visitor reads one frame of it, and the frame they land on
// decides what the product sounds like. What replaced it is the plainest
// thing a hero can say - the name, at full size - with the entire claim moved
// into the sentence under it, where a reader can take it in one pass.
//
// THE GLYPH ROW IS THE PRODUCT'S OWN FACE. It was three lucide outlines
// (triangle, square, circle) at 16px, which was a generic "modern brutalist"
// tell and said nothing about what is being sold. These are the same
// blobatars the app draws for every agent, on real `agentSeed` addresses, at
// a size somebody actually sees - so the first mark on the page is the thing
// a customer meets on their own dashboard. They float, gently and out of
// phase (`.hero-float` in globals.css, stood down under reduced motion): the
// package's own idle already breathes and blinks, and this is only the
// drift that keeps the row from reading as three stickers.
//
// AND THEY WEAR THE OLD SHAPES (22 Sep 2026). blobatar's vocabulary has a
// triangle, a boxy and a round in it, so the row can be the same three
// silhouettes the page has always opened on and still be the product's own
// mark rather than a stock icon set. The shape is pinned rather than seeded
// because that is the one thing about these three faces that is a
// composition decision - see SHAPE_TRAIT, and note that nothing in the app
// may do this.
const FACES = [
  { seed: agentSeed("northwind", "lease-review"), traits: SHAPE_TRAIT.triangle },
  { seed: agentSeed("cadence", "weekly-digest"), traits: SHAPE_TRAIT.boxy },
  { seed: agentSeed("harbour", "inbox-triage"), traits: SHAPE_TRAIT.round },
];

export function HeroSection() {
  return (
    <section className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden border-[12px] border-[var(--page-bg)] bg-[var(--page-bg)] text-ink">
      <div className="pointer-events-none fixed inset-0 z-30 m-3 rounded-md border border-ink/12" />

      <GeometricBg />

      <div className="z-10 flex w-full flex-col items-center space-y-8 px-4 text-center">
        {/* Open beta, said once and said first. It is above the glyph row
            rather than in the footnote at the bottom of the hero because a
            visitor deciding whether this is production-ready is deciding it
            in the first two seconds, and a caveat found later reads as one
            that was hidden. The accent square is the only hue in the hero;
            /terms carries the same fact at length, in a warn-toned box. */}
        <Reveal delay={100}>
          <span className="inline-flex items-center gap-2 rounded-full border border-ink/25 px-3 py-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.2em] text-ink/70 md:text-[10px]">
            <span className="h-1 w-1 bg-[var(--accent)]" />
            Open beta
          </span>
        </Reveal>

        <Reveal delay={200}>
          <div className="flex items-end justify-center gap-5 md:gap-8">
            {FACES.map(({ seed, traits }, i) => (
              <span
                key={seed}
                className="hero-float"
                // Out of phase and at slightly different speeds, so the row
                // drifts rather than marching. Inline because three values
                // is not a stylesheet.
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

        <Reveal delay={400} className="w-full">
          <h1 className="mx-auto flex w-full max-w-4xl flex-col items-center text-[15vw] font-thin uppercase leading-[0.85] tracking-tight md:text-[10vw]">
            <span className="block">Stranded</span>
            <span className="block font-normal italic">Agents</span>
          </h1>
        </Reveal>

        <Reveal delay={600}>
          {/* The only body-weight sans above the fold - this is the line that
              makes the hero legible as a product page rather than a poster,
              and since the headline stopped making the claim it is also the
              only place the claim is made. Two marks, no more: what you do
              (build and list, no code) and what you get (all of it).
              CUT TO ONE SENTENCE (22 Sep 2026): the second half listed
              sign-in, paywall, dashboard, model key and gateway, which is
              act one's job - the window two screens down SHOWS the first
              three, and §4 prices them. A hero that also lists them is the
              page making its argument twice before the reader has scrolled
              once. */}
          <p className="mx-auto max-w-2xl text-base font-light leading-relaxed text-ink/70 md:text-lg">
            Build and list your commercial vertical AI agents <Mark>with no code</Mark> while
            you keep <Mark>100% of the revenue</Mark>.
          </p>

          <div className="pointer-events-auto mx-auto mt-10 flex w-full max-w-sm flex-col items-center gap-5 md:mt-12 md:max-w-none md:flex-row md:justify-center md:gap-10">
            {/* Hand-rolled rather than the themed Button so it can carry the
                landing page's own weight and tracking. It runs on --ink /
                --paper, so it inverts with the page like everything else -
                the landing page no longer opts out of the theme system. */}
            <Link href="/signup" className="w-full md:w-auto">
              <span className="block w-full rounded-md border border-ink bg-ink px-10 py-4 text-center font-mono text-xs font-bold uppercase tracking-widest text-paper transition-colors duration-200 hover:bg-transparent hover:text-ink md:text-sm">
                Start free
              </span>
            </Link>

            {/* Points DOWN, not away. The next screen is the customer's own
                dashboard playing itself, which is the one thing that makes
                the sentence above concrete - and a visitor who is not ready
                for /signup is ready for that. Log in lives in the navbar. */}
            <a
              href="#demo"
              className="font-mono text-xs uppercase tracking-[0.15em] text-ink/60 transition-colors duration-200 hover:text-ink"
            >
              See what your customer gets &darr;
            </a>
          </div>
        </Reveal>
      </div>

      {/* Your model, your connections, flat price - the BYO and anti-meter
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
          <span className="mx-2 text-ink/25">·</span> Your own payment gateway
        </p>
      </Reveal>
    </section>
  );
}
