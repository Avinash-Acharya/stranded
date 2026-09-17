"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, ExternalLink, Store } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { AnalyticsIdentity } from "@/components/app/analytics-provider";
import { NavShell, type NavGroup } from "@/components/app/nav-shell";
import {
  ACTIVE_CUSTOMER_AGENT_STORAGE_KEY,
  CUSTOMER_ACCOUNT_ITEMS,
  agentListingHref,
  customerAgentFromPathname,
  customerAgentHref,
  customerAgentTabs,
  resolveActiveCustomerAgent,
  type CustomerAgentRef,
} from "@/lib/customer-nav";
import {
  MY_AGENTS_QUERY_KEY,
  fetchMyAgents,
  type MyAgent,
  type MyTeam,
} from "@/lib/my-agents-client";
import { cn } from "@/lib/utils";

// ONE SIDEBAR FOR THE WHOLE CUSTOMER SIDE (18 Sep 2026).
//
// This replaces two shells that swapped each other out - `EndUserShell` for
// the account pages and `CustomerAgentShell` for one agent - and the swap was
// the bug. See `lib/customer-nav.ts` for the full account of it; the short
// version is that with the agent tabs and the account rows never on screen
// together, `/dashboard` stopped being a page and became a turnstile: the
// only route from one agent to another, or from an agent back to your own
// connected accounts, went through it. That is what "it feels redundant"
// was describing.
//
// So this is `builderNavGroups`' shape, for a customer: the selected agent's
// tabs first, the account rows under them, both always present, and the
// selection sticky so a trip to the Developer page does not clear it.
//
// The two old component names still exist (`EndUserShell`,
// `CustomerAgentShell`) and are thin wrappers over this - eleven pages import
// them, and which one a page uses now says only whether it knows its own
// agent from the path or wants the remembered one.
//
// WHOSE NAME IS OVER THE SIDEBAR, revisited. The rule was "the agent's, not
// ours, once you are inside one" - written when entering an agent replaced
// the entire navigation, so the top-left slot was the only place its name
// could go. With one continuous sidebar that is no longer true: the switcher
// sits directly under the brand, in the slot the builder's own agent picker
// occupies, carrying the agent's display name in bold and its operator under
// it, on every page. The rule this was protecting - never put OUR wordmark
// over an operator's agent, because the Terms disclaim exactly that
// relationship - is kept by what the brand says instead ("Your agents",
// which is the person's own account, not a Stranded mark) and by
// `topRight`, which carries our mark on account pages and is deliberately
// absent on an agent's own.

function agentRefs(teams: MyTeam[] | undefined): CustomerAgentRef[] | null {
  if (!teams) return null;
  return teams.flatMap((team) => team.agents.map((a) => ({ team: team.slug, agent: a.name })));
}

/** The most recently used agent, for somebody with no remembered selection.
 *  A customer has no primary the way a builder does, so "the one you were
 *  last talking to" is the closest thing to a right first answer. */
function mostRecentAgent(teams: MyTeam[] | undefined): CustomerAgentRef | null {
  if (!teams) return null;
  let best: { ref: CustomerAgentRef; at: string } | null = null;
  let firstUsed: CustomerAgentRef | null = null;
  for (const team of teams) {
    for (const agent of team.agents) {
      const ref = { team: team.slug, agent: agent.name };
      firstUsed ??= ref;
      if (agent.lastRunAt && (!best || agent.lastRunAt > best.at)) best = { ref, at: agent.lastRunAt };
    }
  }
  return best?.ref ?? firstUsed;
}

function readRemembered(): CustomerAgentRef | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_CUSTOMER_AGENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CustomerAgentRef>;
    if (typeof parsed?.team !== "string" || typeof parsed?.agent !== "string") return null;
    return { team: parsed.team, agent: parsed.agent };
  } catch {
    // Private mode, a disabled store, or something else's key under ours.
    // A sidebar must never be what a storage quota takes down.
    return null;
  }
}

