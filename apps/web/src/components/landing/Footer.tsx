"use client";

import Link from "next/link";
import { Reveal } from "./HarmonyComponents";

export function Footer() {
  return (
    <footer className="bg-[var(--page-bg)] px-8 pb-12 pt-12 text-ink md:px-12 md:pt-24">
      <div className="mb-12 grid grid-cols-1 gap-12 md:mb-24 md:grid-cols-5 md:gap-4">
        <div className="col-span-1 md:col-span-2">
          <Reveal>
            <h2 className="mb-8 text-4xl font-thin uppercase tracking-tight md:text-6xl">
              Persistent
              <br />
              by <span className="italic">design</span>
            </h2>
          </Reveal>
        </div>

        <div className="flex flex-col gap-4 font-mono text-xs uppercase tracking-widest text-muted-foreground">
          <span className="mb-2 font-bold text-ink">Product</span>
          <Link href="/#features" className="transition-colors duration-200 hover:text-ink">
            Features
          </Link>
          <Link href="/#triggers" className="transition-colors duration-200 hover:text-ink">
            Triggers
          </Link>
          <Link href="/#connect" className="transition-colors duration-200 hover:text-ink">
            Connect
          </Link>
          <Link href="/directory" className="transition-colors duration-200 hover:text-ink">
            Directory
          </Link>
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
        <span>&copy; {new Date().getFullYear()} Stranded. All rights reserved.</span>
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
