"use client";

import type { CSSProperties } from "react";
import { ChevronDown, CreditCard, KeyRound, Plug, type LucideIcon } from "lucide-react";
import { agentSeed, SHAPE_TRAIT } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { BookCallButton, Reveal, StoryStep } from "./HarmonyComponents";

// STEP THREE: BRING YOUR OWN EVERYTHING (26 Sep 2026, from the storefront
// direction, animated at the owner's request). What goes in is the builder's
// - key, tools, gateway - and what comes out is one copy per customer; the
// dark block in the middle is the only part that is ours. It replaces the
// three-lines section, which argued the same thing in prose.
//
// The packets run on CSS offset-path along the diagram's own curves, which
// are in px - so the diagram has one size (740 x 360) and below xl it is
// drawn again as a stack with no packets rather than scaled.
const INPUTS: { icon: LucideIcon; title: string; sub: string }[] = [
  { icon: KeyRound, title: "Your model key", sub: "any provider" },
  { icon: Plug, title: "Your tools", sub: "any MCP server" },
  { icon: CreditCard, title: "Your payment gateway", sub: "money goes to you" },
];

const RUNS = [
  "Sign-in",
  "Paywall and meter",
  "Dashboards",
  "Vault",
  "Schedules and long runs",
  "Approvals",
  "Knowledge base",
];

const MOVES = ["Your model", "Your connections", "Your tools", "Your skills", "Your knowledge base"];

const FACES = [
  { seed: agentSeed("northwind", "lease-review"), traits: SHAPE_TRAIT.triangle },
  { seed: agentSeed("cadence", "weekly-digest"), traits: SHAPE_TRAIT.boxy },
  { seed: agentSeed("harbour", "inbox-triage"), traits: SHAPE_TRAIT.round },
];

const IN_PATHS = [
  "M220 64 C 255 64, 245 180, 280 180",
  "M220 180 L280 180",
  "M220 296 C 255 296, 245 180, 280 180",
];
const OUT_PATH = "M510 180 L570 180";

function Input({ icon: Icon, title, sub, className = "", style }: (typeof INPUTS)[number] & { className?: string; style?: CSSProperties }) {
  return (
    <div className={`flex h-16 items-center gap-3 rounded-lg border border-ink/15 bg-paper px-4 shadow-raise ${className}`} style={style}>
      <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.5} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{title}</p>
        <p className="text-xs text-muted-foreground">{sub}</p>
      </div>
    </div>
  );
}

