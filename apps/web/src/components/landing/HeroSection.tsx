"use client";

import Link from "next/link";
import { Circle, Square, Triangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GeometricBg, Reveal } from "./HarmonyComponents";

export function HeroSection() {
  return (
    <section className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden border-[12px] border-[#f4f4f4] bg-[#f4f4f4] text-black">
      <div className="pointer-events-none fixed inset-0 z-30 m-3 border border-black" />

      <GeometricBg />

      <div className="z-10 space-y-8 text-center">
        <Reveal delay={200}>
          <div className="mb-8 flex justify-center gap-4">
            <Triangle className="h-4 w-4 stroke-black" strokeWidth={2} />
            <Square className="h-4 w-4 stroke-black" strokeWidth={2} />
            <Circle className="h-4 w-4 stroke-black" strokeWidth={2} />
          </div>
        </Reveal>

        <Reveal delay={400}>
          <h1 className="flex flex-col items-center px-4 text-[13vw] font-thin uppercase leading-[0.9] tracking-tight sm:text-[10vw] md:px-0 md:text-[8vw]">
            <span className="block">Your</span>
            <span className="block font-normal italic">Agents</span>
            <span className="block">Never</span>
            <span className="block font-normal italic">Sleep</span>
          </h1>
        </Reveal>

        <Reveal delay={600}>
          <div className="pointer-events-auto mx-auto mt-10 flex w-full max-w-sm flex-col items-center justify-center gap-3 px-6 sm:gap-4 md:mt-12 md:max-w-none md:flex-row md:gap-8">
            <Link href="/login" className="w-full md:w-auto">
              <Button variant="outline" size="default" className="w-full text-xs md:w-auto md:text-sm">
                Log in
              </Button>
            </Link>

            <div className="hidden h-24 w-px bg-black md:block" />

            <Link href="/signup" className="mt-2 w-full md:mt-0 md:w-auto">
              <Button size="default" className="w-full text-xs md:w-auto md:text-sm">
                Sign up
              </Button>
            </Link>
          </div>

          <p className="mx-auto mt-8 max-w-md px-4 font-mono text-[10px] uppercase tracking-[0.2em] text-gray-500 md:mt-6 md:text-xs md:tracking-[0.4em]">
            A shared memory. <br className="md:hidden" />
            <span className="hidden md:inline"> </span>
            A reason to keep going.
          </p>
        </Reveal>
      </div>

      <div className="pb-safe absolute bottom-6 z-20 flex w-full flex-col items-center px-6 text-center md:bottom-10 md:right-8 md:w-auto md:items-end md:text-right">
        <p className="mb-1 font-mono text-[9px] uppercase tracking-[0.2em] text-gray-500 md:text-[15px] md:tracking-widest">
          TL;DR
        </p>
        <p className="font-mono text-[10px] uppercase tracking-wider text-black md:text-base">
          Persistent memory <span className="md:hidden">for your agents</span>
          <br className="hidden md:inline" />
          <span className="hidden md:inline">for your whole agent fleet</span>
        </p>
      </div>
    </section>
  );
}
