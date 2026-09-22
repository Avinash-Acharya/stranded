"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Activity, KeyRound, LayoutDashboard, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { AnalyticsIdentity } from "@/components/app/analytics-provider";
import { UsernameGate } from "@/components/app/username-gate";
import { TeamSwitcher } from "@/components/app/team-switcher";
import { AgentPublicAddress, AgentSwitcher } from "@/components/app/agent-switcher";
import { NavShell, type NavGroup } from "@/components/app/nav-shell";
import {
  ACTIVE_AGENT_STORAGE_KEY,
  AGENT_CHAT_ICON,
  AGENT_TABS,
  agentChatHref,
  agentFromPathname,
  agentTabHref,
  resolveActiveAgent,
} from "@/lib/agent-nav";
import { TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";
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

// AGENT-SCOPED SINCE 15 Sep 2026, AND THE SCOPING IS THE POINT.
//
// It was eight flat peers - Overview, Team, Agents, Connections, Chat,
// Memory, Activity, Approvals - the shape of the product this used to be: a
// team of people sharing a fleet of background workers. Agents came third,
// behind the page for inviting colleagues; team memory sat at the same level
// as the agents themselves.
//
// The product is a harness for vertical agents now, and a builder works on
// ONE agent at a time. So the sidebar reads top-down as three questions in
// the order they are actually asked: which organization (TeamSwitcher), which
// agent (AgentSwitcher), then what about that agent - the first group below,
// which is the former eleven-card `/agents/[name]` page split into real
// routes (lib/agent-nav.ts). Everything after it is org-wide.
//
// THE FIRST OF THOSE THREE QUESTIONS IS ASKED AGAIN (19 Sep 2026), after a
// day behind a flag. TeamSwitcher decides for itself whether there is
// anything to ask about - one team and no second one creatable renders as a
// plain label, exactly what the flag used to hard-code - so the branch that
// used to live here is gone. See team-switcher.tsx for why being in two teams
// stopped being hypothetical.
//
// WHAT WENT: `/agents` (the list - the picker in the sidebar is the list now)
// and `/memory` (team memory is not what this product does any more; the
// per-agent Knowledge tab is what replaced it, and they were never the same
// store - see CLAUDE.md's non-negotiable on keeping them apart).
//
// Nothing about tenancy moved. "Team" reads as "Org" here and nowhere else:
// the Durable Object keys, the D1 rows and the public `/<team>/<agent>` URL
// are all still the organization this renames in the UI only.
const ORG_NAV_GROUPS: NavGroup[] = [
  {
    label: "Operations",
    items: [
      { href: "/overview", label: "Overview", icon: LayoutDashboard },
      { href: "/activity", label: "Activity", icon: Activity },
      { href: "/approvals", label: "Approvals", icon: ShieldCheck },
    ],
  },
  {
    label: "Org",
    items: [
      // "Keys", not "Connections": with the per-agent vendor wiring moved to
      // the agent's own Connections tab, what is left on this page is the
      // model keys the whole org's agents think with. Two rows called
      // Connections, one org-wide and one agent-scoped, is the ambiguity that
      // made the old team-wide vendor section silently address the primary
      // agent and nothing else.
      { href: "/connections", label: "Keys", icon: KeyRound },
      { href: "/org", label: "Org settings", icon: Users },
    ],
  },
];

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

async function fetchLlmConfigCount(): Promise<number> {
  const res = await fetch("/api/team/llm-configs");
  const data = (await res.json()) as { configs?: unknown[]; error?: string };
  if (data.error) throw new Error(data.error);
  return data.configs?.length ?? 0;
}

/**
 * The builder nav, with the two things that vary by team resolved: which
 * approvals badge to draw, and whether the Approvals row exists at all.
 *
 * APPROVALS IS HIDDEN FROM A SOLO BUILDER, and it is not a cosmetic choice.
 * Despite the name, this page is not the pivot's "an agent pauses mid-run and
 * asks a human" - that is not what is built. What is built gates a *team
 * member's* `run_agent` MCP call behind an owner/admin decision
 * (RunAgentApprovalWorkflow), which is a collaboration permission from the
 * product this used to be. An approval can therefore only ever exist on a team
 * with more than one person in it, so for the builder working alone - which
 * the pivot expects to be most of them - this tab was a permanent empty page
 * in the main navigation. It reappears the moment a second person is on the
 * team, and the route never went anywhere.
 */
function builderNavGroups(
  pendingApprovals: number,
  hasCollaborators: boolean,
  activeAgent: string | null,
): NavGroup[] {
  // The selected agent's own pages, first, because they are what a builder
  // came here to do. Present on org-wide pages too, because the selection
  // outlives them (see `resolveActiveAgent`) - what it cannot survive is
  // having no agent to be about at all, which is a team with none.
  const agentGroup: NavGroup[] = activeAgent
    ? [
        {
          label: null,
          items: [
            { href: agentChatHref(activeAgent), label: "Chat", icon: AGENT_CHAT_ICON },
            ...AGENT_TABS.map((tab) => ({
              href: agentTabHref(activeAgent, tab.segment),
              label: tab.label,
              icon: tab.icon,
            })),
          ],
        },
      ]
    : [];

  return [...agentGroup, ...ORG_NAV_GROUPS]
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) => item.href !== "/approvals" || hasCollaborators || pendingApprovals > 0)
        // The one place the accent appears in the shell. A count that means
        // "someone is blocked on you" is exactly the thing worth spending the
        // product's only colour on.
        .map((item) => (item.href === "/approvals" ? { ...item, badge: pendingApprovals } : item)),
    }))
    .filter((group) => group.items.length > 0);
}

