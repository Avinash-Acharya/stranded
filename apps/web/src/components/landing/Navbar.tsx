"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Menu, X } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { LinkButton } from "@/components/ui/button";
import { ThemeToggleIcon } from "@/components/app/theme-toggle";
import { cn } from "@/lib/utils";

// Root-relative so they still work from /contact, /privacy and /terms, which
// share this navbar but do not contain these sections.
const SECTION_LINKS = [
  { href: "/#demo", label: "See it" },
  { href: "/#earn", label: "Earn" },
  // "Features" used to sit here and point at `#features`, the capability
  // grid, which came out of the page on 22 Sep 2026 (see app/page.tsx). A
  // link that scrolls nowhere is worse than one destination fewer.
  { href: "/#skip", label: "Why" },
  { href: "/#build", label: "Build" },
  { href: "/#triggers", label: "Triggers" },
  { href: "/#connect", label: "Connect" },
  { href: "/#pricing", label: "Pricing" },
  // A page, not an anchor - the only entry here that is. It stays in the same
  // list because a visitor reads this as one row of destinations and does not
  // care which of them scroll, and because the directory is undiscoverable
  // otherwise: nothing else on the public site links to it.
  { href: "/directory", label: "Directory" },
  { href: "/docs", label: "Docs" },
] as const;

// Where a signed-in visitor goes from here. The same destination login sends
// people to (login-client.tsx's callbackURL), which forwards on to team
// creation by itself when there is no team - so this stays right for someone
// who signed up and never finished.
const APP_HOME = "/overview";

export function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const closeMobileMenu = () => setMobileMenuOpen(false);

  // This navbar is on "/" - which is where the app's logo, the feedback
  // board and every /terms, /privacy and /contact link lead - and it used to
  // offer "Log in / Sign up" unconditionally. To someone who was already
  // signed in that is indistinguishable from having been signed out: the
  // session was fine the whole time, the page just never asked.
  //
  // While the session is still resolving neither answer is shown (`invisible`
  // keeps the space, so nothing shifts when it lands). Rendering the
  // signed-out CTAs during that window would put the wrong state on screen
  // for exactly the person this fixes, which is worse than a beat of empty
  // space for everyone else.
  const { data: session, isPending: sessionPending } = authClient.useSession();

  return (
    <>
      {/* Desktop logo — outside mix-blend-difference so it stays visible */}
      <div className="pointer-events-auto fixed left-6 top-6 z-50 hidden items-center gap-3 lg:left-10 lg:top-10 lg:flex">
        <Link href="/" className="flex cursor-pointer items-center gap-3">
          <div className="relative flex h-8 w-8 items-center justify-center">
            <Image
              src="/logo.svg"
              alt=""
              width={38}
              height={38}
              className="invert dark:invert-0 absolute border-0 outline-none"
              aria-hidden="true"
            />
            <Image
              src="/logo.svg"
              alt="Stranded"
              width={32}
              height={32}
              className="relative z-10 border-0 outline-none dark:invert"
            />
          </div>
          <span className="font-mono text-lg font-bold uppercase tracking-[0.2em] text-ink [text-shadow:-1px_-1px_0_var(--halo),1px_-1px_0_var(--halo),-1px_1px_0_var(--halo),1px_1px_0_var(--halo)]">
            Stranded
          </span>
        </Link>
      </div>

      {/* Desktop nav — fixed corners, difference-blended over the whole page.
          The literal white/black below is not a missed token: mix-blend-difference
          paints the inverse of whatever scrolls behind it, so this layer is
          theme-correct by construction and a token would break it. */}
      <nav className="pointer-events-none fixed inset-0 z-40 hidden flex-col justify-between p-6 mix-blend-difference text-white lg:flex lg:p-10">
        <div className="flex items-start justify-between">
          <div className="invisible flex items-center gap-3" aria-hidden="true">
            <div className="h-8 w-8" />
            <span className="font-mono text-lg font-bold uppercase tracking-[0.2em]">Stranded</span>
          </div>

          {/* gap-5 until there is room for gap-8: this row carries nine
              destinations now (Earn, 25 Sep 2026), and below lg they ran into
              the logo and pushed Sign up off the edge - so under lg the
              hamburger menu takes over. */}
          <div className="pointer-events-auto flex items-center gap-5 xl:gap-8">
            {SECTION_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="whitespace-nowrap font-mono text-xs uppercase tracking-[0.15em] transition-opacity duration-200 hover:opacity-60"
              >
                {link.label}
              </Link>
            ))}
          </div>

          <div className="pointer-events-auto flex items-center gap-6">
            <ThemeToggleIcon />

            <div className={cn("flex items-center gap-6", sessionPending && "invisible")}>
              {session ? (
                <Link href={APP_HOME}>
                  <button className="rounded-md border border-white bg-transparent px-4 py-2 font-mono text-xs font-bold transition-colors hover:bg-white hover:text-black">
                    Open app
                  </button>
                </Link>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="whitespace-nowrap font-mono text-xs uppercase tracking-[0.15em] transition-opacity duration-200 hover:opacity-60"
                  >
                    Log in
                  </Link>
                  <Link href="/signup">
                    <button className="rounded-md border border-white bg-transparent px-4 py-2 font-mono text-xs font-bold transition-colors hover:bg-white hover:text-black">
                      Sign up
                    </button>
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* Mobile nav */}
      <nav
        className={`fixed left-0 right-0 top-0 z-40 transition-colors duration-200 lg:hidden ${
          mobileMenuOpen ? "bg-[var(--page-bg)]" : ""
        }`}
      >
        <div className="flex items-center justify-between p-4">
          <Link href="/" className="flex items-center gap-2">
            <div className="relative flex h-6 w-6 items-center justify-center">
              <Image
                src="/logo.svg"
                alt=""
                width={30}
                height={30}
                className="invert dark:invert-0 absolute border-0 outline-none"
                aria-hidden="true"
              />
              <Image
                src="/logo.svg"
                alt="Stranded"
                width={24}
                height={24}
                className="relative z-10 border-0 outline-none dark:invert"
              />
            </div>
            <span className="font-mono text-sm font-bold uppercase tracking-widest text-ink [text-shadow:-1px_-1px_0_var(--halo),1px_-1px_0_var(--halo),-1px_1px_0_var(--halo),1px_1px_0_var(--halo)]">
              Stranded
            </span>
          </Link>

          <div className="flex items-center gap-1">
            <ThemeToggleIcon className="text-ink" />

            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="flex h-10 w-10 items-center justify-center text-ink"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="absolute left-0 right-0 top-full border-b border-ink/15 bg-[var(--page-bg)]">
            <div className="flex flex-col space-y-6 p-6">
              {SECTION_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={closeMobileMenu}
                  className="font-mono text-sm uppercase tracking-widest text-ink transition-opacity hover:opacity-60"
                >
                  {link.label}
                </Link>
              ))}

              <span aria-hidden className="h-px w-full bg-ink/15" />

              {session ? (
                <LinkButton href={APP_HOME} onClick={closeMobileMenu} className="w-full text-center">
                  Open app
                </LinkButton>
              ) : (
                !sessionPending && (
                  <>
                    <Link
                      href="/login"
                      onClick={closeMobileMenu}
                      className="font-mono text-sm text-ink uppercase tracking-widest transition-opacity hover:opacity-60"
                    >
                      Log in
                    </Link>
                    <LinkButton
                      href="/signup"
                      onClick={closeMobileMenu}
                      className="w-full text-center"
                    >
                      Sign up
                    </LinkButton>
                  </>
                )
              )}
            </div>
          </div>
        )}
      </nav>
    </>
  );
}
