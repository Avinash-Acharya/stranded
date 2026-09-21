"use client";

import { Mail, MessageSquare, ShieldCheck, Terminal, Timer, Webhook, type LucideIcon } from "lucide-react";
import { BrandMark, type BrandMarkName } from "@/components/ui/brand-mark";
import { Reveal } from "./HarmonyComponents";

const ACCENT = "var(--accent)";

// This is the old WorkflowSection, cut down and turned the right way up. It
// used to open with two headline lines and a 45-word paragraph and keep the
// trigger list — the most concrete thing on the whole page — in eighth
// position, below a comparison table. The triggers now lead, because "what
// wakes it" is the question a visitor is actually holding, and the
// before/after table follows as the argument for people who already run a
// workflow tool.
//
// All seven triggers exist in the code and all seven work in production as of
// 6 Sep 2026. Email and Slack were the last two, and each needed a manual step
// outside the repo: the zone's Email Routing catch-all repointed at
// `stranded-agent`, and a production Slack app with its own Request URL and
// its own three secrets. The rule that governs an eighth: a channel goes on
// this page when it is verified end to end, not when it compiles.
//
// Still unverified at the time of writing: a real message actually crossing
// MX -> Worker -> onEmail -> a turn. The routing rule is right; nobody has
// watched an email go all the way through.
// Six line glyphs and one logo. Slack is the only trigger on this list
// that is a company rather than a mechanism, and a lucide Hash standing in
// for it was doing the same job the hand-drawn marks in the coding-agent
// picker used to do - an approximate shape where the reader is scanning
// for the thing they already use. It is the one full-colour mark on this
// page; that is the point, and it is the reason there is not a second.
const TRIGGERS: { icon?: LucideIcon; brand?: BrandMarkName; name: string; how: string }[] = [
  { icon: Timer, name: "Schedule", how: "nightly, hourly, every 10 min" },
  { icon: Webhook, name: "Webhook", how: "the one you already point somewhere" },
  { icon: Mail, name: "Email", how: "forward it a thread, CC it on one" },
  { brand: "slack", name: "Slack", how: "mention it, or DM it" },
  { icon: Terminal, name: "MCP call", how: "your coding agent hands off a job" },
  { icon: MessageSquare, name: "A person", how: "chat, or a message in the app" },
  { icon: ShieldCheck, name: "An approval", how: "the run resumes where it parked" },
];

// Left column is the workflow someone already runs; right is the same trigger
// on Stranded. Cloudflare's own framing is the source of the distinction — a
// workflow is linear and deterministic and runs to completion, an agent is
// non-linear and decides its own steps
// (developers.cloudflare.com/agents/concepts/workflows + /what-are-agents).
//
// Row order is closed and deliberate. Cost goes first: event-triggered work is
// the worst thing to buy on a meter, because the customer does not control how
// often the events fire, and it is the best thing to buy flat for exactly the
// same reason. The row after it concedes that nothing already built has to
// change, so everything below reads as addition rather than a rewrite.
const CHANGES: [string, string][] = [
  [
    "Costs you per fire — and you don't pick how often events fire",
    "Costs the same in a quiet week and a bad one",
  ],
  ["Fires on your trigger, runs your steps", "Same trigger, same steps"],
  ["Breaks when the input doesn't match", "Handles the case you didn't plan for"],
  ["Forgets everything between runs", "Remembers what your team decided last time"],
];