/**
 * The feedback board, on every page of the app - the point of a shortcut is
 * that you can report the thing wherever you hit it, not that you can find it
 * if you go looking.
 *
 * A plain anchor, not next/link: the board is a different hostname
 * (feedback.stranded.page, routed in next.config.ts), so a client-side
 * navigation would try to route it inside this app and 404. The URL is derived
 * from the host the person is already on rather than plumbed through as an env
 * var, which also keeps it working under `next dev`, where feedbackUrl falls
 * back to the in-app path.
 *
 * `from` is the page being left, so the board's "Back to app" returns here
 * rather than to the app's front door - which on production is the marketing
 * landing page, and read as having been signed out.
 */
function FeedbackLink({ pathname }: { pathname: string }) {
  return (
    <a
      href={feedbackUrl(typeof window === "undefined" ? "" : window.location.origin, {
        from: pathname,
      })}
      className="mt-4 flex items-center justify-between border-l-2 border-transparent px-4 py-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <span>Feedback</span>
      <span aria-hidden className="ml-2 text-[11px]">
        ↗
      </span>
    </a>
  );
}

export function AppShell({
  children,
  hideNav = false,
  agent,
}: {
  children: ReactNode;
  // Onboarding renders inside AppShell but must not offer a way to wander
  // off to another section before the flow is done - the sidebar/mobile nav
  // links are the only way that happens, so this drops just those while
  // keeping sign-out (leaving the app entirely is fine; skipping ahead
  // inside it isn't).
  hideNav?: boolean;
  /** For a page that is about one agent without saying so in its path.
   *  `/chat?agent=<name>` is the only one: its agent lives in a query
   *  parameter, which this shell deliberately does not read - `useSearchParams`
   *  would force a Suspense boundary on every page in the app, since every page
   *  is inside this shell. The page already knows the answer, so it passes it. */
  agent?: string | null;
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

  // WHICH AGENT THE SIDEBAR IS ABOUT, AND WHY IT SURVIVES A DETOUR.
  //
  // The path still decides whenever it can - a deep link, a refresh and the
  // back button have to agree with the page being rendered. What changed
  // (15 Sep 2026) is the answer on a page whose path names no agent: it used
  // to be "none", so one click on Overview, Activity, Chat, Keys or Org
  // settings emptied the picker and took all seven agent rows out of the
  // sidebar. The agent group is where the work is; losing it because you
  // glanced at the org's activity is losing your place.
  //
  // `remembered` starts null and is filled in from storage by the effect
  // below rather than read during render: this shell is prerendered, and a
  // first render that already knew what the browser remembered would not
  // match the HTML the server produced.
  const pathAgent = agentFromPathname(pathname) ?? agent ?? null;
  const [remembered, setRemembered] = useState<string | null>(null);
  // Shares the query key, fetcher and cache the agent picker and every
  // agent-aware page already use, so this is free after the first page.
  const { data: agents } = useQuery({
    queryKey: TEAM_AGENTS_QUERY_KEY,
    queryFn: fetchTeamAgents,
    enabled: !!org,
  });
  const live = agents?.filter((a) => a.status !== "destroying") ?? null;
  const activeAgent = resolveActiveAgent({
    pathAgent,
    remembered,
    liveAgentNames: live?.map((a) => a.name) ?? null,
    primaryAgent: live?.find((a) => a.isPrimary)?.name ?? live?.[0]?.name ?? null,
  });

  // Storage is best-effort in both directions: it throws in a private window
  // and comes back empty behind blocked site data, and a nav that cannot
  // render without it would be a nav that sometimes does not render.
  useEffect(() => {
    if (pathAgent) {
      setRemembered(pathAgent);
      try {
        window.localStorage.setItem(ACTIVE_AGENT_STORAGE_KEY, pathAgent);
      } catch {
        // Nothing to do - selection is simply not sticky here.
      }
      return;
    }
    if (remembered) return;
    try {
      const stored = window.localStorage.getItem(ACTIVE_AGENT_STORAGE_KEY);
      if (stored) setRemembered(stored);
    } catch {
      // As above.
    }
  }, [pathAgent, remembered]);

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

  // The agent list the picker above already loaded, counted - this used to be
  // a second request to `/api/team/agents` under a query key of its own, which
  // meant the shell asked the same endpoint the same question twice on every
  // page load.
  const agentCount = agents?.length;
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
            <span className="text-[11px] font-semibold uppercase tracking-[0.05em]">Stranded</span>
          </div>
          <button
            onClick={onSignOut}
            className="rounded-md border-2 border-foreground px-3 py-2 text-[13px] transition-colors hover:bg-foreground hover:text-background"
          >
            Sign out
          </button>
        </div>
        <main className="px-5 pb-16 pt-20 sm:px-10">{children}</main>
      </div>
    );
  }

  return (
    <>
      {identity}
      <NavShell
        groups={builderNavGroups(pendingApprovals, hasCollaborators, activeAgent)}
        pathname={pathname}
        homeHref="/overview"
        email={session?.user?.email}
        onSignOut={onSignOut}
        aside={
          org
            ? (close) => (
                <>
                  <TeamSwitcher
                    activeOrgId={org.id}
                    activeOrgName={org.name}
                    activeOrgSlug={org.slug}
                    onNavigate={close}
                  />
                  <AgentSwitcher
                    teamSlug={org.slug}
                    activeAgent={activeAgent}
                    onNavigate={close}
                  />
                  {/* Directly under the picker, so the address of the agent
                      being edited is true on every tab rather than on one card
                      of one page - see AgentPublicAddress. */}
                  <AgentPublicAddress teamSlug={org.slug} agentName={activeAgent} />
                </>
              )
            : undefined
        }
        navAfter={<FeedbackLink pathname={pathname} />}
        // The breadcrumb's first half. The display name rather than the
        // registry name, because the registry name is the URL segment and is
        // already on screen twice (the address line, the address bar).
        contextLabel={agents?.find((a) => a.name === activeAgent)?.displayName ?? activeAgent}
        hasAlert={pendingApprovals > 0}
      >
        {children}
      </NavShell>
    </>
  );
}

