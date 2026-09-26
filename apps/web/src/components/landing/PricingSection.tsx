"use client";

import { PRICE_PER_ACTIVE_END_USER_CENTS } from "@/lib/pricing";
import { hand, Reveal, StoryStep, useReveal } from "./HarmonyComponents";

// STEP FOUR: WHAT STRANDED COSTS, told from the builder's side (owner,
// 26 Sep 2026).
//
// Every earlier version drew OUR bill - a price, an allowance, a chart of
// what we take as customers grow - and the owner's note on the last one was
// that it only made us look bad. The question a builder is actually asking is
// what one customer is worth to THEM, so that is the chart: three prices a
// builder might set, and the same thin sliver of ours under each. The number
// that grows is theirs.
//
// "100% OF YOUR PRICE" AND "OUR $2" ARE ALWAYS SAID TOGETHER. Said apart they
// read as a contradiction (owner, 26 Sep 2026: "we say 100% revenue but say
// we take 2usd") - so the section states the distinction outright: the
// customer's payment goes to the builder's own checkout, whole, and our fee
// is a separate bill against their prepaid wallet.
//
// THE RUNS ALLOWANCE IS NOT ON THIS PAGE any more (owner, 26 Sep 2026). It is
// on the builder's own bill and in the pricing tab, where a tier is capped at
// the included runs and the per-run price is named beside the field.
//
// "ACTIVE", NEVER "PAYING", and "nothing until somebody turns up", never
// "until you get paid" - both for the reason lib/pricing.ts gives: we cannot
// observe who paid a builder, only who used the agent.
const ours = PRICE_PER_ACTIVE_END_USER_CENTS / 100;
const PRICES = [10, 30, 100];
const TOP = PRICES[PRICES.length - 1];

function Fact({ tone, big, title, body }: { tone: "ok" | "accent"; big: string; title: string; body: string }) {
  const color = tone === "ok" ? "text-[var(--ok)]" : "text-[var(--accent)]";
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-5">
      <span className={`w-[124px] shrink-0 text-5xl font-light leading-none tracking-[-0.04em] ${color}`}>{big}</span>
      <div>
        <p className="text-[15px] font-semibold">{title}</p>
        <p className="mt-1 text-sm leading-normal text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

export function PricingSection() {
  // The bars grow when the chart scrolls in. Reduced motion is handled in
  // CSS rather than read here, so the server and the first client render
  // agree on the markup.
  const [ref, drawn] = useReveal<HTMLUListElement>();

  return (
    <StoryStep
      id="pricing"
      n="04"
      label="What Stranded costs"
      headline={
        <>
          Charge $10 or $100.
          <br />
          <em>Our ${ours} never moves.</em>
        </>
      }
      lead="Your listing, your price. Ours is flat, and it is a separate bill."
    >
      <Reveal delay={100}>
        <div className="mt-10 grid overflow-hidden rounded-lg border border-ink/15 bg-paper shadow-raise lg:grid-cols-2">
          <div className="flex flex-col gap-6 border-b border-ink/15 p-6 md:p-7 lg:border-b-0 lg:border-r">
            <Fact
              tone="ok"
              big="100%"
              title="of your price goes to you"
              body="Your customer pays on your own checkout, into your own Stripe. We never hold the card and never take a percentage."
            />
            <Fact
              tone="accent"
              big={`$${ours}`}
              title="a month per customer, to us"
              body="For each customer who used your agent that month, from your prepaid Stranded wallet."
            />
            <p className="mt-auto border-t border-ink/15 pt-4 text-sm font-medium">
              You pay nothing until somebody turns up.
            </p>
          </div>

          <div className="p-6 md:p-7">
            <p className="text-[15px] font-semibold">What one customer is worth to you, a month</p>
            <ul ref={ref} className="mt-7 flex flex-col gap-5">
              {PRICES.map((price, i) => (
                <li key={price} className="relative flex items-center gap-4">
                  <span className="w-[92px] shrink-0 whitespace-nowrap text-sm text-muted-foreground">
                    Charge <span className="font-semibold text-ink">${price}</span>
                  </span>
                  <div className="flex h-7 flex-1 overflow-hidden rounded-sm bg-sunken">
                    <span className="h-full shrink-0 bg-[var(--accent)]" style={{ width: `${(ours * 100) / TOP}%` }} />
                    <span
                      className={`h-full origin-left bg-[var(--ok)] transition-transform duration-700 ease-out motion-reduce:scale-x-100 ${
                        drawn ? "scale-x-100" : "scale-x-0"
                      }`}
                      style={{ width: `${((price - ours) * 100) / TOP}%`, transitionDelay: `${i * 180}ms` }}
                    />
                  </div>
                  <span className="w-[72px] shrink-0 text-right text-sm">
                    <span className="font-semibold">${price - ours}</span>{" "}
                    <span className="text-muted-foreground">yours</span>
                  </span>
                  {price === TOP && (
                    <span
                      aria-hidden
                      className={`absolute right-1 top-full mt-1 hidden rotate-[-4deg] items-end gap-0.5 text-[22px] leading-none text-[var(--accent)] md:flex ${hand.className}`}
                    >
                      all yours
                      <svg viewBox="0 0 24 24" className="mb-2 h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                        <path className="lp-draw" pathLength={1} d="M3 21 C 10 19, 14 13, 14 3" />
                        <path d="M10 7 L14 3 L18 7" />
                      </svg>
                    </span>
                  )}
                </li>
              ))}
            </ul>

            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 border-t md:mt-10 border-ink/15 pt-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm bg-[var(--ok)]" />
                Yours, in your Stripe
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent)]" />
                Our ${ours}, from your wallet
              </span>
              <span className="basis-full">
                Before your own model tokens and payment fees, which stay on your accounts, at cost.
              </span>
            </div>
          </div>
        </div>
      </Reveal>
    </StoryStep>
  );
}
