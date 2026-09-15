"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Bot,
  Brain,
  LayoutDashboard,
  MessageSquare,
  Menu,
  Plug,
  ShieldCheck,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { AnalyticsIdentity } from "@/components/app/analytics-provider";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { UsernameGate } from "@/components/app/username-gate";
import { TeamSwitcher } from "@/components/app/team-switcher";
import { feedbackUrl } from "@/lib/feedback";
import { cn } from "@/lib/utils";

// Each destination owns an icon. The sidebar was eight identical lines of
// uppercase mono, distinguishable only by reading them; a glyph is what
// makes a row findable at a glance.
//
// Deliberately not eight colours. The nav is where "add some colour" is
// most tempting and where a palette turns into a toy fastest - shape does
// the work, and the active row still inverts to the solid slab, which is
// this system's own way of saying "here".
type NavItem = { href: string; label: string; icon: LucideIcon };
type NavGroup = { label: string | null; items: NavItem[] };

// GROUPED SINCE 15 Sep 2026, AND THE GROUPING IS THE POINT. It was eight flat
// peers in this order: Overview, Team, Agents, Connections, Chat, Memory,
// Activity, Approvals - which is the shape of the product this used to be, a
// team of people sharing a fleet of background workers. Agents came third,
// behind the page for inviting colleagues; team memory sat at the same level
// as the agents themselves; and nothing in the list was about the people on
// the other side of a published agent, because there weren't any.
//
// The product is now a harness for vertical agents with end users. So the
// first group is the thing a builder ships, the second is what it did and what
// is waiting on them, and the third is the workspace it all runs inside -
// settings, in other words, which is what "Team" always actually was.
//
// Nothing moved on disk. Every route is where it was, because the tenancy,
// the Durable Object keys and the public /<team>/<agent> URL are all built on
// the organization this renames in the UI only.
const NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    items: [
      { href: "/agents", label: "Agents", icon: Bot },
      { href: "/overview", label: "Overview", icon: LayoutDashboard },
      { href: "/chat", label: "Chat", icon: MessageSquare },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/activity", label: "Activity", icon: Activity },
      { href: "/approvals", label: "Approvals", icon: ShieldCheck },
    ],
  },
  {
    label: "Workspace",
    items: [
      { href: "/connections", label: "Connections", icon: Plug },
      { href: "/memory", label: "Memory", icon: Brain },
      { href: "/org", label: "Settings", icon: Users },
    ],
  },
];

const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

// KB §14c item 12: nothing previously signalled an owner/admin that a new
// approval was waiting - they had to remember to open /approvals. This is
// the smallest fix that closes the "nobody notices" gap: an unread count
// next to the nav item, everywhere in the app shell, polled at a low
// frequency (not on every render/navigation, and paused when the tab isn't
// visible) rather than a push channel - a full notification system (email,
// WebSocket push) is more than a still-early, single-approval-type product
// needs today.
const APPROVAL_POLL_MS = 60_000;

// A team that has no agent, or no LLM key, cannot do anything the app offers
// - every page is a variation on "nothing here yet". So it is sent back
// through the flow that fixes that, wherever it happens to be.
//
// This check used to live in /org alone, on the reasoning that /org is where
// login lands. It is not where anyone *stays*: the same half-set-up team
// reaching /agents, /chat or /connections by a link, a bookmark or the
// sidebar got the empty version of that page and no route back into the flow
// beyond noticing a small "Add your keys" button. Moved here it covers every
// page in the app by construction, because every page in the app is inside
// this shell.
//
// Two conditions, not one. Zero agents was the original signal; zero LLM keys
// is the other half, and the one that was missed - a team whose stored key
// stops being readable (which has happened: a rotated vault root key orphans
// every wrapped credential) still has its agents, so the agent count alone
// says everything is fine while nothing can actually run.
//
// `staleTime` is what keeps this from being a fetch per navigation - the
// answer only changes when someone completes the flow, and the redirect
// below is by definition the last thing that happens before they do.
const SETUP_STATE_STALE_MS = 60_000;

