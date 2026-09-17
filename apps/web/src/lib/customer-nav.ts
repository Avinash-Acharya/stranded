import { Activity, MessageSquare, Plug, Store, type LucideIcon } from "lucide-react";

// THE CUSTOMER'S NAVIGATION IS AGENT-SCOPED TOO (17 Sep 2026) - the mirror of
// `agent-nav.ts`, and it exists for the same reason that file does.
//
// What this replaces: one route, `/dashboard/a/<team>/<agent>`, that stacked a
// customer's connected accounts, their schedules and their run history onto a
// single page, with the conversation itself living somewhere else entirely -
// on the public `/<team>/<agent>` URL, which is now that agent's LISTING.
//
// Two things were wrong with that. The conversation is the product and it was
// the one thing not in the dashboard; and a page that scrolls through three
// unrelated jobs is the same disease the builder's eleven-card agent page had,
// solved there by splitting it into tabs. A customer manages an agent the way
// a builder manages one - so it reads the same way, with the agent's own name
// over the sidebar instead of ours.
//
// One list, exported, because three things have to agree about it: the
// sidebar, the redirect that turns a bare `/dashboard/a/<team>/<agent>` into a
// real page, and every link that sends somebody to an agent.

export type CustomerAgentTab = {
  /** Path segment under `/dashboard/a/<team>/<agent>/`. */
  segment: string;
  label: string;
  icon: LucideIcon;
};

/**
 * Chat is first and therefore the default (see `customerAgentHref`), because
 * it is the only row here a customer came for. Everything else on this list is
 * something they have to do BEFORE or read AFTER - and a dashboard that opens
 * on the setup for a thing rather than the thing is how the setup becomes the
 * product.
 *
 * NO "SCHEDULE" ROW, deliberately. A customer's own schedules are a grant the
 * operator may not have given (`end_user_schedules`), and a nav row leading to
 * "your operator does not offer this" is exactly the disabled-control-as-
 * upsell that `end-user-schedules.tsx` refuses to draw. They live on Setup,
 * under the accounts they need in order to be worth anything.
 */
export const CUSTOMER_AGENT_TABS: CustomerAgentTab[] = [
  { segment: "chat", label: "Chat", icon: MessageSquare },
  { segment: "setup", label: "Setup", icon: Plug },
  { segment: "activity", label: "Activity", icon: Activity },
  { segment: "about", label: "About", icon: Store },
];

export const DEFAULT_CUSTOMER_TAB = CUSTOMER_AGENT_TABS[0]!.segment;

export function customerAgentHref(
  teamSlug: string,
  agentName: string,
  segment: string = DEFAULT_CUSTOMER_TAB,
): string {
  return `/dashboard/a/${encodeURIComponent(teamSlug)}/${encodeURIComponent(agentName)}/${segment}`;
}

/**
 * An agent's public listing - the page a stranger meets it on, and the same
 * URL a builder hands out. It is `/<team>/<agent>`: the shortest address in
 * the product, which is why it belongs to the thing being sold rather than to
 * a signed-in surface.
 */
export function agentListingHref(teamSlug: string, agentName: string): string {
  return `/${encodeURIComponent(teamSlug)}/${encodeURIComponent(agentName)}`;
}

/** The `{team, agent}` a customer-dashboard path is about, or null. Reads the
 *  path rather than component state so a deep link, a refresh and the back
 *  button all agree - the same rule `agentFromPathname` follows. */
export function customerAgentFromPathname(
  pathname: string,
): { team: string; agent: string; tab: string | null } | null {
  const segments = pathname.split("?")[0]!.split("/").filter(Boolean);
  if (segments[0] !== "dashboard" || segments[1] !== "a") return null;
  const [team, agent, tab] = [segments[2], segments[3], segments[4]];
  if (!team || !agent) return null;
  try {
    return {
      team: decodeURIComponent(team),
      agent: decodeURIComponent(agent),
      tab: tab ?? null,
    };
  } catch {
    // A malformed escape must not take the sidebar down with it - same
    // fail-soft `agentFromPathname` makes, for the same reason.
    return null;
  }
}