export function CustomerShell({
  children,
  /** The agent this page is about, when the page knows - every route under
   *  `/dashboard/a/<team>/<agent>`. Account pages pass nothing and get the
   *  remembered selection instead. */
  agent: pageAgent,
  /** Accounts still waiting to be connected, badged on the agent's Setup row.
   *  Passed in rather than fetched here: only the pages that already load
   *  connection state know it, and a shell that fetched it on every
   *  navigation would wake this customer's instance Durable Object every time
   *  they moved, including the moves where they are only reading. */
  pendingConnections = 0,
}: {
  children: ReactNode;
  agent?: CustomerAgentRef;
  pendingConnections?: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();

  const signedOut = !sessionPending && !session;
  useEffect(() => {
    if (signedOut) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [signedOut, router, pathname]);

  // The same query key, fetcher and cache every customer page uses, so
  // mounting this on all of them costs nothing beyond the first.
  const { data: teams } = useQuery({ queryKey: MY_AGENTS_QUERY_KEY, queryFn: fetchMyAgents });

  // Read once on mount rather than on every render: `localStorage` is
  // synchronous and this sits in the render path of every customer page. Not
  // read during the first render either - the server has no `window`, and a
  // value that differs between server and client markup is a hydration
  // mismatch.
  const [remembered, setRemembered] = useState<CustomerAgentRef | null>(null);
  useEffect(() => {
    setRemembered(readRemembered());
  }, []);

  const pathAgent = useMemo(() => {
    if (pageAgent) return pageAgent;
    const fromPath = customerAgentFromPathname(pathname);
    return fromPath ? { team: fromPath.team, agent: fromPath.agent } : null;
  }, [pageAgent, pathname]);

  const active = resolveActiveCustomerAgent({
    pathAgent,
    remembered,
    live: agentRefs(teams),
    fallback: mostRecentAgent(teams),
  });

  // Remembered only from the PATH, never from the resolution above - writing
  // back the fallback would turn "we guessed for you" into "you chose this",
  // and a guess that outlives the roster it was made from is how a sidebar
  // ends up pointing at an agent somebody dropped months ago.
  useEffect(() => {
    if (!pathAgent) return;
    try {
      window.localStorage.setItem(
        ACTIVE_CUSTOMER_AGENT_STORAGE_KEY,
        JSON.stringify(pathAgent),
      );
    } catch {
      // See readRemembered.
    }
    setRemembered(pathAgent);
  }, [pathAgent?.team, pathAgent?.agent]); // eslint-disable-line react-hooks/exhaustive-deps

  const teamRow = active ? teams?.find((t) => t.slug === active.team) : undefined;
  const agentRow = active ? teamRow?.agents.find((a) => a.name === active.agent) : undefined;
  const insideAgent = pathAgent !== null;

  async function onSignOut() {
    await authClient.signOut();
    router.push("/login");
  }

  // Nothing rather than one frame of somebody's dashboard while the redirect
  // lands - same reasoning as the builder shell's own early return.
  if (sessionPending || signedOut) return null;

  // WHICH AGENT ROWS EXIST DEPENDS ON WHAT THE OPERATOR GRANTED (17 Sep 2026).
  //
  // Read off the roster query already mounted above, so a grant costs no
  // extra request. While that query is in flight both grants read false,
  // which draws the four unconditional rows - the conservative direction on
  // purpose: a row that appears a moment late is a sidebar settling, a row
  // that appears and then vanishes is a feature being taken away in front of
  // somebody.
  const agentGroup: NavGroup[] = active
    ? [
        {
          label: null,
          items: customerAgentTabs({
            schedules: agentRow?.schedulesEnabled === true,
            metered: agentRow?.metered === true,
          }).map((tab) => ({
            href: customerAgentHref(active.team, active.agent, tab.segment),
            label: tab.label,
            icon: tab.icon,
            // Only ever on the agent this page is actually about. The count
            // is per-agent and the pages that know it are that agent's own,
            // so badging a remembered selection from an account page would
            // attach one agent's number to whichever row happened to be
            // drawn.
            badge: tab.segment === "setup" && insideAgent ? pendingConnections : null,
          })),
        },
      ]
    : [];

  const groups: NavGroup[] = [
    ...agentGroup,
    { label: "Your account", items: CUSTOMER_ACCOUNT_ITEMS.map((item) => ({ ...item })) },
  ];

  return (
    <>
      <AnalyticsIdentity
        userId={session?.user?.id}
        // No group. PostHog's `teamId` is the BUILDER's group dimension -
        // "do teams with more than one agent retain better" - and a customer
        // belongs to as many teams as they have builders, so attaching one
        // here would either pick an arbitrary winner or file this person's
        // behaviour under somebody else's team.
        teamId={undefined}
        createdAt={
          session?.user?.createdAt ? new Date(session.user.createdAt).toISOString() : undefined
        }
      />
      <NavShell
        groups={groups}
        pathname={pathname}
        // Home is the account, always - the agent's own "home" is the Chat
        // row two lines below, and a logo that means different things on
        // different pages is a logo nobody clicks.
        homeHref="/dashboard"
        brand={
          <span className="min-w-0">
            <span className="block truncate font-sans text-sm font-bold leading-tight text-foreground">
              Your agents
            </span>
            <span className="mt-0.5 block truncate font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground">
              across every operator
            </span>
          </span>
        }
        aside={(close) => (
          <CustomerAgentSwitcher active={active} teams={teams} onNavigate={close} />
        )}
        topRight={
          // OUR MARK, ON THE PAGES THAT ARE OURS. Absent inside an agent, on
          // purpose: those pages belong to an operator's product and our
          // wordmark over them would claim a relationship with their customer
          // that the Terms disclaim in writing. What we get there is one line
          // under the composer - see `agent-chat.tsx`.
          insideAgent ? null : (
            <Link
              href="/"
              className="flex items-center gap-2 text-muted-foreground transition-colors hover:text-foreground"
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.2em]">Hosted on</span>
              <Image src="/logo.svg" alt="" width={16} height={16} className="dark:invert" />
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.2em]">
                Stranded
              </span>
            </Link>
          )
        }
        navAfter={
          active ? (
            // The public listing, from inside the thing it describes. Worth a
            // row because it is the page a customer sends to somebody else -
            // "this is the one I use" - and there is otherwise no way back to
            // it once you are a customer.
            <a
              href={agentListingHref(active.team, active.agent)}
              className="mt-6 flex items-center gap-3 border-l-2 border-transparent px-4 py-2.5 font-mono text-[11px] uppercase tracking-widest text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
              <span className="flex-1 truncate">Public page</span>
            </a>
          ) : null
        }
        email={session?.user?.email}
        onSignOut={onSignOut}
        hasAlert={pendingConnections > 0}
      >
        {/* Never gated on a data fetch. The navigation is useful immediately,
            and blanking the frame for the length of one request makes every
            in-app navigation feel like a full page load - so each page owns
            its own skeleton and this owns none. */}
        {children}
      </NavShell>
    </>
  );
}

