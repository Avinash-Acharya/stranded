"use client";

import type { CSSProperties } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CreditCard,
  LayoutDashboard,
  Lock,
  LogIn,
  type LucideIcon,
} from "lucide-react";
import { agentSeed, Blobatar, personSeed, SHAPE_TRAIT } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { Reveal } from "./HarmonyComponents";

// HOW IT WORKS, AS A PRINT RUN (26 Sep 2026).
//
// The owner's one pick from the "print on demand" direction: the builder
// designs one agent, we print a copy per customer, the customer pays the
// builder. It replaces EarnSection's three paragraphs saying the same thing,
// because a copy visibly leaving the press is the claim, not an illustration
// of it.
//
// NO NUMBER ON THE MONEY. The coins and the "paid you" badge carry a bare
// dollar sign on purpose (owner, 26 Sep 2026): a figure here reads as a
// price we set, and the price is the builder's. The sentences that used to
// sit under the press - "all of it", "our fee is a separate bill" - went with
// it; the pricing step says both, once.
//
// It sits on the page ground with no card around it. The three things in it
// are the cards.
const LEASE = { seed: agentSeed("northwind", "lease-review"), traits: SHAPE_TRAIT.triangle };

const LAYERS: { icon: LucideIcon; label: string }[] = [
  { icon: LogIn, label: "Their sign-in" },
  { icon: CreditCard, label: "Your paywall" },
  { icon: LayoutDashboard, label: "Their dashboard" },
  { icon: Lock, label: "Their private vault" },
];

// A person is drawn as a blobatar too, seeded on an address, never a name.
const CUSTOMERS = [
  { email: "maya@harbourlets.co", name: "Maya", pronoun: "her" },
  { email: "raj@quayside.law", name: "Raj", pronoun: "his" },
  { email: "lena@tidewater.co", name: "Lena", pronoun: "her" },
];

// One 8s cycle, three copies a third of it apart. The coin leaves when its
// customer's row lights, so it lags its copy by the ship time.
const SHIP_AT = [0.8, 3.467, 6.133];
const PAY_AT = [3.4, 6.067, 8.733];
const delay = (s: number): CSSProperties => ({ animationDelay: `${s}s` });

function Label({ children, accent = false }: { children: string; accent?: boolean }) {
  return (
    <p
      className={`font-mono text-[11px] font-semibold uppercase tracking-[0.16em] lg:self-end lg:whitespace-nowrap ${
        accent ? "text-[var(--accent)]" : "text-muted-foreground"
      }`}
    >
      {children}
    </p>
  );
}

function DesignCard() {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-ink/15 bg-paper p-[18px] shadow-raise">
      <div className="flex items-center gap-3">
        <LiveBlobatar seed={LEASE.seed} traits={LEASE.traits} size={40} />
        <div>
          <p className="text-[15px] font-medium">Lease review</p>
          <p className="text-xs text-muted-foreground">by Northwind Legal</p>
        </div>
      </div>
      <ul className="flex flex-col gap-2 text-[13px] text-muted-foreground">
        {["Its job, in plain English", "Your model key", "Your tools", "Your prices"].map((t) => (
          <li key={t} className="flex items-center gap-2">
            <Check className="h-3.5 w-3.5 text-[var(--ok)]" strokeWidth={2} />
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PressCard() {
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-[var(--accent-line)] bg-paper p-3.5 shadow-raise">
      <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
        Stranded adds, per copy
      </p>
      {LAYERS.map(({ icon: Icon, label }, i) => (
        <div
          key={label}
          className="lp-stamp flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm"
          style={delay(i * 0.2)}
        >
          <Icon className="h-4 w-4" strokeWidth={1.5} />
          {label}
        </div>
      ))}
    </div>
  );
}

function Customers() {
  return (
    <div className="flex flex-col gap-2.5">
      {CUSTOMERS.map(({ email, name, pronoun }, i) => (
        <div
          key={email}
          className="lp-lit flex h-14 items-center gap-3 rounded-lg border border-ink/15 bg-paper px-3.5"
          style={delay(SHIP_AT[i])}
        >
          <Blobatar seed={personSeed(email)} size={32} />
          <div className="min-w-0 flex-1">
            <p className="text-sm">{name}&apos;s copy</p>
            <p className="text-[11px] text-muted-foreground">
              {pronoun} Drive, {pronoun} history
            </p>
          </div>
          <span
            className="lp-paid inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ok)]"
            style={delay(SHIP_AT[i])}
          >
            Paid you
            <Coin />
          </span>
        </div>
      ))}
    </div>
  );
}

function Coin() {
  return (
    <span className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-full border border-[var(--ok)] bg-ok-soft font-mono text-[11px] font-semibold text-[var(--ok)]">
      $
    </span>
  );
}

export function PressSection() {
  return (
    <section id="how" className="scroll-mt-24 bg-[var(--page-bg)] px-4 pb-4 pt-10 text-ink sm:px-6 md:pt-16 lg:px-8">
      <h2 className="sr-only">How it works</h2>
      <Reveal className="mx-auto max-w-[1200px]">
        {/* Desktop: one row, the copies travelling between the press and
            the customers, the money travelling back underneath. */}
        <div className="hidden grid-cols-[250px_minmax(40px,1fr)_262px_minmax(96px,1fr)_288px] gap-y-5 lg:grid">
          <Label>01 · You design it</Label>
          <span />
          <Label accent>02 · We print a copy per customer</Label>
          <span />
          <Label>03 · They pay you</Label>

          <DesignCard />
          <div aria-hidden className="relative flex items-center self-center">
            <span className="h-px flex-1 bg-ink/15" />
            <ChevronRight className="-ml-1 h-4 w-4 text-muted-foreground" />
          </div>
          <PressCard />
          <div aria-hidden className="relative mx-3 h-px self-center bg-ink/15">
            {SHIP_AT.map((s) => (
              <div key={s} className="lp-ship absolute inset-y-0 left-0 right-[30px]" style={delay(s)}>
                <span className="absolute left-0 top-1/2 flex h-[30px] w-[30px] -translate-y-1/2 items-center justify-center rounded-md border border-[var(--accent-line)] bg-paper">
                  <LiveBlobatar seed={LEASE.seed} traits={LEASE.traits} size={24} />
                </span>
              </div>
            ))}
          </div>
          <Customers />

          <div aria-hidden className="relative col-span-5 ml-[125px] mr-[144px] h-8 rounded-b-lg border-x border-b border-dashed border-ink/25">
            <ChevronUp className="absolute -left-[8.5px] -top-2.5 h-4 w-4 text-[var(--ok)]" strokeWidth={2} />
            {PAY_AT.map((s) => (
              <div key={s} className="lp-pay absolute inset-x-0 bottom-0 h-0" style={delay(s)}>
                <span className="absolute right-0 top-0 -translate-y-1/2 translate-x-1/2">
                  <Coin />
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Below lg: the same three steps, stacked. */}
        <div className="mx-auto flex max-w-md flex-col gap-4 lg:hidden">
          <Label>01 · You design it</Label>
          <DesignCard />
          <ChevronDown aria-hidden className="mx-auto h-5 w-5 text-muted-foreground" />
          <Label accent>02 · We print a copy per customer</Label>
          <PressCard />
          <ChevronDown aria-hidden className="mx-auto h-5 w-5 text-muted-foreground" />
          <Label>03 · They pay you</Label>
          <Customers />
        </div>
      </Reveal>
    </section>
  );
}
