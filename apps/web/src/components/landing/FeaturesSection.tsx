"use client";

import { type ReactNode, useRef } from "react";
import { ArrowRight, Circle, Square, Triangle } from "lucide-react";
import { motion, type MotionValue, useScroll, useTransform } from "motion/react";

const ACCENT = "#e11d48";

/* ------------------------------------------------------------------ visuals */

function MemoryRules() {
  const rules: [string, string][] = [
    ["Extract only durable facts", "will this still be true next week?"],
    ["Dedupe before writing", "a near match updates, it doesn't add"],
    ["Supersede, don't append", "the old fact goes stale, not missing"],
    ["Decay by use, not by age", "evict what nobody has needed"],
  ];

  return (
    <div className="w-full">
      <div className="border border-black bg-white">
        {rules.map(([rule, note], i) => (
          <div
            key={rule}
            className="flex gap-4 border-b border-black px-4 py-3 last:border-b-0 md:px-5 md:py-4"
          >
            <span className="shrink-0 font-mono text-[11px] leading-5 text-black/35">
              0{i + 1}
            </span>
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-bold uppercase leading-5 tracking-[0.12em]">
                {rule}
              </p>
              <p className="mt-0.5 text-sm font-light leading-snug text-black/50">{note}</p>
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
      <div className="border border-black bg-white">
        {rungs.map(([unit, what], i) => (
          <div
            key={unit}
            className="flex items-center gap-4 border-b border-black px-4 py-3.5 last:border-b-0 md:px-5 md:py-4"
          >
            <span className="w-16 shrink-0 font-mono text-[11px] font-bold uppercase tracking-[0.12em] md:w-20">
              {unit}
            </span>
            <span
              aria-hidden
              className="h-px shrink-0 bg-black/25"
              style={{ width: `${12 + i * 10}px` }}
            />
            <span className="min-w-0 text-sm font-light leading-snug text-black/60 md:text-base">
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

function ActivityLog() {
  const rows: { kind: string; actor: string; detail: string; when: string }[] = [
    { kind: "chat", actor: "avinash", detail: "billing-bot", when: "09:14" },
    { kind: "task", actor: "scheduler", detail: "triage-bot · digest", when: "03:00" },
    { kind: "config", actor: "maya", detail: "triage-bot · tools changed", when: "yesterday" },
    {
      kind: "memory",
      actor: "system",
      detail: "evicted “use the staging url” · unused 41d",
      when: "2d",
    },
  ];

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap gap-2">
        {["all", "chat", "task", "config"].map((chip, i) => (
          <span
            key={chip}
            className={`border px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] ${
              i === 0 ? "border-black bg-black text-white" : "border-black/25 text-black/45"
            }`}
          >
            {chip}
          </span>
        ))}
      </div>

      <div className="border border-black bg-white">
        {rows.map((row) => (
          <div
            key={row.detail}
            className="flex items-baseline gap-3 border-b border-black px-4 py-3 font-mono text-[11px] last:border-b-0 md:px-5"
          >
            <span className="w-14 shrink-0 uppercase tracking-[0.12em] text-black/35">
              {row.kind}
            </span>
            <span
              className="w-20 shrink-0 truncate"
              style={{ color: row.actor === "system" ? undefined : ACCENT }}
            >
              {row.actor}
            </span>
            <span className="min-w-0 flex-1 truncate text-black/60">{row.detail}</span>
            <span className="shrink-0 text-black/30">{row.when}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ApprovalGate() {
  return (
    <div className="w-full">
      <div className="border border-black bg-white md:shadow-[8px_8px_0_0_#000]">
        <div className="border-b border-black px-4 py-3 font-mono text-[10px] uppercase tracking-[0.2em] text-black/50 md:px-5">
          Agent wants to
        </div>

        <div className="px-4 py-6 md:px-5 md:py-8">
          <p className="font-mono text-lg leading-tight md:text-2xl">refund INV-2291</p>
          <p className="mt-1 font-mono text-2xl font-bold md:text-4xl">$5,140.00</p>

          <div className="mt-6 flex gap-3">
            <span className="border border-black bg-black px-5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-white">
              Approve
            </span>
            <span className="border border-black px-5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.15em]">
              Deny
            </span>
          </div>
        </div>

        <div className="border-t border-black px-4 py-3 font-mono text-[10px] uppercase tracking-[0.12em] text-black/40 md:px-5">
          waiting 6d · nothing is running · $0.00
        </div>
      </div>

      <p className="mt-4 text-sm font-light leading-snug text-black/60 md:text-base">
        Anyone can pop a confirm dialog. Knowing whether{" "}
        <span className="italic text-black">this</span> person may approve $5,140 is the part that
        matters.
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
    eyebrow: "Shared memory",
    title: "Memory With A Name On It",
    blurb:
      "Every agent your team runs reads and writes one memory. Facts, not transcripts — and each one knows where it came from.",
    visual: <MemoryRules />,
  },
  {
    glyph: <Square strokeWidth={1.5} className="h-10 w-10 md:h-14 md:w-14" />,
    eyebrow: "Background execution",
    title: "Close The Laptop",
    blurb:
      "Each agent is a durable identity, not a running process. They hibernate when idle and wake on the event — so a job that takes three days costs nothing while it waits.",
    visual: <DurationLadder />,
  },
  {
    glyph: <Circle strokeWidth={1.5} className="h-10 w-10 md:h-14 md:w-14" />,
    eyebrow: "Activity & attribution",
    title: "Ask It What It Did",
    blurb:
      "Every run, every config change, every eviction — logged against a real person, not “the system.” Filter it, search it, page back through it.",
    visual: <ActivityLog />,
  },
  {
    glyph: (
      <div className="flex items-center gap-2">
        <Triangle strokeWidth={1.5} className="h-7 w-7 md:h-9 md:w-9" />
        <Square strokeWidth={1.5} className="h-7 w-7 md:h-9 md:w-9" />
        <Circle strokeWidth={1.5} className="h-7 w-7 md:h-9 md:w-9" />
      </div>
    ),
    eyebrow: "Approvals & permissions",
    title: "It Asks First",
    blurb:
      "The gate waits for a person with the authority to open it — and it can wait for months without anything running.",
    visual: <ApprovalGate />,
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
      {/* text-black explicitly: the page root carries `text-foreground`, which
          resolves to the dark-mode token (pale grey) on this light-only page. */}
      <div className="relative flex max-h-full min-h-[60vh] w-full max-w-6xl flex-col overflow-y-auto border border-black bg-white text-black md:min-h-[620px] md:overflow-visible">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage:
              "linear-gradient(#000 1px, transparent 1px), linear-gradient(90deg, #000 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />

        <div className="pointer-events-none absolute -right-6 -top-12 z-0 select-none text-[10rem] font-black leading-none text-black/5 md:-right-12 md:-top-24 md:text-[20rem]">
          {index + 1}
        </div>

        <div className="relative z-10 flex items-center justify-between p-4 text-black md:p-8 md:pb-4">
          {feature.glyph}
        </div>

        <div className="relative z-10 grid flex-1 items-center gap-8 px-4 pb-4 md:grid-cols-2 md:gap-14 md:px-10 md:pb-8">
          <div>
            <div className="mb-5 flex items-center gap-3">
              <span className="h-1 w-1 bg-black" />
              <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-black/60">
                {feature.eyebrow}
              </span>
            </div>

            <h3 className="mb-5 text-3xl font-black uppercase leading-[0.9] tracking-tighter text-black md:mb-7 md:text-6xl">
              {feature.title}
            </h3>

            <p className="max-w-md text-base font-light leading-relaxed text-black/70 md:text-lg">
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
                className={`h-1 w-1 ${i === index ? "bg-black" : "bg-black/15"}`}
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
      id="runs"
      ref={containerRef}
      className="relative border-b border-black bg-[#f4f4f4]"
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
          className="pointer-events-none absolute bottom-8 left-1/2 flex -translate-x-1/2 animate-bounce flex-col items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-black opacity-40"
        >
          <span>Scroll to navigate</span>
          <ArrowRight className="h-4 w-4 rotate-90" strokeWidth={1} />
        </motion.div>
      </div>
    </section>
  );
}
