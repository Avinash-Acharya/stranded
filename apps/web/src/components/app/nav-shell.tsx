"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { Menu, X, type LucideIcon } from "lucide-react";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { cn } from "@/lib/utils";

// The chrome, extracted (15 Sep 2026) so the product has ONE shell and two
// navigations rather than two shells.
//
// WHY THIS EXISTS. Stranded now has two signed-in surfaces: the builder's app
// (`AppShell`) and the per-customer dashboard (`EndUserShell`) the pivot's
// commercial rails promise. They are the same product and must look like it -
// same sidebar, same inverted active slab, same mobile sheet, same footer -
// but almost nothing *inside* `AppShell` applies to a customer: no team
// switcher, no active-organization redirect, no setup gate to `/onboarding`,
// no username gate, no approvals poll. Copying the markup would mean two
// files drifting apart one small fix at a time; branching inside `AppShell`
// would mean every builder-only gate growing an `if (!isEndUser)`.
//
// So this file owns what the two genuinely share - the frame - and knows
// nothing about teams, sessions, roles or gates. Both callers keep their own.
//
// Deliberately NOT a design-system component: it is one layout used twice, not
// a general-purpose shell. If a third caller ever appears, that is the moment
// to ask whether it is really the same layout, not to add another prop.

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** A count that means "something is waiting on you". Rendered in the
   *  product's only accent, which is what that colour is reserved for. */
  badge?: number | null;
};

export type NavGroup = { label: string | null; items: NavItem[] };

