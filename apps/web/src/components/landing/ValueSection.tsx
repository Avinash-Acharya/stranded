"use client";

import Link from "next/link";
import { KeyRound, LayoutDashboard, LogIn, Receipt, type LucideIcon } from "lucide-react";
import { Reveal, SectionHead } from "./HarmonyComponents";

// THE VALUE HALF ENDS HERE, AND SO DOES THE SALES PITCH (21 Sep 2026).
//
// The page is two acts now. This is the last block of the first one: hero,
// the customer's screen playing itself, and then the bill for building that
// screen yourself. Everything below this section is the technical act - the
// economics, the capability grid, the triggers, the one line you type - and a
// reader who has decided by this point should not have to scroll through it
// to find a button.
//
// So the button is here, and it is the same button as the one at the bottom.
// The second link next to it points DOWN rather than out: somebody who wants
// the detail before signing up is a reader this product wants, and sending
// them to `#model` is cheaper than losing them to a nav they did not read.
//
// WHAT THIS SECTION IS NOT: a feature list. Every row is a thing the builder
// would otherwise WRITE, priced in the only unit that matters to somebody
// with an agent already working on their laptop - the weeks between that
// agent and the first person paying for it.
//
// AND IT IS THE ONLY BLOCK THAT MAY MAKE THE COST ARGUMENT (22 Sep 2026).
// The three captions beside the demo window above used to make it too, in
// the same order, one scroll away. They narrate the window now; the weeks
// are here.

// A GLYPH PER CELL, because this block is four dense paragraphs in a row
// and it is the one place on the page a reader gives up (21 Sep 2026). The
// icon is not decoration here - it names which of the four systems the cell
// is about before the prose does, which is what lets somebody skim the block
// and still come away with the argument.
/** The strip above the cells. Eight, because the four cells below are two
 *  weeks each and the two have to add up - a reader counts them. */
const WEEKS = ["W1", "W2", "W3", "W4", "W5", "W6", "W7", "W8"];

const SKIPPED: { icon: LucideIcon; title: string; body: string; weeks: string }[] = [
  {
    icon: LogIn,
    weeks: "Week 1-2",
    title: "Sign-in, for their customers",
    body: "Google sign-in, sessions, an account page, and the part nobody budgets for: one customer's conversation, memory and files kept away from every other customer's.",
  },
  {
    icon: Receipt,
    weeks: "Week 3-4",
    title: "A paywall you can change your mind about",
    body: "Tiers, a checkout link, a webhook that survives a retry, renewals matched to the right person, and a meter that refuses politely when it runs out.",
  },
  {
    icon: LayoutDashboard,
    weeks: "Week 5-6",
    title: "A dashboard per customer",
    body: "Their runs, their balance, their connected accounts, their schedule. The screen you would still be styling a month after the agent worked.",
  },
  {
    icon: KeyRound,
    weeks: "Week 7-8",
    title: "A vault for other people's accounts",
    body: "OAuth against a dozen vendors, tokens encrypted per customer, refreshes, revocations, and the audit trail you will want the first time somebody asks what the agent touched.",
  },
];

export function ValueSection() {
  return (
    <section
      id="skip"
      className="border-b border-ink/15 bg-[var(--page-bg)] px-4 py-16 text-ink sm:px-6 md:py-24 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <SectionHead
            eyebrow="What you are not building"
            lead="The agent was the interesting part. This is the two months after it."
            className="mb-8 md:mb-10"
          />
        </Reveal>

        {/* THE ONE PICTURE IN A BLOCK OF PROSE (22 Sep 2026). Every other
            section on the page has something to look at - a window playing
            itself, a proposal filling in, a terminal, a price at display
            size - and this one had four paragraphs and a button. It is also
            the block the notes already flag as where a reader gives up.
            
            Eight weeks, struck through: the argument in one glance, before
            the four cells spend their words on which week is which. The rule
            is the accent's, which is the same colour the page spends on a
            conclusion everywhere else. */}
        <Reveal delay={50}>
          <div className="mb-8 flex flex-col gap-4 md:mb-12 md:flex-row md:items-center md:gap-8">
            <div className="relative flex min-w-0 flex-1 gap-px bg-ink/12">
              {WEEKS.map((w) => (
                <span
                  key={w}
                  className="flex h-10 flex-1 items-center justify-center bg-ink/[0.05] font-mono text-[9px] uppercase tracking-[0.1em] text-ink/35 md:h-12 md:text-[10px]"
                >
                  {w}
                </span>
              ))}
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2"
                style={{ background: "var(--accent)" }}
              />
            </div>

            <p className="shrink-0 font-mono text-[10px] uppercase tracking-[0.14em] text-ink/45 md:text-[11px]">
              Eight weeks
              <span className="mx-2 text-ink/20">·</span>
              none of them yours
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <ol className="grid grid-cols-1 gap-px bg-ink/12 md:grid-cols-2">
            {SKIPPED.map((s) => (
              <li key={s.title} className="flex flex-col gap-3 bg-[var(--page-bg)] p-5 md:p-7">
                <span className="flex items-center gap-3">
                  <s.icon strokeWidth={1.25} className="h-7 w-7 shrink-0 text-ink/70" />
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/30">
                    {s.weeks}
                  </span>
                </span>
                <p className="text-xl font-light leading-tight tracking-tight md:text-2xl">
                  {s.title}
                </p>
                <p className="mt-auto text-[13px] font-light leading-snug text-ink/50 md:text-sm">
                  {s.body}
                </p>
              </li>
            ))}

            {/* The conclusion spans the grid so it shares its hairline rather
                than arriving as another bordered box underneath. */}
            <li className="flex flex-col gap-5 bg-[var(--page-bg)] p-5 md:col-span-2 md:flex-row md:items-center md:justify-between md:gap-10 md:p-7">
              <p className="text-xl font-light leading-tight tracking-tight md:max-w-lg md:text-2xl">
                You have an agent that works. The distance to a customer paying for it is a
                weekend.
              </p>

              <div className="flex w-full flex-col items-start gap-4 md:w-auto md:flex-row md:items-center md:gap-8">
                <Link href="/signup" className="w-full md:w-auto">
                  <span className="block w-full rounded-md border border-ink bg-ink px-8 py-3.5 text-center font-mono text-xs font-bold uppercase tracking-widest text-paper transition-colors duration-200 hover:bg-transparent hover:text-ink">
                    Start free
                  </span>
                </Link>

                <a
                  href="#model"
                  className="font-mono text-xs uppercase tracking-[0.15em] text-ink/50 transition-colors duration-200 hover:text-ink"
                >
                  How it works &darr;
                </a>
              </div>
            </li>
          </ol>
        </Reveal>
      </div>
    </section>
  );
}
