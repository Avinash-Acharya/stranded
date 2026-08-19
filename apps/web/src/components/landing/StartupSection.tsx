"use client";

import { Reveal } from "./HarmonyComponents";

export function StartupSection() {
  return (
    <section className="relative flex w-full items-center justify-center overflow-hidden border-b border-black bg-[#f4f4f4] py-32 text-black md:py-48">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage: "radial-gradient(circle at 2px 2px, currentColor 1px, transparent 0)",
          backgroundSize: "32px 32px",
        }}
      />

      <div className="pointer-events-none absolute left-10 top-10 -rotate-12 select-none font-serif text-[10rem] leading-none opacity-5 md:left-20 md:top-20 md:text-[20rem]">
        &ldquo;
      </div>
      <div className="pointer-events-none absolute bottom-10 right-10 rotate-12 select-none font-serif text-[10rem] leading-none opacity-5 md:bottom-20 md:right-20 md:text-[20rem]">
        &rdquo;
      </div>

      <div className="container relative z-10 mx-auto max-w-5xl px-4 text-center">
        <Reveal>
          <div className="flex flex-col items-center">
            <span className="mb-8 h-16 w-px bg-black/20 md:mb-12 md:h-24" />

            <h2 className="mb-12 text-3xl font-light leading-tight tracking-tight md:text-5xl md:leading-[1.1] lg:text-7xl">
              &ldquo;The only thing that matters in the very beginning is building a product that
              some number of people <span className="font-serif italic font-medium">really likes</span>.&rdquo;
            </h2>

            <div className="flex items-center gap-6">
              <span className="hidden h-px w-16 bg-black/30 md:block" />
              <div className="flex flex-col items-center text-center md:items-start md:text-left">
                <p className="font-mono text-sm font-bold uppercase tracking-widest text-black md:text-base">
                  Patrick Collison
                </p>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-widest opacity-60 md:text-xs">
                  Co-founder, Stripe
                </p>
              </div>
              <span className="hidden h-px w-16 bg-black/30 md:block" />
            </div>

            <span className="mt-8 h-16 w-px bg-black/20 md:mt-12 md:h-24" />
          </div>
        </Reveal>
      </div>
    </section>
  );
}