export function NavLinks({
  groups,
  pathname,
  onNavigate,
  after,
}: {
  groups: NavGroup[];
  pathname: string;
  onNavigate?: () => void;
  /** Anything that belongs below the nav but is not a destination in it -
   *  the builder app's cross-host feedback link, for instance. */
  after?: ReactNode;
}) {
  return (
    <>
      {groups.map((group) => (
        <div key={group.label ?? "primary"} className={group.label ? "mt-6" : undefined}>
          {group.label && (
            <p className="mb-1 px-4 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground/60">
              {group.label}
            </p>
          )}
          {group.items.map((item) => {
            // Compared without the query string, or the Chat row - the one
            // nav item whose agent lives in `?agent=`, not the path - could
            // never match the page it was on and so never highlighted.
            const itemPath = item.href.split("?")[0];
            const active = pathname === itemPath || pathname.startsWith(`${itemPath}/`);
            const badge = item.badge && item.badge > 0 ? item.badge : null;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group flex items-center gap-3 border-l-2 px-4 py-2.5",
                  "font-mono text-[11px] uppercase tracking-widest transition-colors",
                  active
                    ? "border-foreground bg-foreground font-bold text-background"
                    : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1 truncate">{item.label}</span>
                {badge !== null && (
                  <span
                    className={cn(
                      "ml-1 flex h-[18px] min-w-[18px] items-center justify-center px-1.5",
                      "font-sans text-[11px] font-bold normal-case tracking-normal",
                      active ? "bg-background text-foreground" : "bg-accent text-white",
                    )}
                    aria-label={`${badge} item${badge === 1 ? "" : "s"} needing attention`}
                  >
                    {badge > 9 ? "9+" : badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
      {after}
    </>
  );
}

export function NavShell({
  groups,
  pathname,
  children,
  /**
   * Sits directly under the logo - the builder app's org and agent pickers.
   *
   * A function of `close` rather than a plain node, because these are
   * CONTROLS, not links, and the mobile sheet has to close when one of them
   * navigates. `NavLinks` already gets `onNavigate` for exactly this; without
   * the same handle here, picking an agent on a phone routed correctly and
   * left the full-screen menu sitting on top of the page it had gone to.
   * Passing it down beats a click handler on the wrapper, which would close
   * the sheet when somebody merely opened a dropdown inside it.
   */
  aside,
  /** Shown above Sign out, so a person can tell which account they are in. */
  email,
  onSignOut,
  /** Where the logo links to. The builder's app points at its settings page;
   *  the customer dashboard points at its own home. */
  homeHref,
  /**
   * What sits in the top-left slot, in place of the Stranded mark.
   *
   * WHOSE NAME IS OVER THE SIDEBAR IS A PRODUCT DECISION, not a styling one
   * (17 Sep 2026). On a builder's own app it is ours, because Stranded is what
   * they signed up for. Inside one agent on the customer side it is the
   * AGENT's, because what that person bought is somebody else's product and we
   * are the substrate it runs on - putting our wordmark over an operator's
   * agent would claim a relationship with their customer that we do not have,
   * and that the Terms explicitly disclaim. We say so once, quietly, at the
   * bottom of the conversation instead.
   */
  brand,
  /** Pinned to the top-right of the content area. Where our own mark goes on
   *  the customer's account-level pages - present, because that surface really
   *  is theirs-and-ours, but demoted out of the slot the agent's name earns
   *  one level down. */
  topRight,
  navAfter,
  /**
   * Rows pinned to the BOTTOM of the navigation, directly above the email
   * address and the sign-out button (18 Sep 2026).
   *
   * Separate from `navAfter`, which follows the last group wherever that
   * happens to fall - with six or seven rows above it, "after the list" is
   * still the top third of a tall sidebar. This is for the one kind of row
   * that belongs with the account furniture rather than with the
   * destinations: the customer dashboard's own "Account", which sits beside
   * the address it is about.
   */
  navFooter,
  /** Drives the dot on the closed mobile menu button, so a badge inside the
   *  sheet is not invisible until it is opened. */
  hasAlert = false,
}: {
  groups: NavGroup[];
  pathname: string;
  children: ReactNode;
  aside?: (close: () => void) => ReactNode;
  email?: string;
  onSignOut: () => void;
  homeHref: string;
  brand?: ReactNode;
  topRight?: ReactNode;
  navAfter?: ReactNode;
  navFooter?: ReactNode;
  hasAlert?: boolean;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const mark = brand ?? (
    <>
      <Image src="/logo.svg" alt="Stranded" width={24} height={24} className="dark:invert" />
      <span className="font-mono text-xs font-bold uppercase tracking-[0.2em]">Stranded</span>
    </>
  );

  return (
    <div className="min-h-screen bg-[var(--page-bg)] text-foreground md:flex">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r-2 border-foreground bg-card md:flex dark:border-r">
        <Link
          href={homeHref}
          className="flex min-w-0 items-center gap-3 border-b border-border px-5 py-5 transition-colors hover:bg-muted"
        >
          {mark}
        </Link>
        {/* Desktop has no sheet to close, so the callback is a no-op. */}
        {aside?.(() => {})}

        <nav className="flex-1 overflow-y-auto py-4">
          <NavLinks groups={groups} pathname={pathname} after={navAfter} />
        </nav>

        {navFooter && <div className="border-t border-border py-2">{navFooter}</div>}

        <div className="border-t border-border p-4">
          {email && (
            <p className="mb-3 truncate px-1 font-mono text-[11px] tracking-wide text-muted-foreground">
              {email}
            </p>
          )}
          <ThemeToggle className="mb-2" />
          <button
            onClick={onSignOut}
            className="w-full rounded-md border-2 border-foreground px-3 py-2 font-mono text-[11px] uppercase tracking-widest transition-colors hover:bg-foreground hover:text-background"
          >
            Sign out
          </button>
        </div>

        <div className="flex items-center justify-center gap-4 border-t border-border px-5 py-3 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
          <Link href="/contact" className="hover:text-foreground">
            Contact
          </Link>
          <Link href="/terms" className="hover:text-foreground">
            Terms
          </Link>
          <Link href="/privacy" className="hover:text-foreground">
            Privacy
          </Link>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-30 flex items-center justify-between border-b-2 border-foreground bg-card px-4 py-3 md:hidden dark:border-b">
        <Link href={homeHref} className="flex min-w-0 items-center gap-2">
          {mark}
        </Link>
        <div className="flex items-center gap-2">
          {topRight}
          <button
          onClick={() => setMobileOpen((v) => !v)}
          className="relative flex h-9 w-9 items-center justify-center"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          {!mobileOpen && hasAlert && (
            <span
              className="absolute right-1 top-1 h-2 w-2 rounded-full bg-accent"
              aria-label="Something needs your attention"
            />
          )}
          </button>
        </div>
      </div>
      {mobileOpen && (
        <div className="fixed inset-x-0 top-[49px] z-30 border-b-2 border-foreground bg-card md:hidden dark:border-b">
          {aside?.(() => setMobileOpen(false))}
          <nav className="py-2">
            <NavLinks
              groups={groups}
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
              after={navAfter}
            />
          </nav>
          {navFooter && <div className="border-t border-border py-2">{navFooter}</div>}
          <div className="border-t border-border p-4">
            <ThemeToggle className="mb-2" />
            <button
              onClick={onSignOut}
              className="w-full rounded-md border-2 border-foreground px-3 py-2 font-mono text-[11px] uppercase tracking-widest transition-colors hover:bg-foreground hover:text-background"
            >
              Sign out
            </button>
          </div>
          <div className="flex items-center justify-center gap-4 border-t border-border py-3 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            <Link href="/contact" onClick={() => setMobileOpen(false)} className="hover:text-foreground">
              Contact
            </Link>
            <Link href="/terms" onClick={() => setMobileOpen(false)} className="hover:text-foreground">
              Terms
            </Link>
            <Link href="/privacy" onClick={() => setMobileOpen(false)} className="hover:text-foreground">
              Privacy
            </Link>
          </div>
        </div>
      )}

      <main className="flex-1 px-5 pb-16 pt-20 md:ml-60 md:px-10 md:pb-16 md:pt-10">
        {/* Desktop only: on a phone it already sits in the top bar, and
            repeating it here would put the same mark on screen twice. */}
        {topRight && <div className="mb-6 hidden justify-end md:flex">{topRight}</div>}
        {children}
      </main>
    </div>
  );
}
