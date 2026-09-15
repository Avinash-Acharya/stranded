"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { SuccessTick } from "@/components/ui/success-tick";
import { agentTabHref } from "@/lib/agent-nav";
import { cn } from "@/lib/utils";

// The first screen after login, when there is nothing to show yet.
//
// Same retention reason as the rest of this pass: value only arrives at the
// end of setup, so the person needs to see that they are moving. This turns
// "you have nothing" into "you are two of three of the way there", which is
// the same fact told in the direction that keeps someone going.
//
// Three steps, not five. Every one of them is a thing they must do before an
// agent can run at all - optional steps do not belong in a progress count,
// because a bar that cannot reach 100% is worse than no bar.
//
// Disappears entirely once complete: a completed checklist that stays on the
// page is clutter for the rest of the account's life.

export interface GettingStartedState {
  hasKeys: boolean;
  hasAgents: boolean;
  hasTasks: boolean;
}

interface Item {
  id: string;
  done: boolean;
  title: string;
  /** What it buys them. Not what it is. */
  unlocks: string;
  href: string;
  cta: string;
}

export function GettingStarted({
  state,
  agentName,
}: {
  state: GettingStartedState;
  /** The agent step 3 is about - the primary, or the first one there is.
   *  Null before there is any agent at all, which is also exactly when step 3
   *  is not the next step. The step used to point at `/agents` and rely on
   *  that page to pick; the page is gone, and "set a job" has a tab of its
   *  own now rather than a card buried in an eleven-card page. */
  agentName?: string | null;
}) {
  const items: Item[] = [
    {
      id: "key",
      done: state.hasKeys,
      title: "Add a model key",
      unlocks: "Your agents can think. You pay the provider directly — we never mark it up.",
      href: "/connections",
      cta: "Add a key",
    },
    {
      id: "agent",
      done: state.hasAgents,
      title: "Create an agent",
      unlocks: "Something that keeps working after you close the terminal.",
      href: "/agents/new",
      cta: "Create one",
    },
    {
      id: "task",
      done: state.hasTasks,
      title: "Give it something to do",
      unlocks: "A schedule, a webhook, an email — then it runs without you.",
      href: agentName ? agentTabHref(agentName, "schedule") : "/agents/new",
      cta: "Set a job",
    },
  ];

  const doneCount = items.filter((i) => i.done).length;
  if (doneCount === items.length) return null;

  // The first not-yet-done step. Only this one gets a button — three live CTAs
  // at once is a menu, and a menu is a decision the person has to make before
  // they can act.
  const next = items.find((i) => !i.done);

  return (
    <Card raised className="mb-8 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border p-5">
        <div className="flex items-center gap-4">
          {doneCount > 0 && <SuccessTick size={32} />}
          <div>
            <h2 className="text-base font-semibold text-foreground">
              {doneCount === 0 ? "Let’s get your first agent running" : "Nearly there"}
            </h2>
            <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">
              {doneCount} of {items.length} done — about {items.length - doneCount} minute
              {items.length - doneCount === 1 ? "" : "s"} left.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5" aria-hidden>
          {items.map((i) => (
            <span
              key={i.id}
              className={cn(
                "h-1.5 w-10 rounded-full transition-colors",
                i.done ? "bg-ok" : "bg-sunken",
              )}
            />
          ))}
        </div>
      </div>

      <ol className="divide-y divide-border">
        {items.map((item) => {
          const isNext = item.id === next?.id;
          return (
            <li
              key={item.id}
              className={cn(
                "flex flex-wrap items-center gap-4 p-5",
                item.done && "opacity-60",
                isNext && "bg-sunken",
              )}
            >
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border",
                  item.done ? "border-ok-line bg-ok-soft text-ok" : "border-border-strong",
                )}
              >
                {item.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>

              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "text-sm font-medium text-foreground",
                    item.done && "line-through decoration-1",
                  )}
                >
                  {item.title}
                </p>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">
                  {item.unlocks}
                </p>
              </div>

              {isNext && (
                <LinkButton href={item.href} size="sm">
                  {item.cta}
                </LinkButton>
              )}
            </li>
          );
        })}
      </ol>

      <p className="border-t border-border px-5 py-3 text-[13px] text-muted-foreground">
        Stuck on any of it?{" "}
        <Link href="/contact" className="text-accent underline underline-offset-4">
          Tell us where
        </Link>{" "}
        — we read every one.
      </p>
    </Card>
  );
}
