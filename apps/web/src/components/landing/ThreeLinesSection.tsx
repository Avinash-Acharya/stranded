"use client";

import { Reveal } from "./HarmonyComponents";

const ACCENT = "var(--accent)";

// The whole business model, and the second thing on the page on purpose: the
// hero claims a flat price, and a visitor's next thought is "flat until when?"
// These three lines are the answer, and they are structural rather than
// promotional - there is no meter under us to pass on.
//
// The third line is the conclusion, so it carries the accent and the other two
// do not. Never write "DIY" anywhere near this section: it reads as cheap and
// unfinished, and it argues the visitor straight into wondering why they
// shouldn't wire something free together themselves. The phrase is "bring your
// own everything."
const LINES: { claim: string; because: string; conclusion?: boolean }[] = [
  {
    claim: "We don't buy your tokens.",
    because: "You bring your own model key.",
  },
  {
    claim: "We don't rent your connections.",
    because: "You connect to your tools directly.",
  },
  {
    claim: "So there's nothing to meter.",
    because: "No units underneath us means no units on top of you.",
    conclusion: true,
  },
];

export function ThreeLinesSection() {
  return (
    <section
      id="model"
      className="border-b border-ink bg-[var(--page-bg)] px-4 py-24 text-ink sm:px-6 md:py-40 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <div className="mb-4 flex items-center gap-3">
            <span className="h-1 w-1 bg-ink" />
            <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink/60">
              Bring your own everything
            </span>
          </div>

          <h2 className="mb-10 max-w-3xl text-5xl font-thin uppercase leading-[0.95] tracking-tight md:mb-16 md:text-7xl">
            Why the price
            <br />
            <span className="font-normal italic">holds.</span>
          </h2>
        </Reveal>

        <Reveal delay={150}>
          <div className="border border-ink bg-paper">
            {LINES.map(({ claim, because, conclusion }, i) => (
              <div
                key={claim}
                className="grid items-baseline gap-2 border-b border-ink px-5 py-7 last:border-b-0 md:grid-cols-[auto_1fr_1fr] md:gap-8 md:px-8 md:py-9"
              >
                <span className="font-mono text-[11px] leading-6 text-ink/30">0{i + 1}</span>

                <p
                  className="text-2xl font-light leading-tight tracking-tight md:text-3xl"
                  style={conclusion ? { color: ACCENT } : undefined}
                >
                  {claim}
                </p>

                <p className="text-base font-light leading-snug text-ink/55 md:text-lg">
                  {because}
                </p>
              </div>
            ))}
          </div>
        </Reveal>

        <Reveal delay={300}>
          {/* Was ~50 words restating the three lines directly above it. The
              rows make the argument; this only has to land the conclusion. */}
          <p className="mx-auto mt-12 max-w-3xl text-center text-lg font-light leading-relaxed text-ink/70 md:mt-16 md:text-xl">
            Everyone else meters because something underneath them meters{" "}
            <span className="italic">them</span>.{" "}
            <span className="italic text-ink">Unlimited here is structural, not marketing.</span>
          </p>
        </Reveal>
      </div>
    </section>
  );
}
