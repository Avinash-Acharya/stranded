"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import { Mark, Reveal, SectionHead, useReveal } from "./HarmonyComponents";

// "Say what you need, get an agent" was the one thing this product does that
// the page never showed (Sep 2026). The setup chat - where you describe a job
// and the agent comes back with its own name, model, schedule and tool list
// for you to confirm - existed only in the app, and a visitor's fair
// assumption from everything else on the page is that five agents means five
// forms.
//
// It is a demo rather than a sentence because the sentence is the part
// nobody believes. The section sits between the price and the triggers: a
// reader who has just been told what this costs is the one asking how much
// setup it buys.
//
// Two rules from the landing-page notes govern what this is allowed to be:
//
//   - Nothing may hide content behind motion. The loop is self-playing, in
//     view, and repeats; it never waits on the reader to scroll. Reduced
//     motion, and any browser where the observer never fires, gets the
//     finished state on first paint rather than an empty box.
//   - Every value in it is real. The rows are what the product actually
//     produces: a name, a BYOK model, a schedule (the floor is 10 minutes,
//     so a daily job is well inside it), MCP tools, and a directory listing -
//     which replaced a "memory: shared with the team" row on 22 Sep 2026,
//     because team memory is not what this keeps any more and every agent
//     made here is listed as the last step of both creation flows. There is
//     deliberately no "approval before it comments" row - approvals gate
//     whether an agent may run for a member, never what a running agent is
//     about to do, and the terms say so out loud.

const PROMPT = "check our github issues each morning and flag anything that looks like a regression";

// Ordered as a person reads a proposal: what is it called, what does it
// think with, when does it wake, what can it touch, and where it shows up.
const ROWS: [string, string][] = [
  ["name", "issue_triage"],
  ["model", "your key · anthropic"],
  ["wakes", "every day · 09:00"],
  ["tools", "github · your mcp server"],
  ["listed", "engineering · public directory"],
];

type Stage = "typing" | "thinking" | "config" | "create" | "live";

const TYPE_MS = 22;

