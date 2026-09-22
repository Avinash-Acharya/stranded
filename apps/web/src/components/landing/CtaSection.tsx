"use client";

import Link from "next/link";
import { agentSeed, SHAPE_TRAIT } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { GeometricBg, Reveal } from "./HarmonyComponents";

// The same three faces that open the page, closing it. They were the same
// three lucide outlines the hero carried, and they moved together: if the
// first mark on the page is the thing a customer meets on their dashboard,
// the last one has to be as well, or the pair reads as two different
// products. Same seeds, same order.
const FACES = [
  { seed: agentSeed("northwind", "lease-review"), traits: SHAPE_TRAIT.triangle },
  { seed: agentSeed("cadence", "weekly-digest"), traits: SHAPE_TRAIT.boxy },
  { seed: agentSeed("harbour", "inbox-triage"), traits: SHAPE_TRAIT.round },
];

export function CtaSection() {
  return (
    <section className="relative flex min-h-[70vh] flex-col items-center justify-center overflow-hidden bg-band px-6 py-28 text-band-foreground md:py-36">
      <GeometricBg tone="onDark" />

      <div className="relative z-10 flex flex-col items-center text-center">
        <Reveal>
          <div className="mb-10 flex items-end justify-center gap-5 md:gap-7">
            {FACES.map(({ seed, traits }, i) => (
              <span
                key={seed}
                className="hero-float"
                style={{ animationDelay: `${i * 1.4}s`, animationDuration: `${7 + i}s` }}
              >
                <LiveBlobatar
                  seed={seed}
                  traits={traits}
                  size={48}
                  className="md:h-[60px] md:w-[60px]"
                />
              </span>
            ))}
          </div>
        </Reveal>

        <Reveal delay={150}>
          {/* The close of the technical act, and it answers the hero rather
              than repeating it: the hero says your agent already has
              customers, this says the only thing left is to let them in. The
              old pair - "Your team already decided this once / Stop making
              them decide it again" - was the internal-tool product, and it
              was addressed to a buyer this page no longer has. */}
          <h2 className="text-5xl font-thin uppercase leading-[0.95] tracking-tight md:text-8xl">
            Your agent works.
            <br />
            <span className="font-normal italic">Now let it get paid.</span>
          </h2>
        </Reveal>

        <Reveal delay={300}>
          {/* Closer to home than "one evening between the agent on your
              laptop and the first invoice" (22 Sep 2026), which described a
              schedule. This describes the reader: they already did the hard
              part, on their own time, and the thing standing between it and
              a customer is not more work. */}
          <p className="mx-auto mt-8 max-w-md text-lg font-light text-band-foreground/60 md:text-xl">
            The agent on your laptop is already good enough for somebody to pay for.
          </p>

          <div className="mt-12 flex w-full flex-col items-center gap-6 md:flex-row md:justify-center md:gap-10">
            <Link href="/signup" className="w-full max-w-xs md:w-auto">
              <span className="block w-full rounded-md border border-band-foreground bg-band-foreground px-10 py-4 text-center font-mono text-xs font-bold uppercase tracking-widest text-band transition-colors duration-200 hover:bg-transparent hover:text-band-foreground md:text-sm">
                Start free
              </span>
            </Link>

            <Link
              href="/login"
              className="font-mono text-xs uppercase tracking-[0.15em] text-band-foreground/50 transition-colors duration-200 hover:text-band-foreground"
            >
              Log in
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
