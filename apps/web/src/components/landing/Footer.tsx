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

        <div className="flex flex-col gap-4 font-mono text-xs uppercase tracking-widest text-gray-600">
          <span className="mb-2 font-bold text-black">Product</span>
          <Link href="/#memory" className="transition-colors duration-200 hover:text-black">
            Memory
          </Link>
          <Link href="/#runs" className="transition-colors duration-200 hover:text-black">
            Runs
          </Link>
          <Link href="/#pricing" className="transition-colors duration-200 hover:text-black">
            Pricing
          </Link>
          <Link href="/contact" className="transition-colors duration-200 hover:text-black">
            Contact
          </Link>
        </div>

        <div className="flex flex-col gap-4 font-mono text-xs uppercase tracking-widest text-gray-600 md:text-right">
          <span className="mb-2 font-bold text-black">Account</span>
          <Link href="/login" className="transition-colors duration-200 hover:text-black">
            Log in
          </Link>
          <Link href="/signup" className="transition-colors duration-200 hover:text-black">
            Sign up
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-black/10 pt-6 font-mono text-[11px] uppercase tracking-widest text-gray-500 md:flex-row md:items-center md:justify-between">
        <span>&copy; {new Date().getFullYear()} Stranded. All rights reserved.</span>
        <div className="flex gap-6">
          <Link href="/privacy" className="transition-colors duration-200 hover:text-black">
            Privacy Policy
          </Link>
          <Link href="/terms" className="transition-colors duration-200 hover:text-black">
            Terms of Service
          </Link>
        </div>
      </div>
    </footer>
  );
}
