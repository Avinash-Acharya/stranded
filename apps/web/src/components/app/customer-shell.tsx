"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Store } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { AnalyticsIdentity } from "@/components/app/analytics-provider";
import { NavLinks, NavShell, type NavGroup } from "@/components/app/nav-shell";
import {
  ACTIVE_CUSTOMER_AGENT_STORAGE_KEY,
  CUSTOMER_ALL_AGENTS,
  CUSTOMER_FOOTER_ITEMS,
  DEFAULT_CUSTOMER_TAB,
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
import { agentSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { cn } from "@/lib/utils";
import { DIRECTORY_LINKED } from "@/lib/features";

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
// tabs, always present, and the selection sticky so a trip to another page
// does not clear it.
//
// REVISED THE SAME DAY, after the first version put "All agents", "All
// connections", "All activity", "Developer" and "Account" in a group BELOW
// the tabs and got the same report back: still redundant. It was. The
// builder's org group survives next to the agent group because its rows are
// different things - keys, people, an approvals queue. The customer's were
// the agent's own rows with a wider WHERE clause, so a nine-row sidebar was
// carrying three pairs one word apart. `lib/customer-nav.ts` has the full
// account.
//
// What is left: ONE back-out row above the agent name ("All agents", which
// reads as the level above rather than as a seventh tab), the tabs, and
// Account pinned to the foot of the sidebar next to the email address. The
// cross-agent pages moved into the body of `/dashboard`, which is what
// finally makes that page a destination rather than the turnstile it was.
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
  // Which of the agent's own pages this is, for the strip above the content.
  // Read off the path rather than passed in, for the same reason `pathAgent`
  // is: a deep link, a refresh and the back button all have to agree.
  const currentTab = customerAgentFromPathname(pathname)?.tab ?? null;

  async function onSignOut() {
    await authClient.signOut();
    router.push("/login");
  }

  // Nothing rather than one frame of somebody's dashboard while the redirect
  // lands - same reasoning as the builder shell's own early return.
  if (sessionPending || signedOut) return null;

  // NO TAB ROWS IN THIS SIDEBAR ANY MORE (21 Sep 2026). The rail is the
  // AGENT LIST now - every agent this person bought, from every operator,
  // lined up the way a messaging app lines up conversations, because that is
  // what a customer actually switches between. An agent's own rows
  // (Connections, Schedule, Activity, Billing, Developer, About) are settings
  // for a thing, not destinations beside it, so they moved behind the gear in
  // the chat's own header and onto the strip at the top of each of those
  // pages. `customerAgentTabs` still decides which of them exist; it is read
  // in two places now instead of one.
  //
  // WHAT THIS FIXES: a customer who bought three agents had one of them in a
  // dropdown they had to open, and six rows of that agent's plumbing on
  // permanent display underneath. The plumbing is what a customer touches
  // twice - once at setup, once when a card expires - and the agents are what
  // they touch daily. The rail now spends its space in that proportion.
  const groups: NavGroup[] = [];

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
        bleed={insideAgent && currentTab === DEFAULT_CUSTOMER_TAB}
        pathname={pathname}
        // Home is the account, always - the agent's own "home" is the Chat
        // row two lines below, and a logo that means different things on
        // different pages is a logo nobody clicks.
        homeHref="/dashboard"
        brand={<CustomerAllAgentsBrand teams={teams} here={pathname === "/dashboard"} />}

        // Only inside an agent. On the account-level pages the crumb would be
        // an agent this page is not about - the selection is sticky, so there
        // is almost always one resolved even on /dashboard/account.
        contextLabel={insideAgent ? (agentRow?.displayName ?? active?.agent) : undefined}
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
              <span className="text-[12px]">Hosted on</span>
              <Image src="/logo.svg" alt="" width={16} height={16} className="dark:invert" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.05em]">
                Stranded
              </span>
            </Link>
          )
        }
        navAfter={
          <CustomerAgentList
            active={active}
            teams={teams}
            listingHref={active ? agentListingHref(active.team, active.agent) : null}
          />
        }
        navFooter={
          // Next to the email address it is about, rather than a row in a
          // list of destinations. Who you are signed in as, which operators
          // hold a relationship with you, and how to close it.
          <NavLinks
            groups={[{ label: null, items: CUSTOMER_FOOTER_ITEMS.map((item) => ({ ...item })) }]}
            pathname={pathname}
          />
        }
        email={session?.user?.email}
        onSignOut={onSignOut}
        hasAlert={pendingConnections > 0}
      >
        {/* THE AGENT'S OWN ROWS, WHERE THEY BELONG (21 Sep 2026): at the top
            of the pages they navigate between, rather than in the rail beside
            the agent list. Drawn only on those pages - the chat carries the
            same list behind the gear in its own header, which is where
            somebody looks for the settings of the thing they are talking
            to. */}
        {insideAgent && active && currentTab !== null && currentTab !== DEFAULT_CUSTOMER_TAB && (
          <CustomerAgentTabStrip
            team={active.team}
            agent={active.agent}
            current={currentTab}
            grants={{
              schedules: agentRow?.schedulesEnabled === true,
              install: agentRow?.installEnabled === true,
              webhooks: agentRow?.webhooksEnabled === true,
              metered: agentRow?.metered === true,
              editor: agentRow?.mcpEnabled === true,
            }}
            pendingConnections={pendingConnections}
          />
        )}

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
 * THE ONE THING ABOVE THE AGENT'S NAME, and the only cross-agent destination
 * left in this sidebar (18 Sep 2026).
 *
 * WHY IT IS THE BRAND SLOT RATHER THAN A ROW. It was drafted as a nav row
 * directly above the switcher, which is where it belongs - and that put TWO
 * controls pointing at `/dashboard` one on top of the other, because the
 * top-left slot is already a link to `homeHref` and `homeHref` is
 * `/dashboard`. Adding a row to fix a duplication while creating a
 * duplication is not a fix. So the slot that already goes there is labelled
 * with what is on the other side of it, and there is one control.
 *
 * Position is the whole meaning of it. Below the tabs - where the account
 * group used to be - it is a peer of them and reads as "another thing about
 * this agent". Above the agent's own name it reads as the level the agent
 * sits inside, which is what it is. That is not cosmetic: it is the
 * difference between this sidebar having one scope and having two that
 * compete.
 *
 * IT ALSO KEEPS THE WORDMARK RULE (17 Sep 2026) intact, and more plainly
 * than the line it replaces. The top-left slot must never carry OUR mark
 * over somebody else's agent, because the Terms disclaim exactly that
 * relationship. "All agents", with this person's own counts, is a statement
 * about their account and not a Stranded byline. Our mark stays where it was
 * put: `topRight` on the account pages, and one line under the composer
 * inside an agent.
 *
 * The second line carries the counts because they are the reason to press
 * it. One agent from one operator and there is nothing on the other side;
 * four from two and this is how you reach the other three without going
 * through a page first, which is the whole complaint `/dashboard` collected.
 */
