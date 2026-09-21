"use client";

import { Boxes, Container, Gift, Globe } from "lucide-react";
import { Reveal } from "./HarmonyComponents";
import {
  INCLUDED_RUNS_PER_MONTH,
  PRICE_PER_ACTIVE_END_USER_CENTS,
  PRICE_PER_RUN_CENTS,
  WELCOME_CREDIT_CENTS,
} from "@/lib/pricing";

const ACCENT = "var(--accent)";

// THE ONLY PLACE ON THE PAGE THAT NAMES OUR OWN PRICE (21 Sep 2026).
//
// There deliberately was no pricing section until today, and the reason given
// was that a table of tiers is not what this page is for. That is still true
// and this is not a table of tiers - there are no tiers. It is one number,
// one included allowance and one welcome credit, which is the whole of what
// `lib/pricing.ts` implements.
//
// EVERY NUMBER HERE IS IMPORTED, never typed. The landing copy rules say a
// number on this page has to be one another surface commits to, and the
// surface that commits to these is the builder's own bill - same module, same
// constants, so a founder changing the price changes this section by changing
// it. `pricing-parity.test.ts` already guards the other copy of them.
//
// WHY "ACTIVE" AND NOT "PAYING", which is the version everybody would rather
// read. Because "paying" is not a fact we can observe: money never flows
// through Stranded, so everything we know about who paid a builder arrives
// from a webhook that builder configured on a processor account they own.
// Quoting a price against it would be quoting against a number the customer
// controls. `lib/pricing.ts` has the long version, and this section must
// never soften "active" into "paying" to make the sentence nicer - the bill
// would then say something the page does not.
//
// AND WHY THE BIG SENTENCE IS "NOTHING UNTIL SOMEBODY TURNS UP" RATHER THAN
// "nothing until you get paid". The first is true and structural: the bill is
// a count of people, so a month with nobody in it has no per-user line, and
// the included runs cover the building. The second is a promise about the
// builder's revenue, which we cannot see and therefore cannot condition a
// price on. Do not upgrade the claim.
const perUser = (PRICE_PER_ACTIVE_END_USER_CENTS / 100).toFixed(0);
const perRun = (PRICE_PER_RUN_CENTS / 100).toFixed(2);
const welcome = (WELCOME_CREDIT_CENTS / 100).toFixed(0);

const FACTS: { icon: typeof Gift; claim: string; because: string }[] = [
  {
    icon: Boxes,
    claim: `${INCLUDED_RUNS_PER_MONTH.toLocaleString("en-US")} runs a month, included`,
    because: `Then $${perRun} a run. Two agents on a tight schedule sit inside it, so most months never reach this line at all.`,
  },
  {
    icon: Gift,
    claim: `$${welcome} in the wallet on day one`,
    because:
      "Credit, not a trial. It is spent the same way every later dollar is, and nothing expires it.",
  },
  {
    icon: Globe,
    claim: "0% of what your customers pay you",
    because:
      "They pay you through your own processor. We hold no key to it, take no cut, and never see the money.",
  },
];

