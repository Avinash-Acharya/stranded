import {
  Activity,
  CalendarClock,
  MessageSquare,
  Plug,
  Receipt,
  Store,
  type LucideIcon,
} from "lucide-react";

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
 * What this operator has granted this customer on this agent - the input to
 * `customerAgentTabs` below.
 *
 * Both fields come off the roster read (`/api/me/agents`), which already runs
 * on every dashboard page, so deciding the navigation costs no extra request.
 * Both are HINTS: the registry copies behind them can lag the real grants,
 * and every route they gate re-checks the real one. See `MyAgent`.
 */
export type CustomerAgentGrants = {
  /** The operator lets customers arm their own schedules (`end_user_schedules`). */
  schedules: boolean;
  /** The operator has declared at least one price tier (`metered`). */
  metered: boolean;
};

/**
 * Chat is first and therefore the default (see `customerAgentHref`), because
 * it is the only row here a customer came for. Everything else is something
 * they have to do BEFORE or read AFTER - and a dashboard that opens on the
 * setup for a thing rather than the thing is how the setup becomes the
 * product.
 *
 * THREE ROWS ARE UNCONDITIONAL AND TWO ARE NOT (17 Sep 2026), which is the
 * change this type exists for.
 *
 * The rule has not moved: a nav row leading to "your operator does not offer
 * this" is a disabled control worn as an upsell, and `end-user-schedules.tsx`
 * still refuses to draw one. What was wrong was the conclusion drawn from it.
 * Schedules lived in a section at the foot of Setup that rendered nothing
 * when the grant was off - correct - and rendered a form with no signpost
 * when it was on. So a builder who granted customer schedules saw NOTHING
 * change on the customer's side: no row, no badge, nothing above the fold on
 * any page. The feature shipped and stayed invisible.
 *
 * The honest version of the rule is that a row appears when the thing behind
 * it exists and is absent when it does not - which needs the grant at the
 * time the navigation is built, and is exactly what this function takes. A
 * customer whose operator offers neither sees the same four rows as before.
 *
 * Billing is conditional on the same principle. An agent with no declared
 * price has no balance, no tier to buy and nothing to renew, and a "Billing"
 * row on it is a bill nobody is sending.
 */
export function customerAgentTabs(grants: CustomerAgentGrants): CustomerAgentTab[] {
  return [
    { segment: "chat", label: "Chat", icon: MessageSquare },
    { segment: "setup", label: "Setup", icon: Plug },
    ...(grants.schedules
      ? [{ segment: "schedule", label: "Schedule", icon: CalendarClock }]
      : []),
    { segment: "activity", label: "Activity", icon: Activity },
    ...(grants.metered ? [{ segment: "billing", label: "Billing", icon: Receipt }] : []),
    { segment: "about", label: "About", icon: Store },
  ];
}

/** The rows every customer gets, whatever their operator granted. Used where
 *  the grants are not known yet - the shell's first paint, before the roster
 *  read lands - so the sidebar never appears and then re-orders itself. */
export const CUSTOMER_AGENT_TABS: CustomerAgentTab[] = customerAgentTabs({
  schedules: false,
  metered: false,
});

export const DEFAULT_CUSTOMER_TAB = "chat";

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
