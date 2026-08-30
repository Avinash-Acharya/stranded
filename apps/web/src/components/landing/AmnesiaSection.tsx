"use client";

import type { ReactNode } from "react";
import { Reveal, useReveal } from "./HarmonyComponents";

// The landing page opts out of the theme system entirely (it hardcodes
// #f4f4f4/black while the rest of the app defaults to .dark), so the accent is
// written literally rather than read from --accent, which would resolve to the
// dark-mode variant here. This is the light-mode value of the token.
const ACCENT = "#e11d48";

type TurnProps = { who: string; text: string; tone?: "speech" | "note"; dim?: boolean };

function Turn({ who, text, tone = "speech", dim }: TurnProps) {
  return (
    <div className="flex gap-3">
      <span className={`w-14 shrink-0 ${dim ? "text-black/25" : "text-black/40"}`}>{who}</span>
      <span
        className={
          tone === "note"
            ? dim
              ? "text-black/30"
              : "text-black/45"
            : dim
              ? "text-black/50"
              : "text-black"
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
        dim ? "text-black/30" : "text-black/50"
      }`}
    >
      {children}
    </p>
  );
}

/** Left: the agent everyone else ships. Deliberately low-contrast — it is the "before". */
function WithoutPanel() {
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-black px-4 py-3 font-mono text-[10px] uppercase tracking-[0.2em] text-black/50 md:px-6">
        <span>Without Stranded</span>
        <span className="text-black/25">no memory</span>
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

      <div className="border-t border-black px-4 py-3 font-mono text-[10px] uppercase tracking-[0.2em] text-black/40 md:px-6">
        Asked again · 2 questions you already answered
      </div>
    </div>
  );
}

/** Right: the same two runs on Stranded. Full contrast, and it physically sits above the left. */
function WithPanel() {
  const [railRef, railVisible] = useReveal();

  return (
    <div className="relative flex h-full flex-col bg-white md:shadow-[10px_10px_0_0_#000]">
      <div className="flex items-center justify-between border-b border-black bg-black px-4 py-3 font-mono text-[10px] uppercase tracking-[0.2em] text-white md:px-6">
        <span>With Stranded</span>
        <span className="text-white/50">team memory</span>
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

      <div className="border-t border-black px-4 py-3 font-mono text-[10px] uppercase tracking-[0.2em] text-black md:px-6">
        Asked zero questions
      </div>
    </div>
  );
}

export function AmnesiaSection() {
  return (
    <section
      id="memory"
      className="border-b border-black bg-[#f4f4f4] px-4 py-24 text-black sm:px-6 md:py-40 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <div className="mb-4 flex items-center gap-3">
            <span className="h-1 w-1 bg-black" />
            <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-black/60">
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
          <div className="grid items-stretch border border-black md:grid-cols-2">
            <div className="border-b border-black md:border-b-0 md:border-r">
              <WithoutPanel />
            </div>
            <WithPanel />
          </div>
        </Reveal>

        <Reveal delay={300}>
          <p className="mx-auto mt-12 max-w-3xl text-center text-lg font-light leading-relaxed text-black/70 md:mt-16 md:text-xl">
            Ours remembers what your team decided last time —{" "}
            <span className="italic text-black">and shows you who decided it.</span>
          </p>
        </Reveal>
      </div>
    </section>
  );
}
