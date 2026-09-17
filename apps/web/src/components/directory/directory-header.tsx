"use client";

import Link from "next/link";
import Image from "next/image";
import { authClient } from "@/lib/auth-client";
import { LinkButton } from "@/components/ui/button";
import { ThemeToggleIcon } from "@/components/app/theme-toggle";

// THE DIRECTORY'S OWN HEADER (17 Sep 2026), and the reason it exists rather
// than reusing the landing page's `Navbar`.
//
// That navbar is `position: fixed` over the whole viewport with
// `mix-blend-difference`, which is a deliberate and good effect on the
// landing page: it floats over a dark hero and a field of geometry, and the
// blend makes it legible against both without a background. It was on the
// directory too, which was harmless for exactly as long as the directory had
// nothing in it.
//
// With agents in it the page scrolls, and a fixed nav with no background has
// a grid of white cards passing behind it. Rendered against five seeded
// agents, the first row of cards ran under "FEATURES BUILD TRIGGERS" and the
// search box sat behind the Sign up button, with the difference blend making
// both halves hard to read. A header that becomes illegible as soon as the
// page has content is a header for an empty page.
//
// So this one is in the document flow, sticky, opaque, and holds its content
// to the same left edge and width as every band below it.
//
// WHY NOT THE LISTING PAGE'S HEADER, which is already a solid bar of exactly
// this shape: that one carries a logo and a theme toggle and deliberately
// nothing else, because it sits on top of somebody else's product and our
// job there is to say who is holding the coats. This page is ours. Offering
// a way to sign up on it is not an intrusion, it is the point.

export function DirectoryHeader() {
  // Same reasoning as the landing navbar's: showing "Log in / Sign up" to
  // somebody who is already signed in is indistinguishable from having been
  // signed out. While the session resolves, neither is drawn - and the space
  // is held so nothing shifts when it lands.
  const { data: session, isPending } = authClient.useSession();

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-3 md:px-12">
        <Link href="/" className="flex items-center gap-2.5">
          <Image src="/logo.svg" alt="" width={20} height={20} className="dark:invert" />
          <span className="font-mono text-sm font-bold uppercase tracking-[0.2em] text-foreground">
            Stranded
          </span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-4">
          <ThemeToggleIcon />
          <div className={isPending ? "invisible" : undefined}>
            {session ? (
              <LinkButton href="/overview" size="sm">
                Open your app
              </LinkButton>
            ) : (
              <div className="flex items-center gap-2 sm:gap-4">
                <Link
                  href="/login"
                  className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground transition-colors hover:text-foreground"
                >
                  Log in
                </Link>
                <LinkButton href="/signup" size="sm">
                  Sign up
                </LinkButton>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
