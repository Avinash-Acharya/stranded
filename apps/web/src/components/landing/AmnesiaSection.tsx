"use client";

import type { ReactNode } from "react";
import { Reveal, useReveal } from "./HarmonyComponents";

// The landing page follows the theme now, so the accent goes back through
// the token: --accent is the same #e11d48 in light, and the lighter rose the
// rest of the product already uses in dark. It stays a `style` value rather
// than a class because most of its uses are inline borderColor/backgroundColor
// on elements that also carry a computed transform or opacity.
const ACCENT = "var(--accent)";

type TurnProps = { who: string; text: string; tone?: "speech" | "note"; dim?: boolean };

function Turn({ who, text, tone = "speech", dim }: TurnProps) {
  return (
    <div className="flex gap-3">
      <span className={`w-14 shrink-0 ${dim ? "text-ink/25" : "text-ink/40"}`}>{who}</span>
      <span
        className={
          tone === "note"
            ? dim
              ? "text-ink/30"
              : "text-ink/45"
            : dim
              ? "text-ink/50"
              : "text-ink"
        }
      >
        {text}
      </span>
    </div>
  );
}

function RunLabel({ children, dim }: { children: ReactNode; dim?: boolean }) {
  return (
    <p
      className={`mb-4 font-mono text-[10px] uppercase tracking-[0.2em] ${
        dim ? "text-ink/30" : "text-ink/50"
      }`}
    >
      {children}
    </p>
  );
}

/** Left: the agent everyone else ships. Deliberately low-contrast — it is the "before". */
function WithoutPanel() {
  return (
    <div className="flex h-full flex-col bg-paper">
      <div className="flex items-center justify-between border-b border-ink px-4 py-3 font-mono text-[10px] uppercase tracking-[0.2em] text-ink/50 md:px-6">
        <span>Without Stranded</span>
        <span className="text-ink/25">no memory</span>
      </div>

      <div className="flex-1 space-y-8 p-5 font-mono text-[11px] leading-relaxed md:p-8 md:text-[13px]">
        <div>
          <RunLabel dim>Run #1 · Mon</RunLabel>
          <div className="space-y-2">
            <Turn who="you" text="ship the changelog to #releases" dim />
            <Turn who="agent" text="threaded or flat?" dim />
            <Turn who="you" text="flat. and never post on Fridays." dim />
            <Turn who="" text="✓ done" tone="note" dim />
          </div>
        </div>

        <div>
          <RunLabel dim>Run #2 · Thu — fresh session</RunLabel>
          <div className="space-y-2">
            <Turn who="agent" text="threaded or flat?" dim />
            <Turn who="agent" text="ok to post today?" dim />
          </div>
        </div>
      </div>

      <div className="border-t border-ink px-4 py-3 font-mono text-[10px] uppercase tracking-[0.2em] text-ink/40 md:px-6">
        Asked again · 2 questions you already answered
      </div>
    </div>
  );
}

/** Right: the same two runs on Stranded. Full contrast, and it physically sits above the left. */
function WithPanel() {
  const [railRef, railVisible] = useReveal();

  return (
    <div className="relative flex h-full flex-col bg-paper md:shadow-[10px_10px_0_0_var(--brut-shadow)]">
      <div className="flex items-center justify-between border-b border-ink bg-band px-4 py-3 font-mono text-[10px] uppercase tracking-[0.2em] text-band-foreground md:px-6">
        <span>With Stranded</span>
        <span className="text-band-foreground/50">team memory</span>
      </div>

      <div
        ref={railRef}
        className="relative flex-1 space-y-8 p-5 font-mono text-[11px] leading-relaxed md:p-8 md:text-[13px]"
      >
        <div>
          <RunLabel>Run #1 · Mon</RunLabel>
          <div className="space-y-2">
            <Turn who="you" text="ship the changelog to #releases" />
            <Turn who="you" text="flat. and never post on Fridays." />
            <Turn who="" text="✓ done" tone="note" />
          </div>
        </div>

        {/* The rail is the point of the whole section: a written fact in run #1
            visibly feeding the answer in run #2. Height animates in on scroll. */}
        <div className="relative pl-6">
          <div
            aria-hidden
            className="absolute bottom-2 left-[3px] top-2 w-px origin-top transition-transform duration-[900ms] ease-out motion-reduce:transition-none"
            style={{ backgroundColor: ACCENT, transform: `scaleY(${railVisible ? 1 : 0})` }}
          />
          <span
            aria-hidden
            className="absolute left-0 top-1 h-[7px] w-[7px] transition-opacity duration-500 motion-reduce:transition-none"
            style={{ backgroundColor: ACCENT, opacity: railVisible ? 1 : 0 }}
          />
          <span
            aria-hidden
            className="absolute bottom-0 left-0 h-[7px] w-[7px] transition-opacity delay-[700ms] duration-500 motion-reduce:transition-none"
            style={{ backgroundColor: ACCENT, opacity: railVisible ? 1 : 0 }}
          />

          <p className="text-[10px] uppercase tracking-[0.15em] md:text-[11px]" style={{ color: ACCENT }}>
            ↳ 2 facts written to team knowledge
          </p>

          <div className="mt-8">
            <RunLabel>Run #2 · Thu — different agent, different person</RunLabel>
            <div className="space-y-2">
              <Turn
                who="agent"
                text="posting flat to #releases. holding until Monday — Friday posts are off."
              />
              <Turn who="" text="✓ done" tone="note" />
            </div>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center gap-2 border px-3 py-2 text-[10px] uppercase tracking-[0.15em] md:text-[11px]"
          style={{ borderColor: ACCENT, color: ACCENT }}
        >
          <span className="h-[6px] w-[6px] shrink-0" style={{ backgroundColor: ACCENT }} />
          <span>decided by avinash</span>
          <span className="opacity-40">·</span>
          <span>3 days ago</span>
          <span className="opacity-40">·</span>
          <span>run #418</span>
        </div>
      </div>

      <div className="border-t border-ink px-4 py-3 font-mono text-[10px] uppercase tracking-[0.2em] text-ink md:px-6">
        Asked zero questions
      </div>
    </div>
  );
}

export function AmnesiaSection() {
  return (
    <section
      id="memory"
      className="border-b border-ink bg-[var(--page-bg)] px-4 py-24 text-ink sm:px-6 md:py-40 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <div className="mb-4 flex items-center gap-3">
            <span className="h-1 w-1 bg-ink" />
            <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink/60">
              The second run
            </span>
          </div>

          <h2 className="mb-6 max-w-3xl text-5xl font-thin uppercase leading-[0.95] tracking-tight md:mb-10 md:text-7xl">
            Everyone else
            <br />
            <span className="font-normal italic">starts from zero.</span>
          </h2>
        </Reveal>

        <Reveal delay={150}>
          <div className="grid items-stretch border border-ink md:grid-cols-2">
            <div className="border-b border-ink md:border-b-0 md:border-r">
              <WithoutPanel />
            </div>
            <WithPanel />
          </div>
        </Reveal>

        <Reveal delay={300}>
          <p className="mx-auto mt-12 max-w-3xl text-center text-lg font-light leading-relaxed text-ink/70 md:mt-16 md:text-xl">
            Ours remembers what your team decided last time —{" "}
            <span className="italic text-ink">and shows you who decided it.</span>
          </p>
        </Reveal>
      </div>
    </section>
  );
}
