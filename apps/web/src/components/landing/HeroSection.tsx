"use client";

import Link from "next/link";
import { agentSeed, SHAPE_TRAIT } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { BookCallButton, GeometricBg, hand, Reveal } from "./HarmonyComponents";

// THE HEADLINE IS THE ANALOGY (29 Sep 2026). It was "Monetize your AI agent"
// (26 Sep, the "D" rewrite). The owner replaced it with "Gumroad for AI
// agents" and wanted it to be the thing the whole page is remembered by, so
// the wordmark now carries the highlighter "Monetize" used to carry.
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

// GUMROAD FOR AI AGENTS (owner, 29 Sep 2026). It replaced "Monetize your AI
// agent" and the two analogies under it ("Dropshipping for agents", "Shopify
// for agents"): Stranded is closer to Gumroad than to a store builder - you
// make one thing, share one link, and strangers pay you for it. The owner
// asked for Gumroad's own lettering, so the name is their wordmark, drawn
// from assets.gumroad.com/images/logo.svg and filled with currentColor so it
// follows the theme. The font itself is a paid license and is not shipped.
// The heading a screen reader gets says "Gumroad" in words, and the footer
// says we are not affiliated or endorsed. On 30 Sep 2026 it was set as plain
// type for a few hours on a legal note (a lookalike, not the word, is the
// risk); the owner put the wordmark back and kept the fuller disclaimer.
function GumroadWordmark() {
  return (
    <svg
      role="img"
      aria-label="Gumroad"
      viewBox="0 0 157 22"
      className="inline-block h-[0.7em] w-auto align-baseline"
    >
      <path
        fill="currentColor"
        d="M93.293.778c-3.243 0-6.413 2.805-6.777 6.858V1.112h-4.657v19.671h4.714v-9.521c0-2.667 1.979-6.43 6.72-6.43zm49.485 16.856V4.157h2.731c3.641 0 6.599 2.174 6.599 6.63s-2.958 6.847-6.599 6.847zm-4.665 3.152h7.965c4.892 0 10.922-3.043 10.922-9.999 0-6.847-6.03-9.673-10.922-9.673h-7.965zm-17.889-9.78c0-3.587 1.934-6.521 5.12-6.521 3.072 0 4.779 2.934 4.779 6.52 0 3.587-1.707 6.522-4.779 6.522-3.186 0-5.12-2.935-5.12-6.521m-4.779.217c0 5.869 3.186 9.999 8.192 9.999 3.641 0 5.803-2.282 6.941-5.978v5.543h4.664V1.116h-4.664v5.216C129.554 2.855 127.392.79 123.979.79c-5.12 0-8.534 4.456-8.534 10.433M9.216 21.222C3.413 21.222 0 16.766 0 11.223 0 5.463 3.755.79 10.923.79c7.395 0 9.898 4.782 10.012 7.499h-5.347c-.114-1.522-1.48-3.804-4.78-3.804-3.526 0-5.802 2.934-5.802 6.52 0 3.587 2.276 6.522 5.803 6.522 3.186 0 4.551-2.391 5.12-4.782h-5.12v-1.957h10.743v10H16.84v-6.304c-.341 2.282-1.82 6.738-7.623 6.738Zm21.892-.002c-4.437 0-7.168-2.825-7.168-8.477V1.114h4.779v11.63c0 2.934 1.479 4.347 3.982 4.347 4.892 0 6.713-5.76 6.713-9.782V1.114h4.778v19.672h-4.664v-7.282c-.91 4.021-3.414 7.717-8.42 7.717ZM72.741.778c-4.077 0-6.649 3.762-7.488 7.24-.144-4.66-2.544-7.24-6.383-7.24-3.318 0-6.396 2.826-7.195 7.297V1.113h-4.658v19.672h4.718v-7.052c0-1.749.763-8.924 5.512-8.924 3.077 0 3.398 2.651 3.398 6.275v9.701h4.716v-7.052c0-1.749.794-8.924 5.544-8.924 3.074 0 3.392 2.651 3.392 6.275v9.701h4.722V9.15c.022-5.582-2.042-8.37-6.278-8.37Zm30.674 0C97.306.778 93.168 5.353 93.168 11c0 6.221 3.936 10.22 10.247 10.22 6.108 0 10.32-4.574 10.32-10.22 0-6.222-4.013-10.222-10.32-10.222m0 16.96c-3.556 0-5.86-2.875-5.86-6.738s2.312-6.74 5.86-6.74c3.547 0 5.766 2.876 5.766 6.74 0 3.863-2.221 6.739-5.766 6.739Z"
      />
    </svg>
  );
}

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
            <span className="lp-mark px-[0.08em]">
              <GumroadWordmark />
            </span>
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

          {/* PRODUCT HUNT (owner, 30 Sep 2026): their "featured" badge, one
              per theme because theirs is a picture with its own ground. The
              alt drops the tagline's "keep 100%" - landing-copy.test.ts only
              lets that figure stand beside our $2. */}
          <a
            href="https://www.producthunt.com/products/stranded-2?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-stranded-3"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-6"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt="Stranded on Product Hunt"
              width={250}
              height={54}
              className="dark:hidden"
              src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1263193&theme=light&t=1790752020823"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt="Stranded on Product Hunt"
              width={250}
              height={54}
              className="hidden dark:block"
              src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1263193&theme=dark&t=1790752020823"
            />
          </a>

          <p className="mt-14 max-w-xl text-base leading-relaxed text-muted-foreground">
            Gumroad made selling a digital product as easy as sharing a link.{" "}
            <span className="font-semibold text-ink">We&apos;re doing the same for AI agents.</span>
          </p>
        </Reveal>
      </div>
    </section>
  );
}