function Core({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return (
    <div className={`lp-hum flex flex-col gap-2 rounded-lg bg-ink p-6 text-paper ${className}`} style={style}>
      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] opacity-60">Stranded runs</p>
      <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 text-[15px] leading-[1.75] xl:grid-cols-1">
        {RUNS.map((r, i) => (
          <li key={r} className="lp-row" style={{ animationDelay: `${i}s` }}>
            {r}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Out({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return (
    <div className={`flex flex-col justify-center gap-0.5 rounded-lg border border-ink/15 bg-paper p-4 shadow-raise ${className}`} style={style}>
      <div className="mb-2 flex gap-1.5">
        {FACES.map(({ seed, traits }) => (
          <LiveBlobatar key={seed} seed={seed} traits={traits} size={28} />
        ))}
      </div>
      <p className="text-[15px] font-semibold">Your customers</p>
      <p className="text-xs text-muted-foreground">one copy each</p>
    </div>
  );
}

export function ByoSection() {
  return (
    <StoryStep
      id="byo"
      n="03"
      label="Bring your own everything"
      headline={
        <>
          We run the harness. <em>You own the rest.</em>
        </>
      }
      lead="Everything that costs money underneath stays on your accounts, at cost. We never buy your tokens, rent your connections or touch your revenue."
    >
      <Reveal delay={100}>
        <div aria-hidden className="relative mt-10 hidden h-[360px] w-[740px] xl:block">
          <svg width="740" height="360" viewBox="0 0 740 360" fill="none" className="absolute inset-0 text-[var(--accent)]">
            {IN_PATHS.map((d) => (
              <path key={d} d={d} stroke="currentColor" strokeOpacity={0.45} strokeWidth={1.5} />
            ))}
            <path d={OUT_PATH} className="text-ink" stroke="currentColor" strokeOpacity={0.3} strokeWidth={1.5} strokeDasharray="4 4" />
          </svg>
          {INPUTS.map((input, i) => (
            <Input key={input.title} {...input} className="absolute left-0 w-[220px]" style={{ top: 32 + i * 116 }} />
          ))}
          <Core className="absolute" style={{ left: 280, top: 50, width: 230, height: 260 }} />
          <Out className="absolute" style={{ left: 570, top: 122, width: 170, height: 116 }} />
          {IN_PATHS.map((d, i) => (
            <span key={d} className="lp-pk" style={{ offsetPath: `path('${d}')`, animationDelay: `${i * 0.35}s` }} />
          ))}
          <span className="lp-pk lp-pk-out" style={{ offsetPath: `path('${OUT_PATH}')` }} />
        </div>

        <div className="mt-10 flex flex-col gap-3 xl:hidden">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {INPUTS.map((input) => (
              <Input key={input.title} {...input} />
            ))}
          </div>
          <ChevronDown aria-hidden className="mx-auto h-5 w-5 text-muted-foreground" />
          <Core />
          <ChevronDown aria-hidden className="mx-auto h-5 w-5 text-muted-foreground" />
          <Out />
        </div>
      </Reveal>

      {/* ALREADY BUILT ONE (owner, 30 Sep 2026). The first cut was a quiet
          bordered note and the owner said it lacked the page's energy; what
          it has to say is the whole bargain in one breath - what makes an
          agent vertical is the builder's, and the harness under it is the
          same for everyone, which is exactly why we can keep it running. So
          it is drawn the way the problem section is: a plate of two cells,
          the builder's half lit row by row, ours in ink. Ours is NOT listed
          again - the dark block above already is that list - it is named by
          what it does: the Gumroad part. "As it is" is held to those five
          things: a prompt, a key, MCP servers, skills and documents come
          across unchanged; an agent's own framework code does not, which is
          why "nothing gets rewritten" is not on the page. */}
      <Reveal delay={150}>
        <div className="mt-16">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
            Already built one?
          </p>
          <p className="mt-4 max-w-[960px] text-balance text-3xl font-light leading-[1.06] tracking-[-0.03em] md:text-[44px] [&_em]:font-semibold">
            Everything that makes your agent special comes from you. <em>The harness comes from us.</em>
          </p>

          <div className="mt-8 grid gap-px overflow-hidden rounded-lg border border-ink/12 bg-ink/12 lg:grid-cols-2">
            <div className="bg-[var(--page-bg)] p-6 md:p-8">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Yours, moved over as it is
              </p>
              <ul className="mt-5 flex flex-col gap-3">
                {MOVES.map((m, i) => (
                  <li key={m} className="lp-row flex items-center gap-3 text-[17px]" style={{ animationDelay: `${i}s` }}>
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden />
                    {m}
                  </li>
                ))}
              </ul>
              <p className="mt-6 border-t border-ink/15 pt-5 text-[15px] font-medium">
                The part that makes it vertical.
              </p>
            </div>

            <div className="flex flex-col justify-between gap-8 bg-ink p-6 text-paper md:p-8">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] opacity-60">
                Ours, the same for every agent
              </p>
              <div>
                <p className="text-4xl font-light leading-[1.02] tracking-[-0.04em] md:text-5xl">
                  One harness.
                  <br />
                  <em className="font-semibold">Every agent.</em>
                </p>
                <p className="mt-4 max-w-[380px] text-[15px] leading-relaxed opacity-70">
                  It&apos;s what turns your agent into a link people pay for. It&apos;s the same
                  under every agent here, so we keep it running and you never touch it.
                </p>
              </div>
              <BookCallButton
                label="Book a free migration call"
                className="h-12 w-full border-paper/25 text-paper hover:border-paper/60 sm:w-auto sm:self-start"
              />
            </div>
          </div>
        </div>
      </Reveal>
    </StoryStep>
  );
}
