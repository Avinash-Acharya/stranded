import {
  Activity,
  BookOpen,
  CalendarClock,
  MessageSquare,
  Plug,
  SlidersHorizontal,
  Store,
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
  try {
    return decodeURIComponent(match[1]);
  } catch {
    // A malformed escape in the URL is not worth throwing over in a nav
    // component; the raw segment is still the best available answer.
    return match[1];
  }
}