function CustomerAllAgentsBrand({
  teams,
  here,
}: {
  teams: MyTeam[] | undefined;
  /** Standing on `/dashboard` already. The brand slot has no active state of
   *  its own in `NavShell`, so the one signal it can give is the label. */
  here: boolean;
}) {
  const Icon = CUSTOMER_ALL_AGENTS.icon;
  const operators = (teams ?? []).filter((t) => t.agents.length > 0);
  const agents = operators.reduce((n, t) => n + t.agents.length, 0);
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Icon
        className={cn("h-4 w-4 shrink-0", here ? "text-foreground" : "text-muted-foreground")}
        aria-hidden
      />
      <span className="min-w-0">
        <span className="block truncate font-sans text-sm font-bold leading-tight text-foreground">
          {CUSTOMER_ALL_AGENTS.label}
        </span>
        {/* Nothing rather than "0 agents" while the roster loads - a count
            that starts wrong and corrects itself is worse than a line that
            arrives a moment late. */}
        <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">
          {teams === undefined
            ? "your dashboard"
            : agents === 0
              ? "nothing yet"
              : `${agents} agent${agents === 1 ? "" : "s"} · ${operators.length} operator${
                  operators.length === 1 ? "" : "s"
                }`}
        </span>
      </span>
    </span>
  );
}

/**
 * EVERY AGENT THIS PERSON USES, LINED UP (21 Sep 2026) - the rail itself,
 * replacing the dropdown that used to name one of them.
 *
 * WHY A LIST AND NOT A PICKER. A picker is right when switching is rare and
 * the rows underneath it are what you came for. On the customer side the
 * opposite is true: the rows underneath were the selected agent's plumbing,
 * and what somebody came to do is talk to one of three or four agents. A list
 * makes the switch free, shows without a click how many agents this person
 * holds, and is the shape everybody already reads as "conversations" - which
 * is what these are.
 *
 * GROUPED BY OPERATOR, which is the one thing the builder's own rail never
 * needs: a customer's agents span several companies at once, and two agents
 * called "assistant" from two different operators are distinguishable only by
 * who runs them. One operator draws no heading - a group label over a group
 * of one is furniture.
 *
 * Every row is a LINK to that agent's chat, not a control: the chat is what
 * picking an agent means, and a link is what middle-click, back and "open in
 * a new tab" all work on.
 */
