"use client";

import { useRef } from "react";
import { ArrowRight, Circle, type LucideIcon, Square, Triangle } from "lucide-react";
import { motion, type MotionValue, useScroll, useTransform } from "motion/react";

interface Feature {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  points: string[];
}

const features: Feature[] = [
  {
    title: "Give Them A Memory",
    subtitle: "Shared context",
    icon: Triangle,
    points: [
      "Every agent on your team reads and writes to the same team memory — no more re-explaining context every session.",
      "Writes go through four fixed rules, not a free-form knowledge graph. The model never scribbles into memory unsupervised.",
      "Close the laptop, open it three days later — the memory is still there, and so is the agent's understanding of where it left off.",
    ],
  },
  {
    title: "Let Them Work While You're Gone",
    subtitle: "Background execution",
    icon: Square,
    points: [
      "Kick off a task from Claude Code or Cursor, close the tab, and the work keeps running on Stranded's side.",
      "Long jobs don't hold a session open waiting — they run on their own schedule and report back when done.",
      "Come back to a finished task, not a dead terminal and a half-written diff.",
    ],
  },
  {
    title: "Stay In The Loop",
    subtitle: "Approvals & permissions",
    icon: Circle,
    points: [
      "Agents ask before anything risky — posting, spending, or touching production gets a real approval gate.",
      "Every tool, key, and credential is scoped per team, never hard-coded into an agent's own memory.",
      "Full activity history — who ran what, what got approved, and what got denied.",
    ],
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
      <div className="relative flex min-h-[60vh] w-full max-w-5xl flex-col border border-black bg-white md:min-h-[600px]">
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

        <div className="relative z-10 flex items-center justify-between p-4 md:p-8">
          <feature.icon strokeWidth={1.5} className="h-12 w-12 text-black md:h-16 md:w-16" />
        </div>

        <div className="relative z-10 flex flex-1 flex-col justify-center px-4 pb-4 md:px-16 md:pb-8">
          <div className="max-w-3xl">
            <div className="mb-6 flex items-center gap-3">
              <span className="h-1 w-1 rounded-full bg-black" />
              <span className="font-mono text-xs font-bold uppercase tracking-widest text-black/60">
                {feature.subtitle}
              </span>
            </div>

            <h3 className="mb-6 text-3xl font-black uppercase leading-[0.9] tracking-tighter text-black md:mb-12 md:text-8xl">
              {feature.title}
            </h3>

            <div className="grid gap-x-12 gap-y-4 md:grid-cols-2 md:gap-y-8">
              {feature.points.map((point) => (
                <div key={point} className="group flex items-start gap-4">
                  <ArrowRight className="mt-1 h-5 w-5 -rotate-45 text-black/40 transition-transform duration-300 group-hover:rotate-0 group-hover:text-black" />
                  <p className="text-lg font-light leading-tight text-black/80 md:text-xl">
                    {point}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-end justify-between p-4 md:p-8">
          <div className="flex gap-1">
            {features.map((f, i) => (
              <div
                key={f.title}
                className={`h-1 w-1 rounded-full ${i === index ? "bg-black" : "bg-black/10"}`}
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

  return (
    <section
      ref={containerRef}
      className="relative border-b border-black bg-[#f4f4f4]"
      style={{ height: `${features.length * 70}vh` }}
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
          style={{ opacity: useTransform(scrollYProgress, [0, 0.1], [1, 0]) }}
          className="pointer-events-none absolute bottom-8 left-1/2 flex -translate-x-1/2 animate-bounce flex-col items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-black opacity-40"
        >
          <span>Scroll to navigate</span>
          <ArrowRight className="h-4 w-4 rotate-90" strokeWidth={1} />
        </motion.div>
      </div>
    </section>
  );
}
