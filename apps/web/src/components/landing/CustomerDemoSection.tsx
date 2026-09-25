"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { agentSeed, personSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { thinking } from "blobatar/expression";
import { Reveal, SectionHead } from "./HarmonyComponents";
import { cn } from "@/lib/utils";

// THE PRODUCT, PLAYED RATHER THAN DESCRIBED (21 Sep 2026).
//
// The page above this makes a claim - your customer signs in, pays you, and
// gets their own dashboard - and a claim about a screen is the one kind a
// sentence is worst at. So this is the screen, playing itself: a customer's
// sidebar with three agents in it, a question, the agent going to work with
// its stage line ticking over, an answer arriving a word at a time, and the
// balance dropping by one at the end of it.
//
// NOBODY HAS TO TOUCH IT. That is the whole design constraint. A visitor
// deciding in four seconds will not click a tab to understand a product, so
// there is no tab, no hover and no "try it" - it loops, and the three
// captions beside it light up as the moment each one describes goes past.
//
// EVERYTHING IN IT IS THE REAL COMPONENT where a real component exists: the
// faces are `LiveBlobatar` on the same seeds the app uses, wearing `thinking`
// while the scripted turn is open, because a marketing mock that does not
// match the product is a promise broken on day one.
//
// The transcript is invented and says so - `ANSWER` below is a plausible
// legal-ops agent, not a recording, and nothing here touches a socket.

const TEAM = "northwind";

type DemoAgent = { name: string; label: string; operator: string };

const AGENTS: DemoAgent[] = [
  { name: "lease-review", label: "Lease review", operator: "Northwind Legal" },
  { name: "inbox-triage", label: "Inbox triage", operator: "Northwind Legal" },
  { name: "weekly-digest", label: "Weekly digest", operator: "Cadence Ops" },
];

const CUSTOMER_EMAIL = "you@yourcustomer.com";

const QUESTION = "Which of my leases renew before the 30th?";

const STAGES = ["Reading your Google Drive", "Opening 4 documents", "Checking renewal dates"];

const ANSWER =
  "Two of them. **Harbour Street** auto-renews on the 27th unless you give notice by the 22nd, and **Unit 3, Waterside** renews on the 29th at the higher rate. I have drafted the notice for Harbour Street - say the word and I will send it.";

/**
 * One pass of the loop, as phases with durations. A table rather than a chain
 * of `setTimeout`s so the whole performance is legible in one place and the
 * cleanup is one `clearTimeout`.
 *
 * `caption` is which of the three points beside the window is lit while this
 * phase runs - the argument the moment on screen is making.
 */
type Phase = {
  key: "idle" | "asking" | "working" | "answering" | "settled";
  ms: number;
  caption: 0 | 1 | 2;
};

const PHASES: Phase[] = [
  { key: "idle", ms: 1_200, caption: 0 },
  { key: "asking", ms: 1_400, caption: 0 },
  { key: "working", ms: 4_200, caption: 1 },
  { key: "answering", ms: 4_800, caption: 2 },
  { key: "settled", ms: 3_600, caption: 2 },
];

// A CAPTION NARRATES THE WINDOW. IT DOES NOT ARGUE (22 Sep 2026).
//
// These three were three paragraphs making the same three points the section
// below (`ValueSection`, "what you are not building") makes at length: their
// sign-in, their vault, your processor - in that order, in both places, one
// scroll apart. Two blocks saying one thing is the page arguing with itself
// about which of them the reader is meant to believe.
//
// So the split is by JOB rather than by topic. These say what is on screen
// at this second, in one line, because a caption whose moment has passed is
// a caption nobody finishes. The cost of building any of it - the weeks, the
// systems, the part nobody budgets for - belongs to the section below, and
// only to it.
const CAPTIONS: { title: string; body: ReactNode }[] = [
  {
    title: "Their sign-in, not yours",
    body: "Signed in as themselves, looking at every agent they bought - from you and from anyone else.",
  },
  {
    title: "Their accounts, their data",
    body: (
      <>
        It is reading their Drive, on a token in{" "}
        <strong className="font-semibold text-ink">
          a per-customer vault you never see and never hold
        </strong>
        .
      </>
    ),
  },
  {
    title: "Your price, your processor",
    body: "One run came off their balance. What they paid for it never passed through us.",
  },
];

