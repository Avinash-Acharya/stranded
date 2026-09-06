"use client";

import Link from "next/link";
import { Reveal } from "./HarmonyComponents";

const ACCENT = "var(--accent)";

// TODO(kb §11a.6): re-verify these against the KB before launch — §11a.6 asks
// for a price check before any pricing surface ships. Figures below are §11a.1
// as written. The Scale "Control" row is still an open decision (§17 #10).
type Tier = {
  name: string;
  price: string;
  period?: string;
  sub: string;
  rows: [string, string][];
  cta: string;
  featured?: boolean;
};

const tiers: Tier[] = [
  {
    name: "Free",
    price: "$0",
    sub: "For one person, forever.",
    rows: [
      ["People", "1"],
      ["Agents", "1"],
      ["Background runs", "200 / mo"],
      ["Tools", "Your keys, your MCP servers"],
      ["Model", "Bring your own"],
    ],
    cta: "Start free",
  },
  {
    name: "Pro",
    price: "$29",
    period: "/mo",
    sub: "Up to 10 people, one shared memory.",
    rows: [
      ["People", "Up to 10"],
      ["Agents", "5"],
      ["Background runs", "Unlimited"],
      ["Tools", "Your keys, your MCP servers"],
      ["Model", "Bring your own"],
    ],
    cta: "Start free",
    featured: true,
  },
  {
    name: "Scale",
    price: "$99",
    period: "/mo",
    sub: "When the audit trail matters.",
    rows: [
      ["People", "Unlimited"],
      ["Agents", "Unlimited"],
      ["Background runs", "Unlimited"],
      ["Tools", "Your keys, your MCP servers"],
      ["Control", "Audit retention, approval policy"],
    ],
    cta: "Start free",
  },
];

function TierColumn({ tier, index }: { tier: Tier; index: number }) {
  return (
    <div
      className={`relative flex flex-col bg-paper ${
        index > 0 ? "border-t border-ink md:border-l md:border-t-0" : ""
      } ${tier.featured ? "md:shadow-[10px_10px_0_0_var(--brut-shadow)]" : ""}`}
    >
      <div
        className={`border-b border-ink px-6 py-7 md:px-8 md:py-9 ${
          tier.featured ? "bg-band text-band-foreground" : ""
        }`}
      >
        {/* Fixed height so the badge on the featured tier doesn't push its rows
            out of alignment with the columns either side of it. */}
        <div className="mb-5 flex min-h-[26px] items-center justify-between">
          <span className="font-mono text-xs font-bold uppercase tracking-[0.2em]">
            {tier.name}
          </span>
          {tier.featured && (
            <span
              className="border px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.15em]"
              style={{ borderColor: ACCENT, color: ACCENT }}
            >
              Most teams
            </span>
          )}
        </div>

        <p className="flex items-baseline gap-1">
          <span
            className="text-5xl font-thin tracking-tight md:text-6xl"
            style={tier.featured ? { color: ACCENT } : undefined}
          >
            {tier.price}
          </span>
          {tier.period && (
            <span
              className={`font-mono text-sm ${tier.featured ? "text-band-foreground/50" : "text-ink/40"}`}
            >
              {tier.period}
            </span>
          )}
        </p>

        <p
          className={`mt-3 text-sm font-light ${
            tier.featured ? "italic text-band-foreground/70" : "text-ink/55"
          }`}
        >
          {tier.sub}
        </p>
      </div>

      <div className="flex-1">
        {tier.rows.map(([label, value]) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-4 border-b border-ink/10 px-6 py-3.5 md:px-8"
          >
            <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.15em] text-ink/40">
              {label}
            </span>
            <span
              className={`text-right text-sm ${
                value === "Unlimited" ? "font-mono font-bold uppercase tracking-[0.1em]" : "font-light text-ink/75"
              }`}
            >
              {value}
            </span>
          </div>
        ))}
      </div>

      <div className="p-6 md:p-8">
        <Link
          href="/signup"
          className={`block w-full border px-6 py-3 text-center font-mono text-xs font-bold uppercase tracking-widest transition-colors duration-200 ${
            tier.featured
              ? "border-ink bg-ink text-paper hover:bg-paper hover:text-ink"
              : "border-ink bg-transparent hover:bg-ink hover:text-paper"
          }`}
        >
          {tier.cta}
        </Link>
      </div>
    </div>
  );
}

