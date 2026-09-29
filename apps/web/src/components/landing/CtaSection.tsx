"use client";

import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { getCalApi } from "@calcom/embed-react";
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

// The owner's Cal.com booking page (30 Sep 2026). A MODAL on click, not the
// inline month view Cal's snippet draws: an iframe calendar on the page
// would load cal.com for every visitor and sit on the dark close as a slab.
// getCalApi fetches Cal's embed.js the first time somebody asks for it.
const CAL = { namespace: "30min", link: "avinash-acharya-tdnitp/30min" };

async function bookCall() {
  const cal = await getCalApi({ namespace: CAL.namespace });
  cal("ui", { hideEventTypeDetails: false, layout: "month_view" });
  cal("modal", { calLink: CAL.link, config: { layout: "month_view", useSlotsViewOnSmallScreen: "true" } });
}

export function CtaSection() {
  return (
    <section className="relative mt-24 flex min-h-[70vh] flex-col items-center justify-center overflow-hidden bg-band px-6 py-24 text-band-foreground md:mt-36 md:py-28">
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
          {/* The close answers the hero: the hero says monetize it, this
              says the agent is already good enough to be paid for. "Your
              turn" and "Share your first link" come from the timeline
              direction (owner, 26 Sep 2026) - the one action this page
              exists to get is a builder sending their link to somebody. */}
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-band-foreground/55">
            Your turn
          </p>
          <h2 className="mt-5 text-5xl font-light leading-none tracking-[-0.045em] md:text-[88px] [&_em]:font-semibold">
            Your agent works.
            <br />
            <em>Now let it get paid.</em>
          </h2>
        </Reveal>

        <Reveal delay={300}>
          <p className="mx-auto mt-7 max-w-md text-lg text-band-foreground/70 md:text-xl">
            Share your first link.
          </p>

          <div className="mt-10 flex w-full flex-col items-center gap-3 sm:flex-row sm:justify-center">
            <Link
              href="/signup"
              className="inline-flex h-[52px] w-full max-w-xs items-center justify-center rounded-md bg-band-foreground px-8 text-[15px] font-medium text-band transition-opacity hover:opacity-85 sm:w-auto"
            >
              Start free
            </Link>
            {/* Beside the buttons, not inside a sentence under them (owner,
                30 Sep 2026: "make it more evident"). */}
            <button
              type="button"
              onClick={bookCall}
              className="inline-flex h-[52px] w-full max-w-xs items-center justify-center gap-2 rounded-md border border-band-foreground/25 px-6 text-[15px] text-band-foreground transition-colors hover:border-band-foreground/60 sm:w-auto"
            >
              <CalendarDays className="h-4 w-4" strokeWidth={1.75} />
              Book a free setup call
            </button>
            <Link
              href="/login"
              className="inline-flex h-[52px] w-full max-w-xs items-center justify-center rounded-md border border-band-foreground/25 px-6 text-[15px] text-band-foreground transition-colors hover:border-band-foreground/60 sm:w-auto"
            >
              Log in
            </Link>
          </div>

          {/* "Free until your agent gets used" became "free to build":
              going live tops up the wallet first. */}
          <p className="mt-8 text-sm font-medium text-band-foreground/80">Free to build. No card to sign up.</p>
        </Reveal>
      </div>
    </section>
  );
}
