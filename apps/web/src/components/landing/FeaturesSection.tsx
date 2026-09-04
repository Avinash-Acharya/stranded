"use client";

import { type ReactNode, useRef } from "react";
import { ArrowRight, Circle, Square, Triangle } from "lucide-react";
import { motion, type MotionValue, useScroll, useTransform } from "motion/react";

const ACCENT = "var(--accent)";

/* ------------------------------------------------------------------ visuals */

function ModelShelf() {
  // Providers, never model names: a card claiming a specific model id goes
  // stale the week after it ships, and the point of the card is that the list
  // is not ours to keep.
  const rows: [string, string][] = [
    ["Anthropic", "your key"],
    ["OpenAI", "your key"],
    ["OpenRouter", "your key"],
    ["Anything OpenAI-compatible", "your endpoint"],
  ];

  return (
    <div className="w-full">
      <div className="border border-ink bg-paper">
        {rows.map(([provider, how]) => (
          <div
            key={provider}
            className="flex items-baseline justify-between gap-4 border-b border-ink px-4 py-3.5 font-mono text-[11px] last:border-b-0 md:px-5"
          >
            <span className="font-bold uppercase tracking-[0.12em]">{provider}</span>
            <span className="text-right text-ink/45">{how}</span>
          </div>
        ))}
      </div>

      <p
        className="mt-3 font-mono text-[10px] uppercase tracking-[0.12em] md:text-[11px]"
        style={{ color: ACCENT }}
      >
        + no markup on inference · no model held behind a tier
      </p>
    </div>
  );
}

function ServerRack() {
  const rows: [string, string][] = [
    ["acme-internal", "6 tools"],
    ["github", "14 tools"],
    ["linear", "9 tools"],
    ["+ add server", "any MCP endpoint"],
  ];

  return (
    <div className="w-full">
      <div className="border border-ink bg-paper">
        <div className="border-b border-ink px-4 py-3 font-mono text-[10px] uppercase tracking-[0.2em] text-ink/50 md:px-5">
          Connected · available to every agent
        </div>

        {rows.map(([server, count], i) => (
          <div
            key={server}
            className="flex items-baseline justify-between gap-4 border-b border-ink px-4 py-3.5 font-mono text-[11px] last:border-b-0 md:px-5"
          >
            <span
              className={
                i === rows.length - 1
                  ? "uppercase tracking-[0.12em] text-ink/40"
                  : "font-bold tracking-[0.05em]"
              }
            >
              {server}
            </span>
            <span className="text-right text-ink/45">{count}</span>
          </div>
        ))}
      </div>

      <p
        className="mt-3 font-mono text-[10px] uppercase tracking-[0.12em] md:text-[11px]"
        style={{ color: ACCENT }}
      >
        + open server, your own token, or OAuth
      </p>
    </div>
  );
}

function MeterOff() {
  const rows: [string, string][] = [
    ["Runs", "not counted"],
    ["Successful executions", "not counted"],
    ["Steps", "not counted"],
    ["Teammates", "not counted"],
    ["Agents", "not counted"],
    ["Credits", "none to expire"],
  ];

  return (
    <div className="w-full">
      <div className="border border-ink bg-paper">
        {rows.map(([what, how]) => (
          <div
            key={what}
            className="flex items-baseline justify-between gap-4 border-b border-ink px-4 py-3 font-mono text-[11px] last:border-b-0 md:px-5 md:py-3.5"
          >
            <span className="font-bold uppercase tracking-[0.12em] text-ink/60">{what}</span>
            <span className="text-right text-ink/40">{how}</span>
          </div>
        ))}
      </div>

      <div
        className="mt-3 inline-flex items-center gap-2 border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] md:text-[11px]"
        style={{ borderColor: ACCENT, color: ACCENT }}
      >
        <span className="h-[6px] w-[6px]" style={{ backgroundColor: ACCENT }} />
        One price · per team · it does not move
      </div>
    </div>
  );
}

function MemoryRules() {
  const rules: [string, string][] = [
    ["Extract only durable facts", "will this still be true next week?"],
    ["Dedupe before writing", "a near match updates, it doesn't add"],
    ["Supersede, don't append", "the old fact goes stale, not missing"],
    ["Decay by use, not by age", "evict what nobody has needed"],
  ];

  return (
    <div className="w-full">
      <div className="border border-ink bg-paper">
        {rules.map(([rule, note], i) => (
          <div
            key={rule}
            className="flex gap-4 border-b border-ink px-4 py-3 last:border-b-0 md:px-5 md:py-4"
          >
            <span className="shrink-0 font-mono text-[11px] leading-5 text-ink/35">
              0{i + 1}
            </span>
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-bold uppercase leading-5 tracking-[0.12em]">
                {rule}
              </p>
              <p className="mt-0.5 text-sm font-light leading-snug text-ink/50">{note}</p>
            </div>
          </div>
        ))}
      </div>

      <p
        className="mt-3 font-mono text-[10px] uppercase tracking-[0.12em] md:text-[11px]"
        style={{ color: ACCENT }}
      >
        + every fact carries who · when · which agent · which run
      </p>
    </div>
  );
}