export function PricingSection() {
  return (
    <section id="pricing" className="border-b border-ink bg-[var(--page-bg)] text-ink">
      <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6 md:py-40 lg:px-8">
        <Reveal>
          <div className="mb-4 flex items-center gap-3">
            <span className="h-1 w-1 bg-ink" />
            <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink/60">
              Pricing
            </span>
          </div>

          <h2 className="mb-6 max-w-3xl text-5xl font-thin uppercase leading-[0.95] tracking-tight md:text-7xl">
            Flat price.
            <br />
            <span className="font-normal italic">Per team.</span>
          </h2>

          <p className="mb-10 max-w-xl text-lg font-light leading-relaxed text-ink/70 md:mb-16 md:text-xl">
            No per-seat. No per-run. No meter running while you sleep.
          </p>
        </Reveal>

        <Reveal delay={150}>
          <div className="grid border border-ink md:grid-cols-3">
            {tiers.map((tier, i) => (
              <TierColumn key={tier.name} tier={tier} index={i} />
            ))}
          </div>
        </Reveal>
      </div>

      {/* The argument, not the table. Second of three inverted bands. */}
      <div className="bg-band px-6 py-20 text-band-foreground md:px-12 md:py-28">
        <div className="mx-auto max-w-4xl">
          <Reveal>
            {/* font-light for the same reason as the taxonomy band — see there. */}
            {/* Categories, never names. A named competitor's pricing on your
                own homepage goes stale in weeks - these three lines were
                vendor-specific and one of them was wrong inside a month - and
                it hands the visitor a shopping list on the way out. The shapes
                are what is being argued with; they outlive whoever is currently
                shipping them. */}
            <div className="text-3xl font-light leading-[1.15] tracking-tight md:text-6xl">
              <p className="text-band-foreground/40">Workflow builders meter executions.</p>
              <p className="text-band-foreground/40">Automation tools meter tasks.</p>
              <p className="text-band-foreground/40">Agent platforms won&rsquo;t publish a number.</p>
              <p className="mt-4 font-normal italic">We charge $29.</p>
            </div>
          </Reveal>

          <Reveal delay={200}>
            <div className="mt-14 grid gap-6 border-t border-band-foreground/15 pt-10 font-mono text-[11px] leading-relaxed tracking-wide text-band-foreground/45 md:mt-20 md:grid-cols-2 md:gap-x-12">
              {/* Five commitments, and all five stay — they are the fine print
                  a flat price has to publish. What went is the second sentence
                  each one had explaining the first. */}
              <p>
                <span className="text-band-foreground/80">Unlimited is bounded</span> by a loop policy — max
                steps, token ceiling, retry limits — and a fair-use ceiling you will not reach. If a
                cap halts something, we name the agent that ate it.
              </p>
              <p>
                <span className="text-band-foreground/80">Schedules run every 15 minutes at the fastest,</span>{" "}
                on every tier. Need faster? Webhooks fire the moment they arrive.
              </p>
              <p>
                <span className="text-band-foreground/80">Bring your own model key.</span> No markup on
                inference, and no third party&rsquo;s per-call meter under a price we published.
              </p>
              <p>
                <span className="text-band-foreground/80">Nothing is created that you didn&rsquo;t create.</span>{" "}
                No seeded agent, no credential you didn&rsquo;t paste, no job you didn&rsquo;t
                approve.
              </p>
              <p>
                <span className="text-band-foreground/80">No egress charge</span> anywhere in this stack —
                the structural reason unlimited is sayable at all.
              </p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