export function PricingSection() {
  return (
    <section
      id="pricing"
      className="border-b border-ink/15 bg-[var(--page-bg)] px-4 py-16 text-ink sm:px-6 md:py-20 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <div className="mb-6 flex flex-col gap-2 md:mb-8 md:flex-row md:items-baseline md:justify-between md:gap-8">
            <div className="flex items-center gap-3">
              <span className="h-1 w-1 bg-ink" />
              <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink/60">
                What Stranded costs
              </span>
            </div>

            <p className="text-base font-light leading-snug text-ink/55 md:max-w-md md:text-right">
              One number. No tiers, no seats, no minimum.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="grid grid-cols-1 gap-px bg-ink/12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
            {/* THE NUMBER, at display size. The unit is deliberately tiny
                beside it: the thing a visitor has to carry away is "two
                dollars", and a unit set at the same weight turns the whole
                line into a formula they have to read rather than a price
                they have already read. */}
            <div className="flex flex-col justify-between gap-6 bg-[var(--page-bg)] p-5 md:p-7">
              <span className="font-mono text-[10px] leading-none tracking-[0.1em] text-ink/25">
                01
              </span>

              <p className="flex items-baseline gap-2">
                <span
                  className="text-[18vw] font-thin leading-[0.8] tracking-tighter sm:text-[12vw] lg:text-[7vw]"
                  style={{ color: ACCENT }}
                >
                  ${perUser}
                </span>
                <span className="font-mono text-[11px] uppercase leading-tight tracking-[0.12em] text-ink/45">
                  / active user
                  <br />/ month
                </span>
              </p>

              <p className="text-[13px] font-light leading-snug text-ink/50 md:text-sm">
                Counted once for each person who actually ran your agent that month. Not per
                seat, not per token, not per tool you connect.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-px bg-ink/12 sm:grid-cols-3 lg:grid-cols-1">
              {FACTS.map(({ icon: Icon, claim, because }) => (
                <div key={claim} className="flex flex-col gap-3 bg-[var(--page-bg)] p-5 md:p-7">
                  <Icon strokeWidth={1.25} className="h-7 w-7 shrink-0" />
                  <p className="text-xl font-light leading-tight tracking-tight">{claim}</p>
                  <p className="mt-auto text-[13px] font-light leading-snug text-ink/50 md:text-sm">
                    {because}
                  </p>
                </div>
              ))}
            </div>

            {/* The conclusion, spanning, so it shares the block's hairline
                rather than arriving as another box under it - the same shape
                ThreeLinesSection's fourth cell uses. */}
            <div className="flex flex-col gap-4 bg-[var(--page-bg)] p-5 lg:col-span-2 md:flex-row md:items-baseline md:justify-between md:gap-10 md:p-7">
              <div>
                <p
                  className="font-mono text-[10px] font-bold uppercase tracking-[0.14em]"
                  style={{ color: ACCENT }}
                >
                  Nothing up front
                </p>
                <p className="mt-2 text-xl font-light leading-tight tracking-tight md:text-2xl">
                  You pay nothing until somebody turns up.
                </p>
              </div>

              <p className="text-[13px] font-light leading-snug text-ink/50 md:max-w-lg md:text-right md:text-sm">
                The bill is a count of people, so a month with no customers has no bill - and
                the included runs cover the months you spend building. Nobody buys capacity
                here and hopes to fill it. A cost only exists once a customer does, which is
                the same customer paying you, in full, on your own gateway.
              </p>
            </div>

            {/* ADD-ONS. One exists, and it is honest about why it is not just
                switched on: a container bills for every second it is awake,
                including the sixty it idles after the program finished (see
                apps/agent/src/sandbox-access.ts), so it is granted per team
                rather than offered and capped. Browser access sits beside it
                as the contrast - same tier of capability, no add-on, because
                a page read is bounded by how long a page takes to load. */}
            <div className="grid grid-cols-1 gap-px bg-ink/12 lg:col-span-2 sm:grid-cols-2">
              <div className="flex flex-col gap-3 bg-[var(--page-bg)] p-5 md:p-7">
                <span className="flex items-center justify-between gap-4">
                  <Container strokeWidth={1.25} className="h-7 w-7 shrink-0" />
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/40">
                    Add-on
                  </span>
                </span>
                <p className="text-xl font-light leading-tight tracking-tight">Code execution</p>
                <p className="mt-auto text-[13px] font-light leading-snug text-ink/50 md:text-sm">
                  Your agent writes a program and runs it in a real container - not a
                  calculator, not a snippet evaluator. It bills for every second the container
                  is awake, so it is granted per team on request rather than left running for
                  everyone. Ask and it is yours.
                </p>
              </div>

              <div className="flex flex-col gap-3 bg-[var(--page-bg)] p-5 md:p-7">
                <span className="flex items-center justify-between gap-4">
                  <Globe strokeWidth={1.25} className="h-7 w-7 shrink-0" />
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/40">
                    Included
                  </span>
                </span>
                <p className="text-xl font-light leading-tight tracking-tight">Browser access</p>
                <p className="mt-auto text-[13px] font-light leading-snug text-ink/50 md:text-sm">
                  Read a page as markdown, pull fields out of it, screenshot it - or let the
                  agent drive a real Chrome through a sign-in and a form. Two rungs, switched
                  on per agent, no add-on.
                </p>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