/**
 * WHICH AGENT THE SIDEBAR IS ABOUT, directly under the brand, in the slot the
 * builder's `AgentSwitcher` occupies - and for the same reason that component
 * exists. Picking one is a control, not a destination; making it a
 * destination costs a click on every move between two agents and pushes the
 * thing somebody came to do one level further down.
 *
 * GROUPED BY OPERATOR, which is the one difference from the builder's. A
 * builder switches between agents inside one org; a customer's list spans
 * several operators at once, and two agents called "assistant" from two
 * different companies are only distinguishable by who runs them.
 *
 * Renders nothing at all when the customer has no agents: an empty picker is
 * a control that answers no question, and `/dashboard`'s own empty state
 * already says what to do about it.
 */
function CustomerAgentSwitcher({
  active,
  teams,
  onNavigate,
}: {
  active: CustomerAgentRef | null;
  teams: MyTeam[] | undefined;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const populated = (teams ?? []).filter((team) => team.agents.length > 0);
  const total = populated.reduce((n, team) => n + team.agents.length, 0);
  const activeTeam = active ? populated.find((t) => t.slug === active.team) : undefined;
  const activeAgent = active ? activeTeam?.agents.find((a) => a.name === active.agent) : undefined;

  if (!active || total === 0) return null;

  function go(team: string, agent: string) {
    setOpen(false);
    onNavigate?.();
    router.push(customerAgentHref(team, agent));
  }

  return (
    <div className="relative border-b border-border">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex w-full min-w-0 items-center gap-2 px-5 py-3 text-left transition-colors hover:bg-muted"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-sans text-sm font-bold leading-tight text-foreground">
            {activeAgent?.displayName ?? active.agent}
          </span>
          {/* Who runs this, on every page rather than only in the Terms. Our
              domain and our certificate are otherwise the only signal a
              customer has about whose software is answering them. */}
          <span className="mt-0.5 block truncate font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground">
            by {activeTeam?.name ?? active.team}
          </span>
        </span>
        {/* One agent is not a choice. The name and its operator still belong
            here - that is the sentence above - but a chevron promising a
            menu of one is a control that wastes a click to tell you so. */}
        {total > 1 && (
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
            aria-hidden
          />
        )}
      </button>

      {open && total > 1 && (
        <div
          role="menu"
          className="absolute left-0 right-0 top-full z-40 max-h-[60vh] overflow-y-auto border-b border-border bg-card shadow-lg"
        >
          {populated.map((team) => (
            <div key={team.slug}>
              <p className="border-b border-border bg-sunken px-5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
                {team.name}
              </p>
              {team.agents.map((a) => (
                <AgentRow
                  key={`${team.slug}/${a.name}`}
                  agent={a}
                  selected={active.team === team.slug && active.agent === a.name}
                  onSelect={() => go(team.slug, a.name)}
                />
              ))}
            </div>
          ))}
          <Link
            href="/directory"
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
            className="flex items-center gap-3 border-t border-border px-5 py-2.5 font-mono text-[11px] uppercase tracking-widest text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Store className="h-3.5 w-3.5 shrink-0" aria-hidden />
            Find more agents
          </Link>
        </div>
      )}
    </div>
  );
}

function AgentRow({
  agent,
  selected,
  onSelect,
}: {
  agent: MyAgent;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      className="flex w-full min-w-0 items-center gap-2 px-5 py-2 text-left transition-colors hover:bg-muted"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate font-sans text-[13px] font-semibold text-foreground">
          {agent.displayName}
        </span>
        {agent.suspended && (
          // Said plainly, with no reason attached - the operator's reason is
          // deliberately never carried to their customer.
          <span className="mt-0.5 block font-mono text-[10px] uppercase tracking-widest text-err">
            Unavailable
          </span>
        )}
      </span>
      {selected && <Check className="h-3.5 w-3.5 shrink-0 text-foreground" aria-hidden />}
    </button>
  );
}
