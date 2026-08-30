"use client";

import Link from "next/link";
import { Reveal } from "./HarmonyComponents";

const ACCENT = "#e11d48";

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
      className={`relative flex flex-col bg-white ${
        index > 0 ? "border-t border-black md:border-l md:border-t-0" : ""
      } ${tier.featured ? "md:shadow-[10px_10px_0_0_#000]" : ""}`}
    >
      <div
        className={`border-b border-black px-6 py-7 md:px-8 md:py-9 ${
          tier.featured ? "bg-black text-white" : ""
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
              className={`font-mono text-sm ${tier.featured ? "text-white/50" : "text-black/40"}`}
            >
              {tier.period}
            </span>
          )}
        </p>

        <p
          className={`mt-3 text-sm font-light ${
            tier.featured ? "italic text-white/70" : "text-black/55"
          }`}
        >
          {tier.sub}
        </p>
      </div>

      <div className="flex-1">
        {tier.rows.map(([label, value]) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-4 border-b border-black/10 px-6 py-3.5 md:px-8"
          >
            <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.15em] text-black/40">
              {label}
            </span>
            <span
              className={`text-right text-sm ${
                value === "Unlimited" ? "font-mono font-bold uppercase tracking-[0.1em]" : "font-light text-black/75"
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
              ? "border-black bg-black text-white hover:bg-white hover:text-black"
              : "border-black bg-transparent hover:bg-black hover:text-white"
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
    <section id="pricing" className="border-b border-black bg-[#f4f4f4] text-black">
      <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6 md:py-40 lg:px-8">
        <Reveal>
          <div className="mb-4 flex items-center gap-3">
            <span className="h-1 w-1 bg-black" />
            <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-black/60">
              Pricing
            </span>
          </div>

          <h2 className="mb-6 max-w-3xl text-5xl font-thin uppercase leading-[0.95] tracking-tight md:text-7xl">
            Flat price.
            <br />
            <span className="font-normal italic">Per team.</span>
          </h2>

          <p className="mb-10 max-w-xl text-lg font-light leading-relaxed text-black/70 md:mb-16 md:text-xl">
            No per-seat. No per-run. No meter running while you sleep.
          </p>
        </Reveal>

        <Reveal delay={150}>
          <div className="grid border border-black md:grid-cols-3">
            {tiers.map((tier, i) => (
              <TierColumn key={tier.name} tier={tier} index={i} />
            ))}
          </div>
        </Reveal>
      </div>

      {/* The argument, not the table. Second of three inverted bands. */}
      <div className="bg-black px-6 py-20 text-white md:px-12 md:py-28">
        <div className="mx-auto max-w-4xl">
          <Reveal>
            {/* font-light for the same reason as the taxonomy band — see there. */}
            <div className="text-3xl font-light leading-[1.15] tracking-tight md:text-6xl">
              <p className="text-white/40">n8n meters executions.</p>
              <p className="text-white/40">Zapier meters tasks.</p>
              <p className="text-white/40">Lindy won&rsquo;t publish a number.</p>
              <p className="mt-4 font-normal italic">We charge $29.</p>
            </div>
          </Reveal>

          <Reveal delay={200}>
            <div className="mt-14 grid gap-6 border-t border-white/15 pt-10 font-mono text-[11px] leading-relaxed tracking-wide text-white/45 md:mt-20 md:grid-cols-2 md:gap-x-12">
              <p>
                <span className="text-white/80">Unlimited is bounded</span> by a loop policy — max
                steps, token ceiling, retry limits — plus a fair-use ceiling you will not reach. When
                a cap halts something, we tell you which agent ate it.
              </p>
              <p>
                <span className="text-white/80">Bring your own model key.</span> We never mark up
                inference, and we never put a third party&rsquo;s per-call meter underneath a flat
                rate we published.
              </p>
              <p>
                <span className="text-white/80">Nothing is created that you didn&rsquo;t create.</span>{" "}
                No seeded agent, no credential you didn&rsquo;t paste, no scheduled job you
                didn&rsquo;t approve.
              </p>
              <p>
                <span className="text-white/80">There is no egress charge</span> anywhere in this
                stack. That is the structural reason we can say unlimited at all.
              </p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
