"use client";

import Link from "next/link";
import { agentSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { FREE_PRO } from "@/lib/free-pro";
import { GeometricBg, Reveal } from "./HarmonyComponents";

// The same three faces that open the page, closing it. They were the same
// three lucide outlines the hero carried, and they moved together: if the
// first mark on the page is the thing a customer meets on their dashboard,
// the last one has to be as well, or the pair reads as two different
// products. Same seeds, same order.
const FACES = [
  agentSeed("northwind", "lease-review"),
  agentSeed("cadence", "weekly-digest"),
  agentSeed("harbour", "inbox-triage"),
];

export function CtaSection() {
  return (
    <section className="relative flex min-h-[70vh] flex-col items-center justify-center overflow-hidden bg-band px-6 py-28 text-band-foreground md:py-36">
      <GeometricBg tone="onDark" />

      <div className="relative z-10 flex flex-col items-center text-center">
        <Reveal>
          <div className="mb-10 flex items-end justify-center gap-5 md:gap-7">
            {FACES.map((seed, i) => (
              <span
                key={seed}
                className="hero-float"
                style={{ animationDelay: `${i * 1.4}s`, animationDuration: `${7 + i}s` }}
              >
                <LiveBlobatar seed={seed} size={48} className="md:h-[60px] md:w-[60px]" />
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
          <p className="mx-auto mt-8 max-w-md text-lg font-light text-band-foreground/60 md:text-xl">
            One evening between the agent on your laptop and the first invoice.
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

        <Reveal delay={450}>
          <p className="mt-14 font-mono text-[9px] uppercase tracking-[0.2em] text-band-foreground/35 md:text-[11px] md:tracking-[0.3em]">
            {/* Was "Free forever for one person", which described the free
                tier - 1 agent, 1 person - and nothing writes that tier: every
                account is created on Pro (plan.ts's DEFAULT_PLAN). It undersold
                the product to the one reader who had got this far. */}
            Free {FREE_PRO.tier} until {FREE_PRO.untilShort}{" "}
            <span className="mx-2 text-band-foreground/20">·</span> No card
            <span className="mx-2 text-band-foreground/20">·</span> Your keys, your gateway
          </p>
        </Reveal>
      </div>
    </section>
  );
}
