"use client";

import Link from "next/link";
import { Reveal } from "./HarmonyComponents";
import { DIRECTORY_LINKED } from "@/lib/features";

export function Footer() {
  return (
    <footer className="bg-[var(--page-bg)] px-8 pb-12 pt-12 text-ink md:px-12 md:pt-24">
      <div className="mb-12 grid grid-cols-1 gap-12 md:mb-24 md:grid-cols-5 md:gap-4">
        <div className="col-span-1 md:col-span-2">
          <Reveal>
            {/* "Persistent by design" was the memory product's line and
                outlived it by two weeks. The footer now signs off with the
                hero's claim, in the landing page's type (26 Sep 2026; Gumroad since
                29 Sep, in words - the wordmark is the hero's alone). */}
            <h2 className="mb-8 text-4xl font-light leading-[1.02] tracking-[-0.03em] md:text-5xl">
              Gumroad
              <br />
              <em className="font-semibold">for AI agents.</em>
            </h2>
          </Reveal>
        </div>

        <div className="flex flex-col gap-4 font-mono text-xs uppercase tracking-widest text-muted-foreground">
          <span className="mb-2 font-bold text-ink">Product</span>
          <Link href="/#how" className="transition-colors duration-200 hover:text-ink">
            How it works
          </Link>
          <Link href="/#build" className="transition-colors duration-200 hover:text-ink">
            Build
          </Link>
          <Link href="/#byo" className="transition-colors duration-200 hover:text-ink">
            Bring your own
          </Link>
          {DIRECTORY_LINKED && (
            <Link href="/directory" className="transition-colors duration-200 hover:text-ink">
              Directory
            </Link>
          )}
          <Link href="/#pricing" className="transition-colors duration-200 hover:text-ink">
            Pricing
          </Link>
          <Link href="/contact" className="transition-colors duration-200 hover:text-ink">
            Contact
          </Link>
        </div>

        {/* Reading, as opposed to product surfaces. Kept as its own column
            because somebody looking for the docs is not browsing features -
            they have already decided and want the instructions. */}
        <div className="flex flex-col gap-4 font-mono text-xs uppercase tracking-widest text-muted-foreground">
          <span className="mb-2 font-bold text-ink">Learn</span>
          <Link href="/docs" className="transition-colors duration-200 hover:text-ink">
            Docs
          </Link>
          <Link href="/faq" className="transition-colors duration-200 hover:text-ink">
            FAQ
          </Link>
          <Link href="/blog" className="transition-colors duration-200 hover:text-ink">
            Blog
          </Link>
        </div>

        <div className="flex flex-col gap-4 font-mono text-xs uppercase tracking-widest text-muted-foreground md:text-right">
          <span className="mb-2 font-bold text-ink">Account</span>
          <Link href="/login" className="transition-colors duration-200 hover:text-ink">
            Log in
          </Link>
          <Link href="/signup" className="transition-colors duration-200 hover:text-ink">
            Sign up
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-ink/10 pt-6 font-mono text-[11px] uppercase tracking-widest text-muted-foreground md:flex-row md:items-center md:justify-between">
        <span>
          &copy; {new Date().getFullYear()} Stranded. All rights reserved. Gumroad is a trademark of
          Gumroad, Inc. Stranded is not affiliated with or endorsed by Gumroad.
        </span>
        <div className="flex gap-6">
          <Link href="/privacy" className="transition-colors duration-200 hover:text-ink">
            Privacy Policy
          </Link>
          <Link href="/terms" className="transition-colors duration-200 hover:text-ink">
            Terms of Service
          </Link>
        </div>
      </div>
    </footer>
  );
}
