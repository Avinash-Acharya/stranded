"use client";

import { ArrowDown, Compass, Factory, Megaphone, type LucideIcon } from "lucide-react";
import { Reveal, SectionHead } from "./HarmonyComponents";

const ACCENT = "var(--accent)";

// HOW A BUILDER MAKES MONEY HERE, and why it is not a marketplace (owner,
// 25 Sep 2026). The model is print-on-demand: the print shop does not design
// the shirt or find the buyer, it prints, packs and ships, and is paid per
// shirt. The builder built an agent for a niche they know, and their own
// audience trusts them more than any directory - that is where customers come
// from. We are filling the supply side first, so this is said to builders in
// act one, straight after the screen their customer gets.
//
// One block, one argument: this owns DISTRIBUTION. The price is §5b's, so no
// number appears here - the companion link points down at it instead.
const STEPS: { icon: LucideIcon; claim: string; because: string; conclusion?: boolean }[] = [
  {
    icon: Compass,
    claim: "You know the niche.",
    because:
      "You built an agent for work you understand. The people who do that work already trust you more than any directory.",
  },
  {
    icon: Megaphone,
    claim: "You bring the customers.",
    because:
      "Share your agent's own link - in your newsletter, your community, your client calls. They sign in, pay you on your own gateway, and get their own dashboard.",
  },
  {
    icon: Factory,
    claim: "We run the factory.",
    because:
      "Hosting, sign-in, the paywall, the vault, every run. We earn only when one of your customers actually uses it, and never take a cut of what they pay you.",
    conclusion: true,
  },
];

export function EarnSection() {
  return (
    <section
      id="earn"
      className="border-b border-ink/15 bg-[var(--page-bg)] px-4 py-16 text-ink sm:px-6 md:py-20 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <SectionHead
            eyebrow="How you make money"
            headline={
              <>
                Print on demand,
                <br />
                <span className="italic">for agents.</span>
              </>
            }
            lead="A print shop does not design the shirt or find the buyer. It prints, packs and ships, and is paid per shirt. You design the agent and bring the buyers; we do the rest."
            className="mb-8 md:mb-10"
          />
        </Reveal>

        <Reveal delay={100}>
          <div className="grid grid-cols-1 gap-px bg-ink/12 md:grid-cols-3">
            {STEPS.map(({ icon: Icon, claim, because, conclusion }, i) => (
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
                <p className="mt-auto text-[13px] font-light leading-snug text-ink/60 md:text-sm">
                  {because}
                </p>
              </div>
            ))}

            <div className="flex flex-col gap-4 bg-[var(--page-bg)] p-5 md:col-span-3 md:flex-row md:items-baseline md:justify-between md:gap-10 md:p-7">
              <div>
                <p
                  className="font-mono text-[10px] font-bold uppercase tracking-[0.14em]"
                  style={{ color: ACCENT }}
                >
                  Not a marketplace
                </p>
                <p className="mt-2 max-w-2xl text-xl font-light leading-tight tracking-tight md:text-2xl">
                  Your agent is listed, but a listing is not your sales team. Your audience is.
                </p>
              </div>
              <a
                href="#pricing"
                className="inline-flex shrink-0 items-center gap-1.5 text-sm text-ink/60 underline-offset-4 hover:text-ink hover:underline"
              >
                What Stranded costs
                <ArrowDown className="h-3.5 w-3.5" aria-hidden />
              </a>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
