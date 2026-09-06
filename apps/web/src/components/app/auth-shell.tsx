import type { ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { ThemeToggleIcon } from "@/components/app/theme-toggle";

// The first screen anyone sees. The inset frame stays - it is the landing
// page's own device and this is the page directly after it. What was missing
// is that the form floated loose in the middle of that frame with no surface
// underneath, so there was nothing on screen to act on. It sits on a
// bordered panel with the signature offset shadow now.
// Not every screen in this shell is a *signed-out* screen. /org's "no team
// yet" and /org/new are reached with a perfectly good session, and offering
// them "Log in" in the corner is how this shell came to be mistaken for the
// login page (Sep 2026 - see the comment on /org's no-team screen). Those
// pass `onCrossLinkClick` instead and get a button, because the only useful
// escape when you are already signed in is signing out.
export function AuthShell({
  crossLinkHref,
  crossLinkLabel,
  onCrossLinkClick,
  children,
}: {
  crossLinkHref?: string;
  crossLinkLabel: string;
  onCrossLinkClick?: () => void;
  children: ReactNode;
}) {
  const crossLinkClass =
    "font-mono text-xs uppercase tracking-widest text-foreground transition-opacity hover:opacity-60";
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[var(--page-bg)] px-6 py-16 text-foreground">
      <div aria-hidden className="pointer-events-none fixed inset-0 z-0 m-3 border border-foreground" />

      <div className="fixed left-6 top-6 z-10 flex items-center gap-3 md:left-10 md:top-10">
        <Link href="/" className="flex items-center gap-3">
          <Image src="/logo.svg" alt="Stranded" width={28} height={28} className="dark:invert" />
          <span className="font-mono text-sm font-bold uppercase tracking-[0.2em]">Stranded</span>
        </Link>
      </div>

      <div className="fixed right-6 top-6 z-10 flex items-center gap-4 md:right-10 md:top-10">
        {onCrossLinkClick ? (
          <button type="button" onClick={onCrossLinkClick} className={crossLinkClass}>
            {crossLinkLabel}
          </button>
        ) : (
          <Link href={crossLinkHref ?? "/"} className={crossLinkClass}>
            {crossLinkLabel}
          </Link>
        )}
        {/* These screens are outside AppShell, so its sidebar toggle never
            reaches them - and signing in was the one thing you had to do
            before you could pick a theme. */}
        <ThemeToggleIcon className="text-foreground" />
      </div>

      <div className="relative z-10 w-full max-w-sm rounded-lg border-2 border-foreground bg-card p-8 shadow-hard-lg">
        {children}
      </div>

      <div className="fixed inset-x-0 bottom-6 z-10 flex items-center justify-center gap-6 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
        <Link href="/contact" className="transition-opacity hover:opacity-60">
          Contact
        </Link>
        <Link href="/terms" className="transition-opacity hover:opacity-60">
          Terms
        </Link>
        <Link href="/privacy" className="transition-opacity hover:opacity-60">
          Privacy
        </Link>
      </div>
    </main>
  );
}
