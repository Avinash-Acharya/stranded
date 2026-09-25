import {
  Activity,
  BookOpen,
  CalendarClock,
  MessageSquare,
  Plug,
  Receipt,
  SlidersHorizontal,
  Store,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";

// THE BUILDER'S NAVIGATION IS NOW AGENT-SCOPED (15 Sep 2026).
//
// What this replaces: one route, `/agents/[name]`, that had grown to eleven
// stacked cards - settings, analytics, knowledge, listing, tasks, three
// trigger kinds, vendor connections, prompt footprint - plus a
// table-of-contents component invented specifically to make that page
// navigable. A table of contents inside a page is the symptom; eleven
// unrelated jobs sharing one route is the disease. The `/agents` LIST page is
// gone entirely for the same reason: with an agent picker in the sidebar, a
// page whose only job was "choose an agent" is a click in the way.
//
// So the sidebar now reads top-down as: which ORG, which AGENT, then what
// about that agent. Every route below is a real page with its own URL, which
// is also what makes "send me a link to the schedule for the triage agent"
// a thing that can be done.
//
// One list, exported, because three things have to agree about it and did not
// when each held its own copy: the sidebar, the redirect that turns a bare
// `/agents/<name>` into a real page, and the guard that decides whether a
// path is agent-scoped at all.

export type AgentTab = {
  /** Path segment under `/agents/<name>/`. */
  segment: string;
  label: string;
  icon: LucideIcon;
};

/**
 * Settings is first and therefore the default - see `agentTabHref`. It is
 * where a builder lands from the agent picker, and the only tab that is
 * meaningful for an agent that has nothing else set up yet.
 */
export const AGENT_TABS: AgentTab[] = [
  { segment: "settings", label: "Settings", icon: SlidersHorizontal },
  { segment: "knowledge", label: "Knowledge", icon: BookOpen },
  { segment: "schedule", label: "Schedule", icon: CalendarClock },
  { segment: "triggers", label: "Triggers", icon: Zap },
  { segment: "connections", label: "Connections", icon: Plug },
  { segment: "listing", label: "Listing", icon: Store },
  { segment: "pricing", label: "Pricing", icon: Receipt },
  { segment: "customers", label: "Customers", icon: Users },
  { segment: "analytics", label: "Analytics", icon: Activity },
];

export const DEFAULT_AGENT_TAB = AGENT_TABS[0]!.segment;

export function agentTabHref(agentName: string, segment: string = DEFAULT_AGENT_TAB): string {
  return `/agents/${encodeURIComponent(agentName)}/${segment}`;
}

/**
 * Chat is a nav row in the same group but not an `AgentTab`, because it is
 * not a page under `/agents/<name>/` - it is `/chat?agent=<name>`, a route
 * that predates this and whose agent lives in a query parameter rather than
 * the path. Kept as its own export rather than forced into the tab list so
 * nothing has to special-case a "tab" whose href is built differently.
 */
export const AGENT_CHAT_ICON = MessageSquare;

export function agentChatHref(agentName: string): string {
  return `/chat?agent=${encodeURIComponent(agentName)}`;
}

/**
 * The agent a path is about, or null if the path is not agent-scoped.
 *
 * Used by the shell to decide which agent the picker should show as
 * selected. Reads the path rather than component state so a deep link, a
 * refresh and a back-button navigation all agree - state would make the
 * sidebar and the page disagree the moment someone used the browser's own
 * navigation, which is exactly when a wrong answer is most confusing.
 */
export function agentFromPathname(pathname: string): string | null {
  const match = /^\/agents\/([^/]+)/.exec(pathname);
  if (!match?.[1]) return null;
  // `/agents/new` is the create page, not an agent called "new" - read as one,
  // it drew "new is not live" over the form (25 Sep 2026). An agent that IS
  // named new still has its tabs, `/agents/new/<tab>`.
  if (/^\/agents\/new\/?$/.test(pathname)) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    // A malformed escape in the URL is not worth throwing over in a nav
    // component; the raw segment is still the best available answer.
    return match[1];
  }
}

/** Where the last-selected agent is remembered between org-wide pages. Per
 *  browser, not per session, and never authoritative - see
 *  `resolveActiveAgent`. */
export const ACTIVE_AGENT_STORAGE_KEY = "stranded:active-agent";

/**
 * Which agent the sidebar is about, INCLUDING on a page that is not about an
 * agent at all.
 *
 * The first version of the agent-scoped nav read the path and nothing else,
 * on the reasoning that a deep link, a refresh and the back button must all
 * agree with the page being rendered. That part is still true and is why
 * `pathAgent` wins outright here. What it got wrong is what to do when the
 * path says nothing: it showed no agent, so opening Overview, Activity, Chat,
 * Keys or Org settings emptied the picker and took all seven agent rows out
 * of the sidebar. Going to look at the org's activity should not cost you
 * your place - and the way back was to reopen the picker and choose the agent
 * you already had chosen.
 *
 * So selection is sticky, with the path always able to override it. The
 * remembered name is a hint, never a fact: it is validated against the team's
 * live agents before it is used, because the agent it names can be deleted,
 * renamed out from under it, or belong to a different org entirely on a
 * shared machine. `liveAgentNames` is null while that list is still loading,
 * and the hint is trusted provisionally then - it is nearly always right, and
 * the alternative is a sidebar that rebuilds itself half a second after every
 * navigation.
 */
export function resolveActiveAgent(input: {
  /** From the path (or, for `/chat`, the page's own resolved agent). */
  pathAgent: string | null;
  /** What was last selected, from storage. */
  remembered: string | null;
  /** This team's agents, or null while the list is loading. */
  liveAgentNames: readonly string[] | null;
  /** Where to land when nothing is remembered: the primary agent. */
  primaryAgent: string | null;
}): string | null {
  if (input.pathAgent) return input.pathAgent;
  if (input.remembered) {
    if (input.liveAgentNames === null) return input.remembered;
    if (input.liveAgentNames.includes(input.remembered)) return input.remembered;
  }
  // Nothing remembered, or what was remembered is gone. A builder's primary
  // is the best guess left, and it is also the right first answer for
  // somebody who has never picked one.
  if (input.liveAgentNames === null) return null;
  return input.primaryAgent;
}
