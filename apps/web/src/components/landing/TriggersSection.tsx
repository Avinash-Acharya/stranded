"use client";

import { Mail, MessageSquare, ShieldCheck, Terminal, Timer, Webhook, type LucideIcon } from "lucide-react";
import { BrandMark, type BrandMarkName } from "@/components/ui/brand-mark";
import { Reveal, SectionHead } from "./HarmonyComponents";

// This is the old WorkflowSection, cut down and turned the right way up. It
// used to open with two headline lines and a 45-word paragraph and keep the
// trigger list — the most concrete thing on the whole page — in eighth
// position, below a comparison table. The triggers lead now, because "what
// wakes it" is the question a visitor is actually holding.
//
// THE COMPARISON TABLE AND THE BAND UNDER IT CAME OUT ON 22 SEP 2026. Four
// rows of "your workflow today" against "the same trigger on Stranded", and
// a closing band promising judgement plus one memory underneath. Both were
// addressed to a reader who runs Zapier and is being talked out of it -
// which is the internal-tools buyer this page had before the pivot, not
// somebody choosing where to SELL an agent. The last row of the table and
// the last line of the band also both sold team memory, which is no longer
// what this product keeps.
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

export function TriggersSection() {
  return (
    <section id="triggers" className="border-b border-ink/15 bg-[var(--page-bg)] text-ink">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28 lg:px-8">
        <Reveal>
          {/* "One agent behind them" rather than "one memory behind them"
              (22 Sep 2026): the seven doors all open onto the same agent, on
              the same instructions, with the same tools and the same
              knowledge base. Memory was the old answer to the same
              sentence. */}
          <SectionHead
            eyebrow="What wakes an agent"
            headline={
              <>
                Seven ways in.
                <br />
                <span className="font-normal italic">One agent behind them.</span>
              </>
            }
            className="mb-10 md:mb-14"
          />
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
      </div>
    </section>
  );
}