// THE NUMBERS, UNDER THE WINDOW. The captions argue; these state. Each one is
// a fact the rest of the page already commits to somewhere - the cut, the
// revenue share, the seven triggers, and the amount of billing, auth and
// dashboard code the builder writes - so none of it can drift without a
// second surface going wrong at the same time. No number here is a
// projection, a benchmark or a customer count, which is the usual way a strip
// like this starts lying.
const NUMBERS: { value: string; label: string }[] = [
  { value: "100%", label: "of the revenue is yours" },
  { value: "0%", label: "taken by us, on any plan" },
  { value: "7", label: "ways to wake an agent" },
  { value: "0", label: "lines of code you write" },
];

/** The answer, revealed a few characters a frame while the answering phase
 *  runs. Reduced motion gets the whole thing at once. */
function useTypedAnswer(active: boolean, reduced: boolean): string {
  const [chars, setChars] = useState(0);
  useEffect(() => {
    if (!active) {
      setChars(0);
      return;
    }
    if (reduced) {
      setChars(ANSWER.length);
      return;
    }
    // Four characters a frame at ~60fps clears the whole answer inside the
    // phase with room to spare, and reads like a model streaming rather than
    // a teleprinter.
    let raf = 0;
    const tick = () => {
      setChars((n) => {
        if (n >= ANSWER.length) return n;
        raf = requestAnimationFrame(tick);
        return n + 4;
      });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, reduced]);
  return ANSWER.slice(0, chars);
}

export function CustomerDemoSection() {
  const reduced = Boolean(useReducedMotion());
  const [phaseIndex, setPhaseIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const frameRef = useRef<HTMLDivElement | null>(null);

  // Nothing plays until the window is actually on screen. A loop running
  // behind the fold is a timer nobody is watching, and a dozen blobatars
  // animating in a tab somebody left parked on the hero.
  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry?.isIntersecting === true),
      { threshold: 0.25 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    // Reduced motion gets the finished frame and holds it: the point of this
    // block is what the screen contains, and the animation is how that is
    // delivered rather than what it says.
    if (reduced) {
      setPhaseIndex(PHASES.length - 1);
      return;
    }
    const id = setTimeout(
      () => setPhaseIndex((n) => (n + 1) % PHASES.length),
      PHASES[phaseIndex]!.ms,
    );
    return () => clearTimeout(id);
  }, [visible, reduced, phaseIndex]);

  const phase = PHASES[phaseIndex]!;
  const working = phase.key === "working";
  const asked = phase.key !== "idle";
  const answering = phase.key === "answering" || phase.key === "settled";
  const typed = useTypedAnswer(answering, reduced);

  // The stage line is the agent's own tool label ticking over, the way the
  // real chat's status bar does it.
  const [stageStep, setStageStep] = useState(0);
  useEffect(() => {
    if (!working || reduced) {
      setStageStep(0);
      return;
    }
    const id = setInterval(() => setStageStep((n) => n + 1), 1_300);
    return () => clearInterval(id);
  }, [working, reduced]);

  const runsLeft = phase.key === "settled" ? 17 : 18;

  const active = AGENTS[0]!;
  const seed = useMemo(() => agentSeed(TEAM, active.name), [active.name]);

  return (
    <section
      id="demo"
      className="border-b border-ink/15 bg-[var(--page-bg)] px-4 py-16 text-ink sm:px-6 md:py-24 lg:px-8"
    >
      <div className="mx-auto max-w-7xl">
        <Reveal>
          <SectionHead
            accent
            eyebrow="What your customer sees"
            lead="You write the agent. Everything else in this window already exists."
            className="mb-8 md:mb-12"
          />
        </Reveal>

        {/* THE WINDOW IS THE ARGUMENT, so it gets the room (21 Sep 2026).
            It was 1.55fr inside a max-w-6xl and the transcript read as a
            thumbnail - the one block on the page somebody is meant to
            actually look at was the smallest thing in its own section. The
            captions beside it are three short paragraphs and do not need
            more than they have. */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-12">
          <Reveal>
            <div
              ref={frameRef}
              className="overflow-hidden rounded-lg border border-ink/15 bg-paper shadow-pop"
            >
              {/* Browser chrome, reduced to the one thing it is here to say:
                  this is a URL on your own agent's address, and the person
                  looking at it is signed in as themselves. */}
              <div className="flex items-center gap-3 border-b border-ink/15 px-3 py-2">
                <span className="flex gap-1.5">
                  <span className="h-2 w-2 rounded-full border border-ink/25" />
                  <span className="h-2 w-2 rounded-full border border-ink/25" />
                  <span className="h-2 w-2 rounded-full border border-ink/25" />
                </span>
                <span className="min-w-0 flex-1 truncate rounded-md border border-ink/15 px-2 py-1 font-mono text-[10px] text-ink/50">
                  stranded.page/dashboard/a/{TEAM}/{active.name}/chat
                </span>
              </div>

              <div className="flex min-h-[26rem] md:min-h-[34rem]">
                {/* THE SIDEBAR IS THE PITCH. Three agents from two operators,
                    lined up like a messaging app, because "your customer gets
                    their own dashboard" is a sentence and this is the thing. */}
                <aside className="hidden w-56 shrink-0 flex-col border-r border-ink/15 sm:flex">
                  <p className="px-3 pb-2 pt-3 font-mono text-[9px] font-bold uppercase tracking-[0.18em] text-ink/40">
                    Your agents
                  </p>
                  {AGENTS.map((a, i) => (
                    <div
                      key={a.name}
                      className={cn(
                        "flex items-center gap-2 px-3 py-2",
                        i === 0 && "bg-ink/[0.06]",
                      )}
                    >
                      <LiveBlobatar
                        seed={agentSeed(TEAM, a.name)}
                        size={26}
                        pinned={i === 0 && working ? thinking : undefined}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-[12px] font-medium leading-tight text-ink/80">
                          {a.label}
                        </span>
                        <span className="block truncate text-[10px] leading-tight text-ink/40">
                          {a.operator}
                        </span>
                      </span>
                    </div>
                  ))}
                  <div className="mt-auto flex items-center gap-2 border-t border-ink/15 px-3 py-2.5">
                    <LiveBlobatar seed={personSeed(CUSTOMER_EMAIL)} size={22} />
                    <span className="truncate text-[10px] text-ink/40">{CUSTOMER_EMAIL}</span>
                  </div>
                </aside>

                <div className="flex min-w-0 flex-1 flex-col">
                  {/* The meter, where the real one is: a chip over the
                      conversation saying what is left. */}
                  <div className="flex items-center justify-between gap-3 border-b border-ink/15 px-4 py-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <LiveBlobatar seed={seed} size={22} pinned={working ? thinking : undefined} />
                      <span className="truncate text-[12px] font-semibold text-ink/80">
                        {active.label}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full border border-ink/15 px-2 py-0.5 font-mono text-[10px] tabular-nums text-ink/50">
                      {runsLeft} runs left
                    </span>
                  </div>

                  {/* Bottom-anchored, the way a real transcript sits: new messages
                      rise off the composer rather than hanging from the top of an
                      empty pane. */}
                  <div className="flex flex-1 flex-col justify-end gap-4 px-4 py-4">
                    <div
                      className={cn(
                        "flex justify-end transition-opacity duration-500",
                        asked ? "opacity-100" : "opacity-0",
                      )}
                    >
                      <p className="max-w-[80%] rounded-lg rounded-br-xs bg-ink px-3.5 py-2.5 text-[13px] leading-relaxed text-paper md:text-[15px]">
                        {QUESTION}
                      </p>
                    </div>

                    {working && (
                      <div className="flex items-start gap-2">
                        <LiveBlobatar seed={seed} size={28} pinned={thinking} />
                        <p className="flex items-center gap-2 pt-1 font-mono text-[11px] text-ink/50">
                          <span
                            aria-hidden
                            className="inline-block h-1.5 w-1.5 animate-pulse rounded-full"
                            style={{ background: "var(--accent)" }}
                          />
                          {STAGES[Math.min(stageStep, STAGES.length - 1)]}
                        </p>
                      </div>
                    )}

                    {answering && (
                      <div className="flex items-start gap-2">
                        <LiveBlobatar seed={seed} size={28} />
                        <p className="max-w-[92%] text-[13px] leading-relaxed text-ink/80 md:text-[15px]">
                          {/* The bolds are markdown in the real transcript;
                              here they are split rather than parsed, because
                              a markdown renderer on the landing page is a
                              dependency bought for two phrases. */}
                          {typed.split("**").map((chunk, i) =>
                            i % 2 === 1 ? (
                              <strong key={i} className="font-semibold text-ink">
                                {chunk}
                              </strong>
                            ) : (
                              <span key={i}>{chunk}</span>
                            ),
                          )}
                          {!reduced && typed.length < ANSWER.length && (
                            <span className="ml-0.5 inline-block h-3 w-1.5 translate-y-0.5 bg-ink/60" />
                          )}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="border-t border-ink/15 px-4 py-2.5">
                    <p className="rounded-md border border-ink/15 px-3 py-2 text-[12px] text-ink/30">
                      Message {active.label}...
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>

          {/* The argument, three points, lit one at a time by the moment on
              screen. Reading them in order is the same thing as watching the
              window in order - which is what makes this a caption rather than
              a second feature list. */}
          <Reveal delay={150}>
            {/* `h-full` with `justify-center` left the ink backing plate showing
                above and below the three cells, which reads as a bright bar in
                dark mode rather than as the hairline it is. The cells grow
                instead. */}
            <ol className="grid h-full grid-rows-3 gap-px bg-ink/12">
              {CAPTIONS.map((c, i) => {
                const lit = phase.caption === i;
                return (
                  <li key={c.title} className="flex flex-col gap-2 bg-[var(--page-bg)] p-5 md:p-6">
                    <span className="flex items-center gap-2.5">
                      <span
                        className="h-1.5 w-1.5 shrink-0 transition-opacity duration-500"
                        style={{
                          background: lit ? "var(--accent)" : "var(--ink)",
                          opacity: lit ? 1 : 0.2,
                        }}
                      />
                      <span
                        className="text-lg font-light leading-tight tracking-tight transition-colors duration-500 md:text-xl"
                        style={{ color: lit ? "var(--accent)" : undefined }}
                      >
                        {c.title}
                      </span>
                    </span>
                    <p className="text-[13px] font-light leading-snug text-ink/50 md:text-sm">
                      {c.body}
                    </p>
                  </li>
                );
              })}
            </ol>
          </Reveal>
        </div>

        <Reveal delay={250}>
          <dl className="mt-8 grid grid-cols-2 gap-px bg-ink/12 md:grid-cols-4">
            {NUMBERS.map((n) => (
              <div key={n.label} className="bg-[var(--page-bg)] px-5 py-5 md:px-6 md:py-6">
                <dt className="text-3xl font-thin leading-none tracking-tight tabular-nums md:text-4xl">
                  {n.value}
                </dt>
                <dd className="mt-2 text-[12px] font-light leading-snug text-ink/50 md:text-[13px]">
                  {n.label}
                </dd>
              </div>
            ))}
          </dl>

          <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.18em] text-ink/35">
            Illustration - a real screen, an invented conversation
          </p>
        </Reveal>
      </div>
    </section>
  );
}
