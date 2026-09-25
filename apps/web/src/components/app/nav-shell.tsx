"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { Menu, X, type LucideIcon } from "lucide-react";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { NotificationBell } from "@/components/app/notification-bell";
import { personSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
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
//
// RESTYLED 19 Sep 2026 (globals.css's header note has the full account, and
// the palette did not move). The chrome here was 11px uppercase JetBrains Mono
// on every row, group heading, address line and button, separated by 2px
// --foreground rules - which is the landing page's voice at dashboard density,
// where it reads as a wireframe rather than as a product. What this file draws
// now: sans at 13px in sentence case, a rail one surface below the page
// (--sunken) behind cards that sit on it, hairline separation, and an active
// row that is a raised pill rather than a full-bleed black slab. The slab was
// the loudest thing on screen at all times and it marked the one row you were
// already on.
//
// Mono did not leave the sidebar entirely - it is still what draws the public
// address under the agent name, which is a URL. That is the rule this file was
// breaking: mono is for tokens, ids, codes and numbers, never for sentences,
// and a nav label is a sentence.

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** A count that means "something is waiting on you". Rendered in the
   *  product's only accent, which is what that colour is reserved for. */
  badge?: number | null;
  /** Opens in a new tab - the customer view of the builder's own agent. */
  newTab?: boolean;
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
            <p className="mb-1.5 px-5 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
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
                {...(item.newTab ? { target: "_blank", rel: "noreferrer" } : {})}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group mx-2.5 flex items-center gap-2.5 rounded-sm px-2.5 py-1.5",
                  "text-[13px] font-medium transition-colors",
                  // The active row is the one thing on the rail that is a
                  // CARD - the same surface every other card on the page is
                  // drawn on, lifted a pixel off the rail behind it. A ring
                  // rather than a border so turning it on does not move the
                  // row by 1px.
                  active
                    ? "bg-card text-foreground shadow-raise ring-1 ring-border"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1 truncate">{item.label}</span>
                {badge !== null && (
                  <span
                    // Round, and the accent in both states now: the active
                    // row stopped being a black slab, so a count no longer has
                    // to invert to stay legible on it.
                    className={cn(
                      "ml-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5",
                      "bg-accent text-[11px] font-semibold tabular-nums text-white",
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
  /**
   * The first half of the top bar's breadcrumb - the thing every page in this
   * shell is currently ABOUT (19 Sep 2026). The builder's app passes the
   * selected agent's display name; the customer's dashboard passes the agent
   * they are inside, and nothing on its account-level pages.
   *
   * The second half is not a prop, and deliberately: this component already
   * holds every destination and knows which one is current, so it reads the
   * label off the navigation itself. Asking each page to pass its own title
   * would be a second source of truth for a string that already exists, and it
   * would be the one that goes stale when a nav row is renamed.
   */
  contextLabel,
  /** Drives the dot on the closed mobile menu button, so a badge inside the
   *  sheet is not invisible until it is opened. */
  hasAlert = false,
  bleed = false,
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
  contextLabel?: ReactNode;
  hasAlert?: boolean;
  /** Edge to edge, no page padding: the chat covers the screen (23 Sep 2026).
   *  Only the fixed phone bar (49px) is cleared. */
  bleed?: boolean;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  // Matched exactly the way NavLinks matches, query string dropped and
  // prefixes counted, so the breadcrumb and the highlighted row can never
  // disagree about which page this is. No match (a route with no nav row of
  // its own, like /agents/new) leaves the crumb showing the context alone.
  const hereLabel = groups
    .flatMap((group) => group.items)
    .find((item) => {
      const itemPath = item.href.split("?")[0];
      return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
    })?.label;

  const mark = brand ?? (
    <>
      <Image src="/logo.svg" alt="Stranded" width={22} height={22} className="dark:invert" />
      <span className="text-[14px] font-semibold tracking-tight">Stranded</span>
    </>
  );

  return (
    <div className="min-h-screen bg-[var(--page-bg)] text-foreground md:flex">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-sunken md:flex">
        <Link
          href={homeHref}
          className="flex min-w-0 items-center gap-2.5 px-5 pb-3 pt-4 transition-opacity hover:opacity-70"
        >
          {mark}
        </Link>
        {/* Desktop has no sheet to close, so the callback is a no-op. */}
        {aside?.(() => {})}

        <nav className="flex-1 space-y-px overflow-y-auto py-2">
          <NavLinks groups={groups} pathname={pathname} after={navAfter} />
        </nav>

        {navFooter && <div className="border-t border-border py-2">{navFooter}</div>}

        <div className="border-t border-border p-4">
          {email && (
            <p className="mb-2.5 flex items-center gap-2 px-1 text-[12px] text-muted-foreground">
              <LiveBlobatar seed={personSeed(email)} size={28} />
              <span className="truncate">{email}</span>
            </p>
          )}
          <ThemeToggle className="mb-2" />
          <button
            onClick={onSignOut}
            className="w-full rounded-md border border-border bg-card px-3 py-2 text-[12px] font-medium shadow-raise transition-colors hover:bg-muted"
          >
            Sign out
          </button>
        </div>

        <div className="flex items-center justify-center gap-4 border-t border-border px-5 py-3 text-[12px] text-muted-foreground">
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
      <div className="fixed inset-x-0 top-0 z-30 flex items-center justify-between border-b border-border bg-card px-4 py-3 md:hidden">
        <Link href={homeHref} className="flex min-w-0 items-center gap-2">
          {mark}
        </Link>
        <div className="flex items-center gap-2">
          <NotificationBell />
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
        <div className="fixed inset-x-0 top-[49px] z-30 border-b border-border bg-sunken shadow-pop md:hidden">
          {aside?.(() => setMobileOpen(false))}
          {/* `navAfter` and `navFooter` are arbitrary nodes rather than
              `NavItem`s, so `onNavigate` cannot reach the links inside them -
              and a link that routes without closing the sheet leaves the
              full-screen menu sitting on top of the page it went to. Closing
              on any click inside is the cheap version and the right one: every
              interactive thing in either slot is a link. */}
          <nav className="py-2" onClick={() => setMobileOpen(false)}>
            <NavLinks
              groups={groups}
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
              after={navAfter}
            />
          </nav>
          {navFooter && (
            <div className="border-t border-border py-2" onClick={() => setMobileOpen(false)}>
              {navFooter}
            </div>
          )}
          <div className="border-t border-border p-4">
            <ThemeToggle className="mb-2" />
            <button
              onClick={onSignOut}
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-[12px] font-medium shadow-raise transition-colors hover:bg-muted"
            >
              Sign out
            </button>
          </div>
          <div className="flex items-center justify-center gap-4 border-t border-border py-3 text-[12px] text-muted-foreground">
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

      <div className="flex-1 md:ml-60">
        {/* THE TOP BAR (19 Sep 2026), desktop only - on a phone the fixed bar
            above is already this.

            It exists for the breadcrumb. Until now nothing in the app said
            where you were except which sidebar row was inverted, which is
            unreadable at a glance and gone entirely once you scroll. It also
            gives `topRight` somewhere to live that is a bar rather than a
            right-aligned node floating above the page content, which is what
            it was.

            There is no search box in it, and that is deliberate rather than
            unfinished: the product has no search, and a dead control that
            answers a keystroke with nothing is worse chrome than an empty
            space. The bar has the room for one the day search exists. */}
        <header className="sticky top-0 z-20 hidden h-[52px] items-center gap-4 border-b border-border bg-card px-8 md:flex">
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-[13px]">
            {contextLabel && (
              <>
                <span className="truncate text-muted-foreground">{contextLabel}</span>
                {hereLabel && (
                  <span aria-hidden className="text-muted-foreground/45">
                    /
                  </span>
                )}
              </>
            )}
            {hereLabel && (
              <span aria-current="page" className="truncate font-medium text-foreground">
                {hereLabel}
              </span>
            )}
          </nav>
          <span className="flex-1" />
          <NotificationBell />
          {topRight}
          {email && (
            /* Decorative: the address itself is in the sidebar foot, two
               inches away and readable. This is the "which account am I in"
               glance, not the answer - and two initials answered it badly,
               because everyone on a team domain shares them. */
            <LiveBlobatar seed={personSeed(email)} size={38} />
          )}
        </header>

        <main className={bleed ? "pt-[49px] md:pt-0" : "px-5 pb-16 pt-20 md:px-8 md:pb-16 md:pt-7"}>{children}</main>
      </div>
    </div>
  );
}