function DurationLadder() {
  const rungs: [string, string][] = [
    ["Seconds", "answers inside the request"],
    ["Minutes", "holds the line open"],
    ["Hours", "hands the job off, hibernates"],
    ["Days", "sleeps. wakes when the job reports back."],
  ];

  return (
    <div className="w-full">
      <div className="border border-ink bg-paper">
        {rungs.map(([unit, what], i) => (
          <div
            key={unit}
            className="flex items-center gap-4 border-b border-ink px-4 py-3.5 last:border-b-0 md:px-5 md:py-4"
          >
            <span className="w-16 shrink-0 font-mono text-[11px] font-bold uppercase tracking-[0.12em] md:w-20">
              {unit}
            </span>
            <span
              aria-hidden
              className="h-px shrink-0 bg-ink/25"
              style={{ width: `${12 + i * 10}px` }}
            />
            <span className="min-w-0 text-sm font-light leading-snug text-ink/60 md:text-base">
              {what}
            </span>
          </div>
        ))}
      </div>

      <div
        className="mt-3 inline-flex items-center gap-2 border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] md:text-[11px]"
        style={{ borderColor: ACCENT, color: ACCENT }}
      >
        <span className="h-[6px] w-[6px]" style={{ backgroundColor: ACCENT }} />
        Asleep · $0.00
      </div>
    </div>
  );
}

function Handoff() {
  const lines: { from: string; to?: string; text: string; dim?: boolean }[] = [
    { from: "you", to: "claude code", text: "port the billing module off the old schema" },
    { from: "claude code", to: "stranded", text: "run the 40-minute migration dry-run" },
    { from: "stranded", text: "queued · agent “migrations” · close the terminal", dim: true },
    { from: "stranded", to: "claude code", text: "dry-run clean. 2 warnings attached." },
  ];

  return (
    <div className="w-full">
      <div className="border border-ink bg-band p-4 font-mono text-[11px] leading-relaxed text-band-foreground md:p-5 md:text-xs">
        {lines.map((line) => (
          <p key={line.text} className="mb-2 last:mb-0">
            <span className="text-band-foreground/40">
              {line.from}
              {line.to ? ` › ${line.to}` : ""}:{" "}
            </span>
            <span className={line.dim ? "text-band-foreground/55" : ""}>{line.text}</span>
          </p>
        ))}
      </div>

      <p
        className="mt-3 font-mono text-[10px] uppercase tracking-[0.12em] md:text-[11px]"
        style={{ color: ACCENT }}
      >
        + one MCP url · works on day one · no agent to build first
      </p>
    </div>
  );
}

/* ----------------------------------------------------------------- the deck */

interface Feature {
  glyph: ReactNode;
  eyebrow: string;
  title: string;
  blurb: string;
  visual: ReactNode;
}

const features: Feature[] = [
  {
    glyph: <Triangle strokeWidth={1.5} className="h-10 w-10 md:h-14 md:w-14" />,
    eyebrow: "Any model, your key",
    title: "Your Key. Your Ceiling.",
    blurb:
      "Anthropic, OpenAI, OpenRouter, anything OpenAI-compatible. Run the expensive model on the hard job and a cheap one on the daily digest. We never mark up inference and we hold no model back — what you can reach is your provider's business, not ours.",
    visual: <ModelShelf />,
  },
  {
    glyph: <Square strokeWidth={1.5} className="h-10 w-10 md:h-14 md:w-14" />,
    eyebrow: "Any MCP server",
    title: "Plug In Anything",
    blurb:
      "Not the integrations we picked — the ones you actually use, including the internal tool you built last quarter that will never appear on anyone's app directory. If it speaks MCP, every agent on your team can use it today.",
    visual: <ServerRack />,
  },
  {
    glyph: <Circle strokeWidth={1.5} className="h-10 w-10 md:h-14 md:w-14" />,
    eyebrow: "Flat price",
    title: "No Meter Anywhere",
    blurb:
      "Not runs. Not successful executions. Not steps. Not teammates. Not agents. Not credits that expire at the end of the month. One price for the whole team, and it does not move when you use the product more.",
    visual: <MeterOff />,
  },
  {
    glyph: (
      <div className="flex items-center gap-2">
        <Triangle strokeWidth={1.5} className="h-8 w-8 md:h-11 md:w-11" />
        <Square strokeWidth={1.5} className="h-8 w-8 md:h-11 md:w-11" />
      </div>
    ),
    eyebrow: "Workflows, upgraded",
    title: "Runs For Days",
    blurb:
      "Keep the trigger you already have. Underneath it: durable retries, steps that never re-run once they are done, and a job that can park for a week waiting on a person without burning anything.",
    visual: <DurationLadder />,
  },
  {
    glyph: (
      <div className="flex items-center gap-2">
        <Square strokeWidth={1.5} className="h-8 w-8 md:h-11 md:w-11" />
        <Circle strokeWidth={1.5} className="h-8 w-8 md:h-11 md:w-11" />
      </div>
    ),
    eyebrow: "Claude Code, Cursor, Codex",
    title: "Hands That Keep Working",
    blurb:
      "Connect Stranded as an MCP server and your coding agent gets somewhere to put the long job. It runs on our infrastructure, keeps going after you close the terminal, and reports back into the session.",
    visual: <Handoff />,
  },
  {
    glyph: (
      <div className="flex items-center gap-2">
        <Triangle strokeWidth={1.5} className="h-7 w-7 md:h-9 md:w-9" />
        <Square strokeWidth={1.5} className="h-7 w-7 md:h-9 md:w-9" />
        <Circle strokeWidth={1.5} className="h-7 w-7 md:h-9 md:w-9" />
      </div>
    ),
    eyebrow: "Shared memory",
    title: "Memory With A Name On It",
    blurb:
      "Every agent your team runs reads and writes one memory. Facts, not transcripts — and each one carries who decided it, when, and on which run.",
    visual: <MemoryRules />,
  },
];

