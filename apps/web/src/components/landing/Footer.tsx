"use client";

import Link from "next/link";
import { Reveal } from "./HarmonyComponents";

export function Footer() {
  return (
    <footer className="bg-[#f4f4f4] px-8 pb-12 pt-12 text-black md:px-12 md:pt-24">
      <div className="mb-12 grid grid-cols-1 gap-12 md:mb-24 md:grid-cols-4 md:gap-4">
        <div className="col-span-1 md:col-span-2">
          <Reveal>
            <h2 className="mb-8 text-4xl font-thin uppercase tracking-tight md:text-6xl">
              Persistent
              <br />
              by <span className="italic">design</span>
            </h2>
          </Reveal>
        </div>

        <div className="flex flex-col gap-4 font-mono text-xs uppercase tracking-widest text-gray-600 md:text-right">
          <span className="mb-2 font-bold text-black">Directory</span>
          <Link href="/login" className="transition-colors duration-200 hover:text-black">
            Log in
          </Link>
          <Link href="/signup" className="transition-colors duration-200 hover:text-black">
            Sign up
          </Link>
        </div>
      </div>
    </footer>
  );
}