async function fetchAgentCount(): Promise<number> {
  // Same query key as /overview and /agents use for the same endpoint, so on
  // those pages this shares their cached result instead of duplicating the
  // request.
  const res = await fetch("/api/team/agents");
  const data = (await res.json()) as { agents?: unknown[]; error?: string };
  if (data.error) throw new Error(data.error);
  return data.agents?.length ?? 0;
}

async function fetchLlmConfigCount(): Promise<number> {
  const res = await fetch("/api/team/llm-configs");
  const data = (await res.json()) as { configs?: unknown[]; error?: string };
  if (data.error) throw new Error(data.error);
  return data.configs?.length ?? 0;
}

function NavLinks({
  pathname,
  onNavigate,
  pendingApprovals,
  hasCollaborators,
}: {
  pathname: string;
  onNavigate?: () => void;
  pendingApprovals: number;
  hasCollaborators: boolean;
}) {
  // APPROVALS IS HIDDEN FROM A SOLO BUILDER, and it is not a cosmetic choice.
  // Despite the name, this page is not the pivot's "an agent pauses mid-run
  // and asks a human" - that is not what is built. What is built gates a *team
  // member's* `run_agent` MCP call behind an owner/admin decision
  // (RunAgentApprovalWorkflow), which is a collaboration permission from the
  // product this used to be. An approval can therefore only ever exist on a
  // team with more than one person in it, so for the builder working alone -
  // which the pivot expects to be most of them - this tab was a permanent
  // empty page in the main navigation. It reappears the moment a second person
  // is on the team, and the route never went anywhere.
  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) => item.href !== "/approvals" || hasCollaborators || pendingApprovals > 0,
    ),
  })).filter((group) => group.items.length > 0);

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
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const badge = item.href === "/approvals" && pendingApprovals > 0 ? pendingApprovals : null;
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
            {/* The one place the accent appears in the shell. A count that
                means "someone is blocked on you" is exactly the thing worth
                spending the product's only colour on. */}
            {badge !== null && (
              <span
                className={cn(
                  "ml-1 flex h-[18px] min-w-[18px] items-center justify-center px-1.5",
                  "font-sans text-[11px] font-bold normal-case tracking-normal",
                  active ? "bg-background text-foreground" : "bg-accent text-white",
                )}
                aria-label={`${badge} pending approval${badge === 1 ? "" : "s"}`}
              >
                {badge > 9 ? "9+" : badge}
              </span>
            )}
          </Link>
        );
          })}
        </div>
      ))}

      {/* The feedback board, on every page of the app - the point of a
          shortcut is that you can report the thing wherever you hit it,
          not that you can find it if you go looking.

          A plain anchor, not next/link: the board is a different hostname
          (feedback.stranded.page, routed in next.config.ts), so a client-side
          navigation would try to route it inside this app and 404. The URL
          is derived from the host the person is already on rather than
          plumbed through as an env var, which also keeps it working under
          `next dev`, where feedbackUrl falls back to the in-app path.

          `from` is the page being left, so the board's "Back to app" returns
          here rather than to the app's front door - which on production is
          the marketing landing page, and read as having been signed out. */}
      <a
        href={feedbackUrl(typeof window === "undefined" ? "" : window.location.origin, {
          from: pathname,
        })}
        onClick={onNavigate}
        className="mt-4 flex items-center justify-between border-l-2 border-transparent px-4 py-2.5 font-mono text-[11px] uppercase tracking-widest text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <span>Feedback</span>
        <span aria-hidden className="ml-2 text-[11px]">
          ↗
        </span>
      </a>
    </>
  );
}

