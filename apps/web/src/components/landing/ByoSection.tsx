"use client";

import type { CSSProperties } from "react";
import { ChevronDown, CreditCard, Gauge, KeyRound, LogOut, Plug, ShieldCheck, type LucideIcon } from "lucide-react";
import { PRICE_PER_ACTIVE_END_USER_CENTS } from "@/lib/pricing";
import { agentSeed, SHAPE_TRAIT } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { Reveal, StoryStep } from "./HarmonyComponents";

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

// "You stay in control", the owner's six (29 Sep 2026), under the diagram.
// "100%" is said with our fee beside it, as landing-copy.test.ts insists.
// "Your knowledge stays private" is held to what is true: a customer cannot
// open your setup, files or keys (nothing stops a model quoting from them).
const CONTROL: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: KeyRound, title: "Your model", body: "Bring any LLM you like. We don't sell or push any." },
  { icon: Plug, title: "Your connections", body: "Plug in the tools and APIs that make your agent truly vertical." },
  { icon: ShieldCheck, title: "Your knowledge stays private", body: "Customers get the answers. They never open your setup, your files or your keys." },
  { icon: Gauge, title: "Your bill stays safe", body: "Every run is counted and capped per customer." },
  {
    icon: CreditCard,
    title: "Your money",
    body: `Your own payment gateway, and 100% of what customers pay you. Our $${PRICE_PER_ACTIVE_END_USER_CENTS / 100} per active customer is a separate bill.`,
  },
  { icon: LogOut, title: "Your agent", body: "Export it and leave any time." },
];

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
          You stay in control. <em>We run the harness.</em>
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

      <Reveal delay={150}>
        <div className="mt-12 grid gap-px overflow-hidden rounded-lg border border-ink/12 bg-ink/12 sm:grid-cols-2 lg:grid-cols-3">
          {CONTROL.map(({ icon: Icon, title, body }) => (
            <div key={title} className="flex flex-col gap-2 bg-[var(--page-bg)] p-5 md:p-6">
              <Icon className="h-[18px] w-[18px] text-[var(--accent)]" strokeWidth={1.5} />
              <p className="mt-1 text-[15px] font-semibold">{title}</p>
              <p className="text-sm leading-normal text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </Reveal>
    </StoryStep>
  );
}
