"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { AnalyticsIdentity } from "@/components/app/analytics-provider";
import { NavShell, type NavGroup } from "@/components/app/nav-shell";
import { agentListingHref, customerAgentHref, customerAgentTabs } from "@/lib/customer-nav";
import { MY_AGENTS_QUERY_KEY, fetchMyAgents } from "@/lib/my-agents-client";

// ONE AGENT, FROM THE CUSTOMER'S SIDE, WITH ITS OWN NAVIGATION (17 Sep 2026).
//
// The third shell, and the last one - `NavShell` owns the frame, `AppShell`
// gates the builder's app, `EndUserShell` gates a customer's account, and this
// gates a customer inside ONE of somebody's agents. It is a sibling of
// `EndUserShell` rather than a prop on it for the same reason that file is a
// sibling of `AppShell`: the gates are the same (a session, nothing else), but
// everything about the navigation and the branding is different, and a shell
// whose two halves share only a sign-out button is two shells.
//
// WHAT IS DIFFERENT, AND WHY IT MATTERS MORE THAN IT SOUNDS:
//
//   - **The agent's name is over the sidebar, not ours.** One level up, at
//     `/dashboard`, the person is dealing with Stranded: their sign-in, their
//     operators, their editor endpoint. Here they are inside a product that
//     somebody else built and sells, and we are the substrate. Putting our
//     wordmark on it would claim a relationship with their customer that the
//     Terms disclaim in writing. What we get instead is one line under the
//     composer - see `agent-chat.tsx`.
//   - **Chat is the first row, and the landing tab.** What a customer came
//     for is the conversation; the accounts and the history exist to serve it.
//     A dashboard that opens on the setup for a thing rather than the thing is
//     how the setup becomes the product.
//   - **There is a way back up.** A customer of three operators is inside one
//     of them here, and the sidebar has no team switcher by design (see
//     `EndUserShell`) - so the route back to "all of them" is explicit,
//     directly under the agent's name where a switcher would have been.

export function CustomerAgentShell({
  team,
  agent,
  children,
  /** Accounts still waiting to be connected, badged on the Setup row. Passed
   *  in rather than fetched here: only the pages that already load connection
   *  state know it, and a shell that fetched it on every tab would wake this
   *  customer's instance Durable Object on every navigation - including the
   *  ones where they are only reading. */
  pendingConnections = 0,
}: {
  team: string;
  agent: string;
  children: ReactNode;
  pendingConnections?: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();

  const signedOut = !sessionPending && !session;
  useEffect(() => {
    if (signedOut) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [signedOut, router, pathname]);

  // The same query key, fetcher and cache every other dashboard page uses, so
  // mounting this on every tab costs nothing beyond the first - and the name
  // over the sidebar is the one the operator chose, not the internal id in the
  // URL. Runs while signed out too (and answers 401), which is harmless: the
  // redirect above is already in flight.
  const { data: teams } = useQuery({ queryKey: MY_AGENTS_QUERY_KEY, queryFn: fetchMyAgents });
  const teamRow = teams?.find((t) => t.slug === team);
  const agentRow = teamRow?.agents.find((a) => a.name === agent);

  async function onSignOut() {
    await authClient.signOut();
    router.push("/login");
  }

  // Nothing rather than one frame of somebody else's dashboard while the
  // redirect lands - same reasoning as the other two shells.
  if (sessionPending || signedOut) return null;

  // WHICH ROWS EXIST DEPENDS ON WHAT THE OPERATOR GRANTED (17 Sep 2026).
  //
  // Read off the roster query already mounted above, so a grant costs no
  // extra request. While that query is in flight `agentRow` is undefined and
  // both grants read false, which draws the four unconditional rows - the
  // conservative direction on purpose: a row that appears a moment late is a
  // sidebar settling, a row that appears and then vanishes is a feature
  // being taken away in front of somebody.
  const groups: NavGroup[] = [
    {
      label: null,
      items: customerAgentTabs({
        schedules: agentRow?.schedulesEnabled === true,
        metered: agentRow?.metered === true,
      }).map((tab) => ({
        href: customerAgentHref(team, agent, tab.segment),
        label: tab.label,
        icon: tab.icon,
        badge: tab.segment === "setup" ? pendingConnections : null,
      })),
    },
  ];

  return (
    <>
      <AnalyticsIdentity
        userId={session?.user?.id}
        // No group, for the reason `EndUserShell` gives: PostHog's `teamId` is
        // the BUILDER's dimension, and filing a customer's behaviour under the
        // operator they happen to be looking at would put one person's
        // sessions under as many teams as they buy from.
        teamId={undefined}
        createdAt={
          session?.user?.createdAt ? new Date(session.user.createdAt).toISOString() : undefined
        }
      />
      <NavShell
        groups={groups}
        pathname={pathname}
        // The logo links to the agent's own landing tab, not to /dashboard -
        // inside an agent, "home" is that agent. Up is the row below.
        homeHref={customerAgentHref(team, agent)}
        brand={
          <span className="min-w-0">
            <span className="block truncate font-sans text-sm font-bold leading-tight text-foreground">
              {agentRow?.displayName ?? agent}
            </span>
            {/* Who runs this, on every page rather than only in the Terms.
                Our domain and our certificate are otherwise the only signal a
                customer has about whose software is answering them. */}
            <span className="mt-0.5 block truncate font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground">
              by {teamRow?.name ?? team}
            </span>
          </span>
        }
        aside={(close) => (
          <div className="border-b border-border">
            <Link
              href="/dashboard"
              onClick={close}
              className="flex w-full items-center gap-2 px-5 py-2.5 font-mono text-[11px] uppercase tracking-widest text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ArrowLeft className="h-3 w-3 shrink-0" aria-hidden />
              <span className="truncate">All your agents</span>
            </Link>
          </div>
        )}
        navAfter={
          // The public listing, from inside the thing it describes. Worth a
          // row because it is the page a customer sends to somebody else -
          // "this is the one I use" - and there is otherwise no way to get
          // back to it once you are a customer.
          <a
            href={agentListingHref(team, agent)}
            className="mt-6 flex items-center gap-3 border-l-2 border-transparent px-4 py-2.5 font-mono text-[11px] uppercase tracking-widest text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
            <span className="flex-1 truncate">Public page</span>
          </a>
        }
        email={session?.user?.email}
        onSignOut={onSignOut}
        hasAlert={pendingConnections > 0}
      >
        {children}
      </NavShell>
    </>
  );
}