export function TriggersSection() {
  return (
    <section id="triggers" className="border-b border-ink/15 bg-[var(--page-bg)] text-ink">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28 lg:px-8">
        <Reveal>
          <div className="mb-4 flex items-center gap-3">
            <span className="h-1 w-1 bg-ink" />
            <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink/60">
              What wakes an agent
            </span>
          </div>

          {/* One step down from the capability headline, for the same reason
              ConnectSection's is: the second line is much longer and sets to
              three ragged lines at 7xl. */}
          <h2 className="mb-10 max-w-4xl text-4xl font-thin uppercase leading-[0.95] tracking-tight md:mb-14 md:text-6xl">
            Seven ways in.
            <br />
            <span className="font-normal italic">One memory behind them.</span>
          </h2>
        </Reveal>

        <Reveal delay={100}>
          {/* Seven tiles in a four-wide grid leaves one cell, and the eighth
              cell is the payoff line rather than a gap: it inverts, so the
              grid reads as complete and the claim lands where the eye already
              stopped. */}
          <div className="grid grid-cols-2 gap-px bg-ink/12 md:grid-cols-4">
            {TRIGGERS.map(({ icon: Icon, brand, name, how }) => (
              <div
                key={name}
                className="group flex flex-col gap-3 bg-[var(--page-bg)] p-4 transition-colors duration-200 hover:bg-[var(--page-bg)] md:p-6"
              >
                {/* Same box as the line glyphs so the tiles in a row keep
                    one baseline; the padding is the optical correction, a
                    solid mark carrying much more ink than a 1.25 stroke. */}
                {brand ? (
                  <BrandMark brand={brand} className="h-6 w-6 p-px md:h-7 md:w-7 md:p-0.5" />
                ) : Icon ? (
                  <Icon
                    strokeWidth={1.25}
                    className="h-6 w-6 text-ink transition-colors duration-200 group-hover:text-[var(--accent)] md:h-7 md:w-7"
                  />
                ) : null}
                <div>
                  <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em]">
                    {name}
                  </p>
                  <p className="mt-1 text-[13px] font-light leading-snug text-ink/55">{how}</p>
                </div>
              </div>
            ))}

            <div className="flex flex-col justify-center gap-2 bg-band p-4 text-band-foreground md:p-6">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-band-foreground/50">
                Two nobody else has
              </p>
              <p className="text-[13px] font-light leading-snug">
                Another AI can wake your agent, and an approval is itself a trigger — a run parks
                for days, then picks up where it stopped.
              </p>
            </div>
          </div>
        </Reveal>

        <Reveal delay={200}>
          <div className="mt-16 md:mt-24">
            <div className="mb-4 flex items-center gap-3">
              <span className="h-1 w-1 bg-ink" />
              <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink/60">
                Already building workflows?
              </span>
            </div>

            {/* Was a headline pair plus a 45-word paragraph. The table below
                makes the argument in four rows; this only has to frame it. */}
            <p className="mb-8 max-w-2xl text-xl font-light leading-snug tracking-tight md:mb-10 md:text-3xl">
              Keep your trigger.{" "}
              <span className="italic text-ink/55">Change what happens after it.</span>
            </p>

            <div className="overflow-hidden rounded-lg border border-ink/15 bg-paper">
              <div className="hidden grid-cols-2 border-b border-ink/15 font-mono text-[10px] uppercase tracking-[0.2em] md:grid">
                <span className="border-r border-ink/15 px-5 py-3 text-ink/40">
                  Your workflow today
                </span>
                <span className="bg-band px-5 py-3 text-band-foreground">
                  The same trigger on Stranded
                </span>
              </div>

              {CHANGES.map(([before, after]) => (
                <div
                  key={after}
                  className="grid border-b border-ink/15 last:border-b-0 md:grid-cols-2"
                >
                  <div className="border-b border-ink/15 px-5 py-4 md:border-b-0 md:border-r md:border-ink/15">
                    <span className="mb-1 block font-mono text-[9px] uppercase tracking-[0.2em] text-ink/30 md:hidden">
                      Today
                    </span>
                    <p className="text-[15px] font-light leading-snug text-ink/45">{before}</p>
                  </div>
                  <div className="px-5 py-4">
                    <span
                      className="mb-1 block font-mono text-[9px] uppercase tracking-[0.2em] md:hidden"
                      style={{ color: ACCENT }}
                    >
                      On Stranded
                    </span>
                    <p className="text-[15px] font-light leading-snug text-ink md:text-base">
                      {after}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
      </div>

      {/* One of two inverted bands left on the page. These are what give the
          mix-blend-difference navbar something to invert against. */}
      <div className="bg-band px-6 py-14 text-band-foreground md:px-12 md:py-20">
        <div className="mx-auto max-w-4xl">
          <Reveal>
            {/* font-light, not font-thin: reversed out of black, a 100-weight
                sans loses its strokes and picks up heavy subpixel colour
                fringing at this size. Light-on-dark needs the optical weight
                back. Still true after the Lato -> Inter swap (Sep 2026) —
                Inter's thin is if anything finer. */}
            <p className="text-2xl font-light leading-snug md:text-4xl">
              Deterministic where you want it.{" "}
              <span className="font-normal italic">Judgement where you need it.</span>
            </p>
            <p className="mt-8 font-mono text-[11px] uppercase leading-relaxed tracking-[0.2em] text-band-foreground/65 md:text-xs">
              Stranded runs both — one flat price, one memory underneath.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
