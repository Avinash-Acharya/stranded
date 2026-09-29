"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { BookCallButton, Reveal } from "./HarmonyComponents";

// THE PROBLEM NOBODY'S SOLVING (owner's copy, 29 Sep 2026), straight after
// the "Gumroad for AI agents" hero and before the press shows the answer.
// The paragraphs that restated the list were cut the same day (owner: "we
// are repeating the problem"), so the list IS the argument: seven things a
// builder would make themselves, lit in turn on the same 7s `lp-row` pulse as
// the "Stranded runs" block further down, against the one-cell reply.
//
// "A wall around your setup" is held to what is true: customers cannot open
// the builder's config, files or keys (nothing stops a model quoting them).
const DIY = [
  "A copy of your agent per customer",
  "A login and dashboard for each",
  "A vault for their keys",
  "A public page",
  "Usage caps per customer",
  "A wall around your setup",
  "Servers that bill you while idle",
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
        </Reveal>

        <Reveal delay={150}>
          <div className="mt-10 grid gap-px overflow-hidden rounded-lg border border-ink/12 bg-ink/12 lg:grid-cols-[1.35fr_1fr]">
            <div className="bg-[var(--page-bg)] p-6 md:p-9">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Selling it yourself
              </p>
              <ul className="mt-5 flex flex-col gap-3">
                {DIY.map((item, i) => (
                  <li
                    key={item}
                    className="lp-row flex items-center gap-3 text-[15px] leading-snug"
                    style={{ animationDelay: `${i}s` }}
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-err-soft text-err">
                      <X className="h-3.5 w-3.5" strokeWidth={2.5} />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
              <p className="mt-6 border-t border-ink/15 pt-5 text-[15px] font-medium">Weeks of work.</p>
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
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  <Link
                    href="/signup"
                    className="inline-flex h-12 w-full items-center justify-center rounded-md bg-paper px-6 text-[15px] font-medium text-ink transition-opacity hover:opacity-85 sm:w-auto"
                  >
                    Build yours
                  </Link>
                  <BookCallButton className="h-12 w-full border-paper/25 text-paper hover:border-paper/60 sm:w-auto" />
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
