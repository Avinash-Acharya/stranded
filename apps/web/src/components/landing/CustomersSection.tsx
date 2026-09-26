"use client";

import { CreditCard, LayoutDashboard, Lock, LogIn, ShieldCheck, type LucideIcon } from "lucide-react";
import { agentSeed, Blobatar, personSeed, SHAPE_TRAIT } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { Reveal, StoryStep } from "./HarmonyComponents";

// STEP ONE: WHAT A CUSTOMER GETS (26 Sep 2026, from the storefront
// direction). The window is the customer's own dashboard as it really is -
// every agent they hold down the left, from every operator, and an approval
// waiting in the chat - drawn rather than recorded, because it has to read at
// a glance and stay still enough to read. The faces are the real ones: an
// agent's face comes from its address, a person's from theirs.
//
// "Live today, not a mock-up" and its three screenshots came out on the same
// day (owner). The eight-week line now names the harness and the infra under
// it as well, because those are most of the eight weeks.
const AGENTS = [
  { team: "northwind", agent: "lease-review", name: "Lease review", by: "Northwind Legal", traits: SHAPE_TRAIT.triangle },
  { team: "harbour", agent: "inbox-triage", name: "Inbox triage", by: "Harbour", traits: SHAPE_TRAIT.round },
  { team: "cadence", agent: "weekly-digest", name: "Weekly digest", by: "Cadence Ops", traits: SHAPE_TRAIT.boxy },
];

const FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: LogIn, title: "Their sign-in", body: "Google or email. Nobody sees anybody else's chats." },
  { icon: LayoutDashboard, title: "Their dashboard", body: "Every agent they use, from you and anyone else." },
  { icon: CreditCard, title: "Your paywall", body: "Runs count down, renew on payment, refuse politely at zero." },
  { icon: Lock, title: "Their vault", body: "Their Drive and Gmail tokens, encrypted per customer. Never yours." },
  { icon: ShieldCheck, title: "Their approval", body: "Anything that acts waits for Allow." },
];

function CustomerWindow() {
  return (
    <div
      aria-hidden
      className="flex h-[452px] w-full min-w-0 flex-col overflow-hidden rounded-lg border border-ink/15 bg-paper shadow-pop xl:w-[632px] xl:shrink-0"
    >
      <div className="flex h-[38px] shrink-0 items-center gap-2.5 border-b border-ink/15 bg-sunken px-3.5">
        <div className="flex gap-1.5">
          <span className="h-[9px] w-[9px] rounded-full bg-ink/15" />
          <span className="h-[9px] w-[9px] rounded-full bg-ink/15" />
          <span className="h-[9px] w-[9px] rounded-full bg-ink/15" />
        </div>
        <div className="flex h-[22px] min-w-0 flex-1 items-center truncate rounded-md border border-ink/15 bg-paper px-2.5 font-mono text-[11px] text-muted-foreground">
          stranded.page/dashboard/a/northwind/lease-review/chat
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="hidden w-[176px] shrink-0 flex-col border-r border-ink/15 bg-sunken sm:flex">
          <p className="px-3.5 pb-2 pt-4 text-xs text-muted-foreground">Your agents</p>
          {AGENTS.map((a, i) => (
            <div
              key={a.agent}
              className={
                i === 0
                  ? "mx-1.5 flex items-center gap-2.5 rounded-md bg-paper px-2.5 py-2 shadow-raise"
                  : "flex items-center gap-2.5 px-4 py-2"
              }
            >
              <LiveBlobatar seed={agentSeed(a.team, a.agent)} traits={a.traits} size={28} />
              <div className="min-w-0">
                <p className={`truncate text-[13px] ${i === 0 ? "font-medium" : ""}`}>{a.name}</p>
                <p className="truncate text-[11px] text-muted-foreground">{a.by}</p>
              </div>
            </div>
          ))}
          <div className="flex-1" />
          <div className="flex items-center gap-2 border-t border-ink/15 px-3.5 py-3 text-[11px] text-muted-foreground">
            <Blobatar seed={personSeed("maya@harbourlets.co")} size={22} />
            <span className="truncate">maya@harbourlets.co</span>
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col bg-paper">
          <div className="flex h-11 shrink-0 items-center gap-2 border-b border-ink/15 px-4">
            <span className="flex-1 text-[13px] font-medium">Lease review</span>
            <span className="hidden h-[22px] items-center gap-1.5 rounded-full border border-ink/15 px-2 text-[11px] text-muted-foreground sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--ok)]" />
              Google Drive
            </span>
            <span className="inline-flex h-[22px] items-center rounded-full border border-ink/15 px-2 text-[11px] text-muted-foreground">
              99 runs left
            </span>
          </div>
          <div className="flex flex-1 flex-col justify-end gap-3.5 p-[18px]">
            <div className="max-w-[320px] self-end rounded-lg bg-ink px-3.5 py-2.5 text-sm text-paper">
              Which of my leases renew before the 30th?
            </div>
            <p className="text-sm leading-relaxed">
              Two. <b>Harbour Street</b> auto-renews on the 27th unless you give notice by the
              22nd, and <b>Unit 3, Waterside</b> renews on the 29th. I drafted the notice for
              Harbour Street.
            </p>
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--accent-line)] bg-sunken px-3 py-2.5">
              <span className="flex-1 text-[13px]">Send it from your Gmail?</span>
              <span className="inline-flex h-7 items-center rounded-md bg-ink px-3 text-xs text-paper">Allow</span>
              <span className="inline-flex h-7 items-center rounded-md border border-ink/15 bg-paper px-3 text-xs">Deny</span>
              <span className="inline-flex h-7 items-center rounded-md border border-ink/15 bg-paper px-3 text-xs">Always</span>
            </div>
          </div>
          <div className="px-4 pb-4">
            <div className="flex h-10 items-center rounded-md border border-ink/15 px-3 text-[13px] text-muted-foreground">
              <span className="lp-caret mr-1 inline-block h-[15px] w-px bg-ink" />
              Message Lease review…
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CustomersSection() {
  return (
    <StoryStep
      id="customers"
      n="01"
      label="What your customers get"
      headline={
        <>
          A real product, <em>not a chat link.</em>
        </>
      }
      lead="Every customer signs into their own copy of your agent, next to every other agent they use."
    >
      <Reveal delay={100} className="mt-10 flex flex-col gap-10 xl:mt-11 xl:flex-row xl:items-center">
        <CustomerWindow />
        <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:flex xl:flex-1 xl:flex-col">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <li key={title}>
              <p className="flex items-center gap-2 text-[17px] font-semibold">
                <Icon className="h-[18px] w-[18px] text-[var(--accent)]" strokeWidth={1.5} />
                {title}
              </p>
              <p className="mt-1 text-sm leading-normal text-muted-foreground">{body}</p>
            </li>
          ))}
        </ul>
      </Reveal>

      <Reveal delay={150}>
        <p className="mt-8 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-ink/15 bg-paper px-5 py-3.5 text-[15px]">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
            8 weeks
          </span>
          That is sign-in, paywall, dashboard, vault, the harness and the infra under it. You
          skip all of it.
        </p>
      </Reveal>
    </StoryStep>
  );
}
