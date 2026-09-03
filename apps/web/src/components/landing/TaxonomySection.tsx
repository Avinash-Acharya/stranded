"use client";

import { Circle, type LucideIcon, Square, Triangle } from "lucide-react";
import { Reveal } from "./HarmonyComponents";

const ACCENT = "var(--accent)";

type Kind = {
  icon: LucideIcon;
  name: string;
  lines: [string, string];
  chosen?: boolean;
};

const kinds: Kind[] = [
  {
    icon: Triangle,
    name: "Co-pilot",
    lines: ["Augments you. Needs you in the chair.", "It stops when you stop."],
  },
  {
    icon: Square,
    name: "Workflow",
    lines: [
      "Linear and deterministic. Runs to completion.",
      "A finished step never re-runs — but it can't be talked to.",
    ],
  },
  {
    icon: Circle,
    name: "Agent",
    lines: [
      "Non-linear. Decides its own steps.",
      "A long-lived identity that wakes on events.",
    ],
    chosen: true,
  },
];

export function TaxonomySection() {
  return (
    <section className="border-b border-ink bg-[var(--page-bg)] text-ink">
      <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6 md:py-40 lg:px-8">
        <Reveal>
          <div className="mb-4 flex items-center gap-3">
            <span className="h-1 w-1 bg-ink" />
            <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink/60">
              What you&rsquo;re actually buying
            </span>
          </div>

          <h2 className="mb-10 max-w-3xl text-5xl font-thin uppercase leading-[0.95] tracking-tight md:mb-16 md:text-7xl">
            Not a co-pilot.
            <br />
            <span className="font-normal italic">Not a workflow.</span>
          </h2>
        </Reveal>

        <Reveal delay={150}>
          <div className="grid border border-ink md:grid-cols-3">
            {kinds.map((kind, i) => (
              <div
                key={kind.name}
                className={`relative flex flex-col gap-6 bg-paper p-6 md:p-10 ${
                  i > 0 ? "border-t border-ink md:border-l md:border-t-0" : ""
                } ${kind.chosen ? "md:shadow-[10px_10px_0_0_var(--brut-shadow)]" : ""}`}
              >
                <div className="flex items-start justify-between">
                  <kind.icon
                    strokeWidth={1.5}
                    className={`h-10 w-10 md:h-12 md:w-12 ${
                      kind.chosen ? "text-ink" : "text-ink/30"
                    }`}
                  />
                  {kind.chosen && (
                    <span
                      className="border px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.15em]"
                      style={{ borderColor: ACCENT, color: ACCENT }}
                    >
                      This one
                    </span>
                  )}
                </div>

                <h3
                  className={`font-mono text-lg font-bold uppercase tracking-[0.2em] md:text-xl ${
                    kind.chosen ? "text-ink" : "text-ink/50"
                  }`}
                >
                  {kind.name}
                </h3>

                <div className="space-y-3">
                  {kind.lines.map((line) => (
                    <p
                      key={line}
                      className={`text-base font-light leading-snug md:text-lg ${
                        kind.chosen ? "text-ink/80" : "text-ink/45"
                      }`}
                    >
                      {line}
                    </p>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Reveal>
      </div>

      {/* One of three inverted bands on the page. These are what give the
          mix-blend-difference navbar something to invert against. */}
      <div className="bg-band px-6 py-20 text-band-foreground md:px-12 md:py-28">
        <div className="mx-auto max-w-4xl">
          <Reveal>
            {/* font-light, not font-thin: reversed out of black, 100-weight Lato
                loses its strokes and picks up heavy subpixel colour fringing at
                this size. Light-on-dark needs the optical weight back. */}
            <p className="text-2xl font-light leading-snug md:text-4xl">
              Stranded is the layer under the third one — and the part nobody ships:{" "}
              <span className="font-normal italic">the team it belongs to.</span>
            </p>
            <p className="mt-8 font-mono text-[11px] uppercase leading-relaxed tracking-[0.2em] text-band-foreground/65 md:text-xs">
              Theirs is many users, one agent.
              <br />
              Ours is one team, many agents, one memory.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
