"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { Reveal } from "./HarmonyComponents";

// THE PROBLEM NOBODY'S SOLVING (owner's copy, 29 Sep 2026), straight after
// the "Gumroad for AI agents" hero and before the press shows the answer.
// The list is what a builder would have to make themselves to sell one agent
// to strangers; the dark cell is the whole reply to it. It sits on the same
// ink/12 plate as the rest of the page's gap-px grids.
//
// Two lines are softer than the owner's draft on purpose. "Protection so
// nobody walks off with your knowledge base" became a wall between each
// customer and your setup, because customers cannot open the builder's
// config, files or keys, but nothing stops a model from quoting what it was
// given. And there is no booking link, so "book a call" is the contact page.
const DIY = [
  "A separate copy of your agent for every customer",
  "Logins and a dashboard for each customer",
  "A safe place to store your customers' passwords and API keys",
  "A public page and payment link",
  "Usage limits so one customer can't burn your AI credits",
  "A wall between every customer and your setup",
  "Servers you pay for even when nobody's using them",
];

export function ProblemSection() {
  return (
    <section id="problem" className="scroll-mt-24 bg-[var(--page-bg)] px-4 pb-24 pt-4 text-ink sm:px-6 md:pb-28 lg:px-8">
      <div className="mx-auto max-w-[1200px]">
        <Reveal>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
            The problem nobody&apos;s solving
          </p>
          <h2 className="mt-5 max-w-[980px] text-4xl font-light leading-[1.04] tracking-[-0.03em] md:text-[56px] [&_em]:font-semibold">
            Building an AI agent got easy. <em>Selling one to hundreds of people didn&apos;t.</em>
          </h2>
          <div className="mt-6 grid max-w-[980px] gap-4 text-base leading-relaxed text-muted-foreground md:grid-cols-2 md:gap-10 md:text-lg">
            <p>
              Today&apos;s tools help you build an agent for yourself. The moment you want strangers to
              pay for it, you&apos;re on your own: every customer needs their own copy, their own login,
              their own data kept safe, their own usage tracked and billed.
            </p>
            <p>
              That layer, from &ldquo;I built an agent&rdquo; to &ldquo;people pay me for it every
              month,&rdquo; is where most agents die.{" "}
              <span className="text-ink">
                So thousands of genuinely useful vertical agents never leave their creator&apos;s laptop.
              </span>
            </p>
          </div>
        </Reveal>

        <Reveal delay={150}>
          <div className="mt-12 grid gap-px overflow-hidden rounded-lg border border-ink/12 bg-ink/12 lg:grid-cols-[1.35fr_1fr]">
            <div className="bg-[var(--page-bg)] p-6 md:p-9">
              <p className="text-[15px] font-semibold">Selling an AI agent yourself means building:</p>
              <ul className="mt-5 flex flex-col gap-3">
                {DIY.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-[15px] leading-snug text-muted-foreground">
                    <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-err-soft text-err">
                      <X className="h-3.5 w-3.5" strokeWidth={2.5} />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
              <p className="mt-6 border-t border-ink/15 pt-5 text-[15px] font-medium">That&apos;s weeks of work.</p>
            </div>

            <div className="flex flex-col justify-between gap-10 bg-ink p-6 text-paper md:p-9">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] opacity-60">On Stranded</p>
              <p className="text-5xl font-light leading-[1.02] tracking-[-0.04em] md:text-[64px]">
                10 minutes
                <br />
                <em className="font-semibold">and a link.</em>
              </p>
              <div className="flex flex-col gap-4">
                <p className="font-mono text-sm opacity-70">stranded.page/your-org/your-agent</p>
                <Link
                  href="/signup"
                  className="inline-flex h-12 w-full items-center justify-center rounded-md bg-paper px-6 text-[15px] font-medium text-ink transition-opacity hover:opacity-85 sm:w-auto sm:self-start"
                >
                  Build yours
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
