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
            <Link
              href="/login"
              className="inline-flex h-[52px] w-full max-w-xs items-center justify-center rounded-md border border-band-foreground/25 px-6 text-[15px] text-band-foreground transition-colors hover:border-band-foreground/60 sm:w-auto"
            >
              Log in
            </Link>
          </div>

          {/* The owner's closing lines (29 Sep 2026). "Free until your agent
              gets used" became "free to build": going live tops up the
              wallet first. There is no booking link yet, so the call is
              asked for on the contact page. The directory line is the
              promise the copy test holds us to - listed, never "we find you
              customers". */}
          <div className="mx-auto mt-10 flex max-w-md flex-col gap-2 text-sm leading-relaxed text-band-foreground/65">
            <p className="font-medium text-band-foreground">Free to build. No card to sign up.</p>
            <p>
              Stuck?{" "}
              <Link href="/contact" className="underline underline-offset-4 hover:text-band-foreground">
                Get in touch
              </Link>{" "}
              and I&apos;ll set it up with you on a call, free.
            </p>
            <p>
              Also listed on the{" "}
              <Link href="/directory" className="underline underline-offset-4 hover:text-band-foreground">
                Stranded marketplace
              </Link>
              , but bring your own customers. We don&apos;t promise buyers.
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