function CustomerAgentList({
  active,
  teams,
  /** The active agent's public listing, if there is one. At the foot of the
   *  list because it is the page a customer sends to somebody else - "this is
   *  the one I use" - and there is otherwise no way back to it once you are a
   *  customer. */
  listingHref,
}: {
  active: CustomerAgentRef | null;
  teams: MyTeam[] | undefined;
  listingHref: string | null;
}) {
  const populated = (teams ?? []).filter((team) => team.agents.length > 0);
  const many = populated.length > 1;

  return (
    <div className="mt-1">
      <p className="mb-1 px-5 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
        Your agents
      </p>

      {populated.map((team) => (
        <div key={team.slug} className={many ? "mt-2" : undefined}>
          {many && (
            <p className="mb-0.5 px-5 text-[11px] text-muted-foreground">{team.name}</p>
          )}
          {team.agents.map((a) => (
            <CustomerAgentListRow
              key={`${team.slug}/${a.name}`}
              teamSlug={team.slug}
              agent={a}
              selected={active?.team === team.slug && active?.agent === a.name}
            />
          ))}
        </div>
      ))}

      {DIRECTORY_LINKED && (
        <Link
          href="/directory"
          className="mx-2.5 mt-3 flex items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Store className="h-4 w-4 shrink-0" aria-hidden />
          <span className="flex-1 truncate">Find more agents</span>
        </Link>
      )}

      {listingHref && (
        <a
          href={listingHref}
          className="mx-2.5 flex items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
          <span className="flex-1 truncate">Public page</span>
        </a>
      )}
    </div>
  );
}

/** One agent in the rail. Same raised-card active state every other nav row
 *  in the product uses (`NavLinks`), so the customer rail and the builder
 *  rail cannot drift apart on the one thing they both draw. */
function CustomerAgentListRow({
  teamSlug,
  agent,
  selected,
}: {
  teamSlug: string;
  agent: MyAgent;
  selected: boolean;
}) {
  return (
    <Link
      href={customerAgentHref(teamSlug, agent.name)}
      aria-current={selected ? "page" : undefined}
      className={cn(
        "mx-2.5 flex min-w-0 items-center gap-2.5 rounded-sm px-2 py-1.5 transition-colors",
        selected
          ? "bg-card text-foreground shadow-raise ring-1 ring-border"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <LiveBlobatar seed={agentSeed(teamSlug, agent.name)} size={32} />
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block truncate text-[13px] leading-tight",
            selected ? "font-semibold text-foreground" : "font-medium",
          )}
        >
          {agent.displayName}
        </span>
        {agent.suspended && (
          // Said plainly, with no reason attached - the operator's reason is
          // deliberately never carried to their customer.
          <span className="mt-0.5 block text-[11px] leading-tight text-err">Unavailable</span>
        )}
      </span>
    </Link>
  );
}

/**
 * THE AGENT'S OWN PAGES, as a strip at the top of them (21 Sep 2026).
 *
 * These used to be sidebar rows. They are settings for one agent rather than
 * places beside it, and a customer opens them twice - once when they connect
 * their accounts, once when something expires - so a permanent six-row
 * presence in the rail was the product showing its plumbing to the one person
 * who did not ask to see it.
 *
 * Chat is the first chip and reads as the way back, because it is: these
 * pages hang off the conversation, and the conversation is what was bought.
 *
 * The same `customerAgentTabs` the gear in the chat header reads, so a grant
 * an operator turns on appears in both places or in neither.
 */
function CustomerAgentTabStrip({
  team,
  agent,
  current,
  grants,
  pendingConnections,
}: {
  team: string;
  agent: string;
  current: string;
  grants: {
    schedules: boolean;
    install: boolean;
    webhooks: boolean;
    metered: boolean;
    editor: boolean;
  };
  pendingConnections: number;
}) {
  const tabs = customerAgentTabs(grants);
  return (
    <nav
      aria-label="Agent settings"
      className="mb-6 flex flex-wrap items-center gap-1.5 border-b border-border pb-3"
    >
      {tabs.map((tab) => {
        const here = tab.segment === current;
        const Icon = tab.icon;
        const badge = tab.segment === "setup" ? pendingConnections : 0;
        return (
          <Link
            key={tab.segment}
            href={customerAgentHref(team, agent, tab.segment)}
            aria-current={here ? "page" : undefined}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors",
              here
                ? "bg-card text-foreground shadow-raise ring-1 ring-border"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {tab.label}
            {badge > 0 && (
              <span className="ml-0.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold tabular-nums text-white">
                {badge > 9 ? "9+" : badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
