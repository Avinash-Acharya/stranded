"use client";

import { Gauge, KeyRound, Plug, type LucideIcon } from "lucide-react";
import { Reveal } from "./HarmonyComponents";

const ACCENT = "var(--accent)";

// The whole business model, and the second thing on the page on purpose: the
// hero claims a flat price, and a visitor's next thought is "flat until when?"
// These three lines are the answer, and they are structural rather than
// promotional — there is no meter under us to pass on.
//
// The third line is the conclusion, so it carries the accent and the other two
// do not. Never write "DIY" anywhere near this section: it reads as cheap and
// unfinished, and it argues the visitor straight into wondering why they
// shouldn't wire something free together themselves. The phrase is "bring your
// own everything."
//
// Compressed Sep 2026 from a py-40 section with a 7xl headline and three
// full-width rows into a three-up strip. The copy is closed and unchanged;
// what went was the height. It sits between the hero and the capability grid,
// and a reader on the way to the features should cross it in one glance rather
// than a screen and a half of scrolling.
const LINES: {
  icon: LucideIcon;
  claim: string;
  because: string;
  conclusion?: boolean;
}[] = [
  {
    icon: KeyRound,
    claim: "We don't buy your tokens.",
    because: "You bring your own model key.",
  },
  {
    icon: Plug,
    claim: "We don't rent your connections.",
    because: "You connect to your tools directly.",
  },
  {
    icon: Gauge,
    claim: "So there's nothing to meter.",
    because: "No units underneath us means no units on top of you.",
    conclusion: true,
  },
];

// WHAT THE SPANNING CELL HOLDS NOW (21 Sep 2026). It used to carry the
// comped-Pro offer - a date, a tier and two ceilings, read from
// lib/free-pro.ts. That is gone from this page at the owner's request; the
// Terms still state it, and CtaSection's footnote still prints the date,
// which is the one place on / a caveat about the offer belongs.
//
// What replaced it is the sentence the three lines above imply and never
// say: Stranded is a HARNESS, so it ships runtime primitives and nothing
// else. Sign-in, metering, memory, schedules, approvals and the vault are
// ours to run because every agent needs the same ones; what an agent can
// actually reach is not ours to curate, and arrives over MCP on the
// builder's own keys. It belongs on this block specifically - the three
// lines explain why there is nothing to meter, and this explains why there
// is nothing to wait for either.
export function ThreeLinesSection() {
  return (
    <section
      id="model"
      className="border-b border-ink/15 bg-[var(--page-bg)] px-4 py-16 text-ink sm:px-6 md:py-20 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <div className="mb-6 flex flex-col gap-2 md:mb-8 md:flex-row md:items-baseline md:justify-between md:gap-8">
            <div className="flex items-center gap-3">
              <span className="h-1 w-1 bg-ink" />
              <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink/60">
                Bring your own everything
              </span>
            </div>

            <p className="text-base font-light leading-snug text-ink/55 md:max-w-md md:text-right">
              Everyone else meters because something underneath them meters{" "}
              <span className="italic">them</span>.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="grid grid-cols-1 gap-px bg-ink/12 md:grid-cols-3">
            {LINES.map(({ icon: Icon, claim, because, conclusion }, i) => (
              <div key={claim} className="flex flex-col gap-3 bg-[var(--page-bg)] p-5 md:p-7">
                <span className="flex items-center justify-between gap-4">
                  <Icon
                    strokeWidth={1.25}
                    className="h-7 w-7 shrink-0"
                    style={conclusion ? { color: ACCENT } : undefined}
                  />
                  <span className="font-mono text-[10px] leading-none tracking-[0.1em] text-ink/25">
                    0{i + 1}
                  </span>
                </span>

                <p
                  className="text-xl font-light leading-tight tracking-tight md:text-2xl"
                  style={conclusion ? { color: ACCENT } : undefined}
                >
                  {claim}
                </p>

                <p className="mt-auto text-[13px] font-light leading-snug text-ink/50 md:text-sm">
                  {because}
                </p>
              </div>
            ))}

            {/* A fourth cell spanning the three, so it shares the block's
                one hairline instead of arriving as another bordered box
                below it. */}
            <div className="flex flex-col gap-4 bg-[var(--page-bg)] p-5 md:col-span-3 md:flex-row md:items-baseline md:justify-between md:gap-10 md:p-7">
              <div>
                <p
                  className="font-mono text-[10px] font-bold uppercase tracking-[0.14em]"
                  style={{ color: ACCENT }}
                >
                  A harness, not a toolbox
                </p>
                <p className="mt-2 text-xl font-light leading-tight tracking-tight md:text-2xl">
                  We run the runtime. You bring the capabilities.
                </p>
              </div>

              <p className="text-[13px] font-light leading-snug text-ink/50 md:max-w-lg md:text-right md:text-sm">
                Sign-in, metering, durable runs, memory, schedules, approvals and the vault
                are ours, because every agent needs the same ones. What yours can actually
                reach arrives over MCP on your own keys - so the list of tools is yours, and
                it never waits on us to add one.
              </p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
