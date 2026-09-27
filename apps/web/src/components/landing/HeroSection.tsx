"use client";

import Link from "next/link";
import { ArrowDown, Package, Store, type LucideIcon } from "lucide-react";
import { agentSeed, SHAPE_TRAIT } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { GeometricBg, hand, Reveal } from "./HarmonyComponents";

// THE HEADLINE IS THE VERB (26 Sep 2026, the "D" rewrite).
//
// It was the name, "Stranded Agents", with the claim moved into the sentence
// underneath. The owner's pick from three drawn directions was "Monetize your
// AI agent": it says who this is for (somebody who already has an agent) and
// what they get (paid) before a visitor has read anything else. "Monetize"
// carries the page's highlighter because it is the word a builder would
// repeat to somebody else.
//
// THE NAME IS PENCILLED IN rather than set in the line. "Monetize your
// stranded AI agent" is the joke and the positioning at once - the agent that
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

// Two analogies a builder already understands, said once. They were pills,
// and pills under a headline read as filter chips somebody could click.
const ANALOGIES: { icon: LucideIcon; title: string; line: string }[] = [
  { icon: Package, title: "Dropshipping for agents", line: "You sell, we fulfil." },
  { icon: Store, title: "Shopify for agents", line: "Your store, your checkout." },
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
            <span className="lp-mark font-semibold">Monetize</span>
            <br />
            your
            <StrandedInsert />
            AI agent.
          </h1>
        </Reveal>

        <Reveal atLoad delay={400} className="flex w-full flex-col items-center">
          {/* "You build none of it" was here and was wrong (owner, 26 Sep
              2026): the builder builds the agent, which is the one part
              that is theirs. What they do not build is everything a
              stranger needs before paying for it. */}
          <p className="max-w-[720px] text-lg leading-relaxed text-muted-foreground md:text-xl">
            You build the agent and share one link. Every customer signs in, pays you on your
            own checkout and gets a private copy of it. We run all of that.
          </p>

          <div className="mt-9 flex w-full max-w-sm flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row">
            <Link
              href="/signup"
              className="inline-flex h-[52px] items-center justify-center rounded-md bg-ink px-8 text-[15px] font-medium text-paper transition-opacity hover:opacity-85"
            >
              Start free
            </Link>
            <a
              href="#how"
              className="inline-flex h-[52px] items-center justify-center gap-2 rounded-md border border-ink/15 bg-paper px-6 text-[15px] text-ink transition-colors hover:border-ink/40"
            >
              See a copy ship
              <ArrowDown className="h-4 w-4" strokeWidth={1.75} />
            </a>
          </div>

          <div className="mt-14 grid w-full max-w-2xl grid-cols-1 gap-5 text-left sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-ink/15">
            {ANALOGIES.map(({ icon: Icon, title, line }) => (
              <div key={title} className="flex items-center gap-4 sm:px-8">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-ink/15 bg-paper">
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.5} />
                </span>
                <span className="text-sm leading-snug">
                  <span className="block font-semibold">{title}</span>
                  <span className="text-muted-foreground">{line}</span>
                </span>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