// Denser than the old font-thin 4xl/5xl hero treatment: that size/weight
// reads as a landing-page hero dropped into a tool, and eats the same
// vertical space on every single page regardless of how data-dense the page
// below it is.
//
// SCALED DOWN AGAIN 19 Sep 2026, and the shouting stopped. It was a 30px
// UPPERCASE title over a mono uppercase eyebrow, under a 2px --foreground
// rule - three separate ways of saying "this is a heading" stacked on a page
// whose content is a table. One 20px semibold line in sentence case does the
// job, and the rule is gone entirely because the top bar above it is now the
// horizontal that separates chrome from page (nav-shell.tsx).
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
    <div className="mb-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {/* The eyebrow is whatever the page is about - on an agent tab, the
              agent. That is the first half of the top bar's breadcrumb now,
              so on a wide screen this would be the same word twice, six
              inches apart. There is no top bar on a phone, so it renders
              there and only there. */}
          <p className="mb-1 text-[12px] font-medium text-muted-foreground md:hidden">
            {eyebrow}
          </p>
          <h1 className="text-[20px] font-semibold leading-tight tracking-tight">{title}</h1>
          {description && (
            <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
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
  icon: Icon,
}: {
  label: ReactNode;
  action?: ReactNode;
  count?: number;
  /** A mark for the thing this section is about - a Slack card wearing
   *  Slack's glyph, a webhook card wearing a webhook's (22 Sep 2026). A
   *  page that stacks five cards of prose is one a builder has to READ to
   *  navigate; an icon is the only thing on it scannable at a glance.
   *
   *  `label` has always been a ReactNode and three callers already put a
   *  blobatar in it. This is a prop rather than a fourth hand-rolled
   *  fragment because the size, stroke and colour of a section's mark should
   *  not be decided ten times. Optional, and most sections still take none -
   *  an icon beside every heading is furniture, not signal. */
  icon?: LucideIcon;
}) {
  return (
    <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-[14px] font-semibold tracking-tight text-foreground">
        {Icon && (
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden />
        )}
        {label}
        {count !== undefined && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-sm bg-muted px-1.5 text-[12px] font-semibold tabular-nums text-muted-foreground">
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
