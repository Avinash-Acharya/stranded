"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { Bot, Activity, Plug, Terminal, UserCircle } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { AnalyticsIdentity } from "@/components/app/analytics-provider";
import { NavShell, type NavGroup } from "@/components/app/nav-shell";

// THE PER-CUSTOMER DASHBOARD'S SHELL (pivot doc §1/§3, 15 Sep 2026).
//
// Same frame as the builder's app (`NavShell`), different navigation and
// almost none of the same gates - which is the whole reason it is a second
// component rather than a prop on `AppShell`. Walking the builder shell's own
// gates one at a time and asking what each means for a customer:
//
//   - **Active organization.** `AppShell` redirects to `/org` when a session
//     has no active team. A customer HAS no team - that is what being a
//     customer is - so the same check would bounce every one of them into a
//     "create a team" screen for a product they did not come here to build on.
//   - **Setup gate.** `/onboarding` asks for a model key and a first agent.
//     Neither is a customer's to provide; the builder's key is what runs their
//     agent (BYOK), which is the whole arrangement.
//   - **Username gate.** A per-team display handle for a `member` row. A
//     customer has no `member` row and never will (pivot doc §7, and the
//     reason `plan.ts`'s people-per-team cap cannot count them).
//   - **Approvals poll.** Gates a team MEMBER's `run_agent` call behind an
//     owner/admin decision. There is no such relationship here.
//
// What is left is the one gate every signed-in surface needs - no session,
// go to `/login` and come back here afterwards - and nothing else. A person
// with no `end_user` rows is not an error state to gate on; it is an empty
// dashboard, and `/dashboard` renders it as one with a route out.
//
// NO TEAM SWITCHER either, deliberately. A builder switches between teams they
// own, and one is active at a time; a customer is a customer of all their
// builders simultaneously, so the dashboard shows every one of them at once
// and the concept of a "current" team never arises.

const NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    items: [
      { href: "/dashboard", label: "Your agents", icon: Bot },
      { href: "/dashboard/connections", label: "Connections", icon: Plug },
      { href: "/dashboard/activity", label: "Activity", icon: Activity },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/dashboard/developer", label: "Developer", icon: Terminal },
      { href: "/dashboard/account", label: "Account", icon: UserCircle },
    ],
  },
];

export function EndUserShell({
  children,
  /** Accounts still waiting to be connected, badged on the Connections row.
   *  Passed in rather than fetched here: only the pages that already load
   *  connection state know it, and a shell that fetched it on every page would
   *  wake one Durable Object per agent per navigation. */
  pendingConnections = 0,
}: {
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

  async function onSignOut() {
    await authClient.signOut();
    router.push("/login");
  }

  // Nothing rather than one frame of an empty dashboard while the redirect
  // lands - same reasoning as the builder shell's own early return.
  if (sessionPending || signedOut) return null;

  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.map((item) =>
      item.href === "/dashboard/connections" ? { ...item, badge: pendingConnections } : item,
    ),
  }));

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
        homeHref="/dashboard"
        // WHOSE NAME IS OVER THIS SIDEBAR (17 Sep 2026). Not ours, and not any
        // one operator's: at this level the person is looking at a list of
        // relationships with several builders, and the only honest label for
        // that is their own account. Our mark moves to `topRight` - present,
        // because this surface really is ours, and demoted out of the slot an
        // agent's own name takes one level down (`CustomerAgentShell`).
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
        topRight={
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