function FeatureCard({
  feature,
  index,
  total,
  progress,
}: {
  feature: Feature;
  index: number;
  total: number;
  progress: MotionValue<number>;
}) {
  const offset = useTransform(progress, (p) => p * total - index);

  const y = useTransform(offset, (o) => (o < 0 ? `${Math.abs(o) * 100}%` : "0%"));

  const scale = useTransform(offset, (o) => {
    if (o < 0) return 1 - Math.abs(o) * 0.05;
    if (o <= 1) return 1 - o * 0.1;
    return 0.9;
  });

  const opacity = useTransform(offset, (o) => (o > 1 ? 0 : 1));

  const filter = useTransform(offset, (o) => {
    if (o >= 0.3 && o <= 1) {
      const adjusted = (o - 0.3) / 0.7;
      return `brightness(${1 - adjusted * 0.5}) blur(${adjusted * 10}px)`;
    }
    return "none";
  });

  const zIndex = useTransform(offset, (o) => (o < 0 ? 10 + index : 10));

  return (
    <motion.div
      className="absolute inset-0 flex items-center justify-center p-4 will-change-transform sm:p-8"
      style={{ y, scale, opacity, filter, zIndex }}
    >
      {/* text-ink explicitly: the page root carries `text-foreground`, which
          resolves to the dark-mode token (pale grey) on this light-only page. */}
      <div className="relative flex max-h-full min-h-[60vh] w-full max-w-6xl flex-col overflow-y-auto border border-ink bg-paper text-ink md:min-h-[620px] md:overflow-visible">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage:
              "linear-gradient(var(--ink) 1px, transparent 1px), linear-gradient(90deg, var(--ink) 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />

        <div className="pointer-events-none absolute -right-6 -top-12 z-0 select-none text-[10rem] font-black leading-none text-ink/5 md:-right-12 md:-top-24 md:text-[20rem]">
          {index + 1}
        </div>

        <div className="relative z-10 flex items-center justify-between p-4 text-ink md:p-8 md:pb-4">
          {feature.glyph}
        </div>

        <div className="relative z-10 grid flex-1 items-center gap-8 px-4 pb-4 md:grid-cols-2 md:gap-14 md:px-10 md:pb-8">
          <div>
            <div className="mb-5 flex items-center gap-3">
              <span className="h-1 w-1 bg-ink" />
              <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink/60">
                {feature.eyebrow}
              </span>
            </div>

            <h3 className="mb-5 text-3xl font-black uppercase leading-[0.9] tracking-tighter text-ink md:mb-7 md:text-6xl">
              {feature.title}
            </h3>

            <p className="max-w-md text-base font-light leading-relaxed text-ink/70 md:text-lg">
              {feature.blurb}
            </p>
          </div>

          <div className="flex justify-start md:justify-end">{feature.visual}</div>
        </div>

        <div className="relative z-10 flex items-end justify-between p-4 md:p-8 md:pt-4">
          <div className="flex gap-1">
            {features.map((f, i) => (
              <div
                key={f.title}
                className={`h-1 w-1 ${i === index ? "bg-ink" : "bg-ink/15"}`}
              />
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export function FeaturesSection() {
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"],
  });

  const hintOpacity = useTransform(scrollYProgress, [0, 0.1], [1, 0]);

  return (
    <section
      id="features"
      ref={containerRef}
      className="relative border-b border-ink bg-[var(--page-bg)]"
      style={{ height: `${features.length * 60}vh` }}
    >
      <div className="sticky top-0 flex h-screen flex-col overflow-hidden">
        <div className="relative h-full w-full">
          {features.map((feature, index) => (
            <FeatureCard
              key={feature.title}
              feature={feature}
              index={index}
              total={features.length - 1}
              progress={scrollYProgress}
            />
          ))}
        </div>

        <motion.div
          style={{ opacity: hintOpacity }}
          className="pointer-events-none absolute bottom-8 left-1/2 flex -translate-x-1/2 animate-bounce flex-col items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-ink opacity-40"
        >
          <span>Scroll to navigate</span>
          <ArrowRight className="h-4 w-4 rotate-90" strokeWidth={1} />
        </motion.div>
      </div>
    </section>
  );
}