function BuilderDemo() {
  const [ref, inView] = useReveal<HTMLDivElement>();
  const reducedMotion = useReducedMotion();
  const still = Boolean(reducedMotion);

  // The finished state is the resting state. Anything that stops the loop -
  // reduced motion, an IntersectionObserver that never fires, JS that never
  // hydrates - leaves the whole proposal on screen rather than an empty card.
  const [typed, setTyped] = useState(PROMPT);
  const [shown, setShown] = useState(ROWS.length);
  const [stage, setStage] = useState<Stage>("live");

  useEffect(() => {
    if (!inView || still) return;

    let alive = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        timers.push(setTimeout(resolve, ms));
      });

    (async () => {
      while (alive) {
        setStage("typing");
        setTyped("");
        setShown(0);
        await wait(400);

        for (let i = 1; i <= PROMPT.length; i++) {
          if (!alive) return;
          setTyped(PROMPT.slice(0, i));
          await wait(TYPE_MS);
        }

        await wait(450);
        setStage("thinking");
        await wait(1000);

        setStage("config");
        for (let i = 1; i <= ROWS.length; i++) {
          if (!alive) return;
          setShown(i);
          await wait(260);
        }

        await wait(500);
        setStage("create");
        await wait(1200);
        setStage("live");
        await wait(3400);
      }
    })();

    return () => {
      alive = false;
      timers.forEach(clearTimeout);
    };
  }, [inView, still]);

  const past = (s: Stage) => {
    const order: Stage[] = ["typing", "thinking", "config", "create", "live"];
    return order.indexOf(stage) >= order.indexOf(s);
  };
  const live = stage === "live";

  return (
    // aria-hidden: this is art, the same as the capability grid's terminal
    // blocks. A screen reader following a caret through a string one
    // character at a time gets noise, and the paragraph beside it already
    // carries the claim in text.
    <div ref={ref} aria-hidden>
      {/* What you type. The band block is the page's own terminal idiom -
          same treatment as ConnectSection's `claude mcp add` line. */}
      <div className="rounded-lg border border-ink/15 bg-band p-4 font-mono text-[11px] leading-relaxed text-band-foreground md:p-5 md:text-xs">
        <p className="text-band-foreground/40">what do you need this agent to do?</p>

        {/* min-h reserves both lines the finished sentence wraps to, so the
            card below does not walk up the page while the caret runs. */}
        <p className="mt-2 min-h-[3.2em] md:min-h-[2.6em]">
          <span className="text-band-foreground/40">&gt; </span>
          {typed}
          {stage === "typing" && (
            <span className="animate-caret ml-[0.15em] inline-block h-[0.95em] w-[0.45em] translate-y-[0.12em] bg-band-foreground align-baseline" />
          )}
        </p>

        <p
          className="mt-3 text-band-foreground/45 transition-opacity duration-300"
          style={{ opacity: past("thinking") ? 1 : 0 }}
        >
          reading your tools · drafting a configuration
        </p>
      </div>

      {/* A hairline stem rather than an arrow glyph: this page draws its
          relationships with rules, not with icons. */}
      <div className="flex justify-center">
        <span className="h-6 w-px bg-ink" />
      </div>

      <div className="overflow-hidden rounded-lg border border-ink/15 bg-paper">
        <div className="flex items-center justify-between gap-3 border-b border-ink/15 px-3 py-2.5 md:px-4">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em]">
            {/* Not the agent name: the NAME row two lines down already
                carries it, and this card is small enough that printing it
                twice reads as a bug. */}
            {live ? "Agent" : "Proposed configuration"}
          </span>
          <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink/45">
            {/* --ok is a status colour and this is a status, which is the
                only thing status colours are ever allowed to mean. It is
                also the whole payoff of the loop, so it is worth the one
                moment of green on an otherwise monochrome page. */}
            <span
              className="h-1.5 w-1.5 rounded-full transition-colors duration-300"
              style={{ background: live ? "var(--ok)" : "color-mix(in oklab, var(--ink) 25%, transparent)" }}
            />
            {live ? "live" : "draft"}
          </span>
        </div>

        {ROWS.map(([key, value], i) => (
          <div
            key={key}
            className="flex items-baseline justify-between gap-3 border-b border-ink/15 px-3 py-2.5 font-mono text-[11px] transition-[opacity,transform] duration-300 ease-out last:border-b-0 md:px-4"
            style={{
              // Never 0: an empty bordered box under a heading that says
              // PROPOSED CONFIGURATION looks like a component that failed
              // to load. A ghost row is a form waiting to be filled in.
              opacity: i < shown ? 1 : 0.13,
              transform: i < shown ? "translateY(0)" : "translateY(0.35rem)",
            }}
          >
            <span className="font-bold uppercase tracking-[0.1em]">{key}</span>
            <span className="text-right text-ink/45">{value}</span>
          </div>
        ))}

        <div className="border-t border-ink/15 p-3 md:p-4">
          {/* Not a <button>: it is a picture of one. Making it focusable
              would put a control in the tab order that does nothing. */}
          <span
            className="block w-full rounded-md border border-ink/25 px-4 py-2.5 text-center font-mono text-[10px] font-bold uppercase tracking-[0.18em] transition-colors duration-300"
            style={
              past("create")
                ? { background: "var(--ink)", color: "var(--paper)" }
                : { background: "transparent", color: "color-mix(in oklab, var(--ink) 35%, transparent)" }
            }
          >
            {live ? "Running · nothing else to set up" : "Create agent"}
          </span>
        </div>
      </div>
    </div>
  );
}

export function BuilderSection() {
  return (
    <section
      id="build"
      className="border-b border-ink/15 bg-[var(--page-bg)] px-4 py-20 text-ink sm:px-6 md:py-28 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-10 md:grid-cols-2 md:items-center md:gap-16">
          <Reveal>
            {/* "There is no form to fill in first" was not true (22 Sep
                2026) - a builder pastes a model key before anything can be
                drafted, and a page that promises no setup and then asks for
                one has spent the credit it was buying. The honest version is
                better anyway: one field, and the agent writes the rest. */}
            <SectionHead
              eyebrow="How you make one"
              headline={
                <>
                  Describe it once.
                  <br />
                  <span className="font-normal italic">It configures itself.</span>
                </>
              }
              lead={
                <>
                  Paste your model key, then tell it what you need in <Mark>plain English</Mark>
                  . It comes back with its own name, schedule and the tools it wants — you read
                  the proposal and <Mark>click Create</Mark>. That is the whole form, and every
                  line of it stays editable afterwards.
                </>
              }
            />
          </Reveal>

          <Reveal delay={150} className="min-w-0">
            <BuilderDemo />
          </Reveal>
        </div>
      </div>
    </section>
  );
}