export function AppShell({
  children,
  hideNav = false,
}: {
  children: ReactNode;
  // Onboarding renders inside AppShell but must not offer a way to wander
  // off to another section before the flow is done - the sidebar/mobile nav
  // links are the only way that happens, so this drops just those while
  // keeping sign-out (leaving the app entirely is fine; skipping ahead
  // inside it isn't).
  hideNav?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  // More than one person on the team. Drives whether the collaboration
  // surfaces are worth navigation space - see NavLinks. `org.members` is
  // already loaded for the team switcher, so this costs nothing.
  const hasCollaborators = (org?.members?.length ?? 1) > 1;
  // undefined = not checked yet (or nothing to check - no active org),
  // null = confirmed missing, string = set. Stays undefined on a fetch
  // failure - a network hiccup fails open rather than locking someone out
  // (same "best-effort" spirit as the approvals poll below), so this only
  // ever blocks on a real, confirmed answer from the server.
  const [ownUsername, setOwnUsername] = useState<string | null | undefined>(undefined);

  // A signed-in session can have no active team at all, and until now that
  // was a dead end on every page except /org.
  //
  // better-auth only auto-picks a team when the user has exactly one
  // membership (auth.ts's session hook). For someone in two or more it
  // deliberately refuses to guess - dropping a person into the wrong team's
  // memory unannounced is worse than asking them - so their next login after
  // joining a second team starts with nothing active. Every /api/team/*
  // route then answers 400 "no active organization", and /agents, /chat,
  // /memory and the rest each rendered their own broken empty state with no
  // route back. Reproduced Sep 2026 with two teams and a fresh session.
  //
  // /org is the one page that already handles it: it lists the teams and
  // activates the one that gets clicked. So this sends them there, for the
  // same reason and by the same mechanism as the setup gate above - every
  // page in the app is inside this shell, so covering it here covers it
  // everywhere rather than only where people happen to land.
  //
  // Waits for `orgPending`: `org` is null for the first render of a perfectly
  // normal session too, and redirecting on that would bounce everyone to /org
  // on every navigation.
  const needsTeam = !!session && !orgPending && !org && !pathname.startsWith("/org");

  useEffect(() => {
    if (needsTeam) router.replace("/org");
  }, [needsTeam, router]);

  // Only owner/admin can ever decide an approval (server-gated too, this is
  // just to skip the fetch for a role that would never see anything
  // actionable) - same role check /org already uses for its Danger Zone.
  const role = org?.members?.find((m) => m.userId === session?.user?.id)?.role;
  const isAdmin = role === "owner" || role === "admin";
  const canDecideApprovals = isAdmin;

  // Owner/admin only, and never on the flow itself. A member cannot finish
  // onboarding either way (POST /api/team/agent/primary is owner/admin gated
  // server-side), so bouncing one into it would trade an empty page for a
  // dead end; excluding /onboarding is what stops the redirect looping.
  const setupGateOn = !!org && isAdmin && !pathname.startsWith("/onboarding");

  const { data: agentCount } = useQuery({
    queryKey: ["team-agents-count"],
    queryFn: fetchAgentCount,
    enabled: setupGateOn,
    staleTime: SETUP_STATE_STALE_MS,
  });
  const { data: llmConfigCount } = useQuery({
    queryKey: ["team-llm-configs-count"],
    queryFn: fetchLlmConfigCount,
    enabled: setupGateOn,
    staleTime: SETUP_STATE_STALE_MS,
  });

  // Both answers, or neither. Redirecting on the first one to arrive would
  // bounce a fully set-up team off whatever page they opened, for as long as
  // the second request was in flight. A failed fetch leaves its count
  // undefined and so fails open - same best-effort posture as the polls
  // above; a network hiccup must not eject somebody mid-task.
  const needsSetup =
    setupGateOn &&
    agentCount !== undefined &&
    llmConfigCount !== undefined &&
    (agentCount === 0 || llmConfigCount === 0);

  useEffect(() => {
    // replace, not push: the half-set-up page they came from is not somewhere
    // the back button should be able to return them to.
    if (needsSetup) router.replace("/onboarding");
  }, [needsSetup, router]);

  useEffect(() => {
    if (!org || !canDecideApprovals || hideNav) {
      setPendingApprovals(0);
      return;
    }
    let cancelled = false;
    function poll() {
      if (document.visibilityState !== "visible") return;
      fetch("/api/team/approvals")
        .then((res) => res.json() as Promise<{ approvals?: unknown[] }>)
        .then((data) => {
          if (!cancelled) setPendingApprovals(data.approvals?.length ?? 0);
        })
        .catch(() => {
          // Best-effort - a failed poll just leaves the last known count.
        });
    }
    poll();
    const interval = setInterval(poll, APPROVAL_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [org, canDecideApprovals, hideNav]);

  useEffect(() => {
    if (!org || !session) {
      setOwnUsername(undefined);
      return;
    }
    let cancelled = false;
    fetch("/api/team/members")
      .then((res) => res.json() as Promise<{ members?: { userId: string; username: string | null }[] }>)
      .then((data) => {
        if (cancelled) return;
        const self = data.members?.find((m) => m.userId === session.user.id);
        setOwnUsername(self ? (self.username ?? null) : undefined);
      })
      .catch(() => {
        // Fail open - see ownUsername's comment.
      });
    return () => {
      cancelled = true;
    };
  }, [org, session]);

  async function onSignOut() {
    await authClient.signOut();
    router.push("/login");
  }

  // Existing members included, not just new signups - this fires on every
  // authenticated page with an active org, ahead of onboarding too, and
  // unblocks in place once UsernameGate's own POST succeeds.
  if (org && ownUsername === null) {
    return <UsernameGate onSet={setOwnUsername} />;
  }

  // Nothing, rather than one frame of a page whose every section would say
  // "nothing here yet" before the redirect above takes effect. Same for the
  // no-active-team case, whose pages would flash a 400.
  if (needsSetup || needsTeam) return null;

  // Attaches this person and their team to the browser events fired from
  // inside the app. Rendered in both branches below rather than above the
  // early return, because that return is a redirect in progress - there is
  // no session to attribute yet and one render later there is.
  const identity = (
    <AnalyticsIdentity
      userId={session?.user?.id}
      teamId={org?.id}
      createdAt={
        session?.user?.createdAt ? new Date(session.user.createdAt).toISOString() : undefined
      }
    />
  );

  if (hideNav) {
    return (
      <div className="min-h-screen bg-[var(--page-bg)] text-foreground">
        {identity}
        <div className="fixed inset-x-0 top-0 z-30 flex items-center justify-between border-b-2 border-foreground bg-card px-4 py-3 sm:px-10 dark:border-b">
          <div className="flex items-center gap-2">
            <Image src="/logo.svg" alt="Stranded" width={22} height={22} className="dark:invert" />
            <span className="font-mono text-xs font-bold uppercase tracking-[0.2em]">Stranded</span>
          </div>
          <button
            onClick={onSignOut}
            className="rounded-md border-2 border-foreground px-3 py-2 font-mono text-[11px] uppercase tracking-widest transition-colors hover:bg-foreground hover:text-background"
          >
            Sign out
          </button>
        </div>
        <main className="px-5 pb-16 pt-20 sm:px-10">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--page-bg)] text-foreground md:flex">
      {identity}
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r-2 border-foreground bg-card md:flex dark:border-r">
        <Link
          href="/org"
          className="flex items-center gap-3 border-b border-border px-5 py-5 transition-colors hover:bg-muted"
        >
          <Image src="/logo.svg" alt="Stranded" width={24} height={24} className="dark:invert" />
          <span className="font-mono text-xs font-bold uppercase tracking-[0.2em]">Stranded</span>
        </Link>
        {org && (
          <TeamSwitcher activeOrgId={org.id} activeOrgName={org.name} />
        )}

        <nav className="flex-1 overflow-y-auto py-4">
          <NavLinks
            pathname={pathname}
            pendingApprovals={pendingApprovals}
            hasCollaborators={hasCollaborators}
          />
        </nav>

        <div className="border-t border-border p-4">
          <p className="mb-3 truncate px-1 font-mono text-[11px] tracking-wide text-muted-foreground">
            {session?.user?.email}
          </p>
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
        <Link href="/org" className="flex items-center gap-2">
          <Image src="/logo.svg" alt="Stranded" width={22} height={22} className="dark:invert" />
          <span className="font-mono text-xs font-bold uppercase tracking-[0.2em]">Stranded</span>
        </Link>
        <button
          onClick={() => setMobileOpen((v) => !v)}
          className="relative flex h-9 w-9 items-center justify-center"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          {!mobileOpen && pendingApprovals > 0 && (
            <span
              className="absolute right-1 top-1 h-2 w-2 rounded-full bg-accent"
              aria-label={`${pendingApprovals} pending approval${pendingApprovals === 1 ? "" : "s"}`}
            />
          )}
        </button>
      </div>
      {mobileOpen && (
        <div className="fixed inset-x-0 top-[49px] z-30 border-b-2 border-foreground bg-card md:hidden dark:border-b">
          {org && (
            <TeamSwitcher
              activeOrgId={org.id}
              activeOrgName={org.name}
              onNavigate={() => setMobileOpen(false)}
            />
          )}
          <nav className="py-2">
            <NavLinks
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
              pendingApprovals={pendingApprovals}
              hasCollaborators={hasCollaborators}
            />
          </nav>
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
        {children}
      </main>
    </div>
  );
}

// Denser than the old font-thin 4xl/5xl hero treatment: that size/weight
// reads as a landing-page hero dropped into a tool, and eats the same
// vertical space on every single page regardless of how data-dense the page
// below it is. Weight (bold, not thin) plus a hairline rule carries the
// hierarchy instead of raw size - same brutalist family (uppercase sans,
// tight tracking), just scaled to "software chrome," not "marketing moment."
export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  // Was: pages that wanted a line of orientation under the title wrote their
  // own paragraph, at four different sizes across four pages.
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-8 border-b-2 border-foreground pb-5 dark:border-b">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="mb-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
            {eyebrow}
          </p>
          <h1 className="font-sans text-[26px] font-bold uppercase leading-none tracking-tight sm:text-[30px]">
            {title}
          </h1>
          {description && (
            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {action}
      </div>
    </div>
  );
}

// Every page below wraps its body in one of these two widths instead of
// picking its own max-w-* ad hoc (the previous inconsistency: connections
// used max-w-2xl, org's forms used max-w-lg, agents/activity used no
// constraint at all and stretched edge-to-edge under the fixed 240px
// sidebar). "wide" is for grids/lists/graphs that want the room; "narrow" is
// for stacked settings forms that get harder to scan past ~65 characters.
// "full" is for content whose own width is the point - the fleet graph is
// a fixed-column diagram, and capping it at max-w-6xl guaranteed a horizontal
// scrollbar on every screen regardless of how much room the display had.
const PAGE_WIDTHS = {
  wide: "max-w-6xl",
  narrow: "max-w-2xl",
  full: "max-w-none",
} as const;

export function PageBody({
  width = "wide",
  children,
}: {
  width?: keyof typeof PAGE_WIDTHS;
  children: ReactNode;
}) {
  return <div className={cn("mx-auto", PAGE_WIDTHS[width])}>{children}</div>;
}

// Replaces five different ad hoc h2 treatments that had accumulated across
// pages (font-sans text-xl bold on Approvals, font-mono text-xs bold on Org,
// font-mono text-[11px] on Connections, a bare span on the agent edit form,
// font-sans text-lg bold on that same page's vendor/prompt-footprint cards)
// for the exact same job: labeling a subsection under a page that already
// has its own PageHeader.
export function SectionHeader({
  label,
  action,
  count,
}: {
  label: ReactNode;
  action?: ReactNode;
  count?: number;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-foreground">
        {label}
        {count !== undefined && (
          <span className="flex h-[18px] min-w-[18px] items-center justify-center bg-foreground px-1.5 font-mono text-[11px] font-bold tabular-nums text-background">
            {count}
          </span>
        )}
      </h2>
      {action}
    </div>
  );
}

// Replaces the plain `<Card className="p-8 text-center">` every page
// hand-rolled for its own "nothing here" case. A dashed border reads as
// "intentionally empty" rather than as a solid card that's just missing its
// content, and the taller py gives an empty section enough presence to not
// look broken next to a page that has real data.
export function EmptyState({
  message,
  // An empty page is the most common first thing a new person sees, and until
  // now every one of them said only what was missing - "No agents yet.",
  // "Nothing pending." That is a status report, and a status report is a dead
  // end: it never says what the page is for, why it is empty, or what to press.
  //
  // So `title` is the state, `message` is what the page does for you once it
  // isn't empty, and `action` is the way out. A page that cannot fill in all
  // three probably does not need to exist.
  title,
  icon,
  action,
}: {
  message: ReactNode;
  title?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border-strong bg-sunken px-6 py-14 text-center">
      {icon && <div className="mb-1 text-muted-foreground/50">{icon}</div>}
      {title && <p className="text-base font-semibold text-foreground">{title}</p>}
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{message}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
