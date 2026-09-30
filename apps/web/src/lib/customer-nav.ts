import {
  Activity,
  FolderOpen,
  LayoutGrid,
  MessageSquare,
  Plug,
  Receipt,
  Store,
  Terminal,
  UserCircle,
  Zap,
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
  /** The operator registered a Slack app for this agent AND switched on the
   *  customer install (`end_user_install` - both halves, see
   *  `TeamAgentRow.end_user_install`). */
  install: boolean;
  /** The operator lets customers arm their own inbound webhook
   *  (`end_user_webhooks`). */
  webhooks: boolean;
  /** The operator has declared at least one price tier (`metered`). */
  metered: boolean;
  /** The operator offers THIS agent over MCP (`end_user_mcp`), so there is a
   *  coding-agent setup worth showing. Per agent, not per operator: a builder
   *  can perfectly well offer one of five agents from the editor. */
  editor: boolean;
};

/**
 * WHERE THESE ROWS LIVE MOVED ON 21 SEP 2026, and nothing about WHICH of them
 * exist did. They were the customer sidebar; they are now the gear menu at the
 * top-right of the conversation (`agent-chat.tsx`) and the strip across the
 * top of the pages they navigate between (`customer-shell.tsx`). One function
 * still decides the set, read from two places instead of one, so a grant an
 * operator turns on appears in both or in neither.
 *
 * The reason for the move is the rail itself: a customer switches between
 * AGENTS constantly and opens an agent's plumbing twice - once to connect
 * their accounts, once when something expires - so the sidebar is the agent
 * list now and these are settings on the thing they are settings for.
 *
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
    // LABELLED "CONNECTIONS", ROUTED AT `setup` (18 Sep 2026). The page has
    // only ever been the list of accounts this agent signs in as you on -
    // "Setup" was a name for the job it did on day one, and it stopped being
    // the name of the thing the day schedules moved off it. The segment
    // stays: it is in every link already handed out, and a URL is a promise
    // in a way a label is not.
    { segment: "setup", label: "Connections", icon: Plug },
    // LABELLED "TRIGGERS", ROUTED AT `schedule` (22 Sep 2026), and the split
    // between the two is the same one `setup`/"Connections" already makes -
    // a URL is a promise in a way a label is not.
    //
    // WHY IT STOPPED BEING "SCHEDULE". A customer has two ways to make this
    // agent work without opening the chat window - a schedule they arm, and
    // their own Slack workspace - and each operator may offer either, both or
    // neither. They were in two unrelated places: schedules on a tab of their
    // own, the Slack install at the foot of Connections, where it sat
    // underneath an unbounded list of accounts with nothing naming what it
    // was. One is a page about time and the other about a workspace, but the
    // QUESTION is one question, which is what a tab is for.
    //
    // A THIRD HALF ON 22 SEP 2026: the customer's own inbound webhook, the
    // one way in whose other end is a machine rather than a person. Same
    // rule, same tab - "what makes this thing run on its own" is still one
    // question.
    //
    // Drawn when the operator offers ANY of them, and the page renders only
    // the halves they granted - so the rule is unchanged: never a row leading
    // to "your operator does not offer this".
    ...(grants.schedules || grants.install || grants.webhooks
      ? [{ segment: "schedule", label: "Triggers", icon: Zap }]
      : []),
    { segment: "activity", label: "Activity", icon: Activity },
    // Every customer's copy has storage the agent can write files into
    // (share-file.ts on the agent Worker), so this row is unconditional
    // (30 Sep 2026).
    { segment: "files", label: "Files", icon: FolderOpen },
    ...(grants.metered ? [{ segment: "billing", label: "Billing", icon: Receipt }] : []),
    // EDITOR ACCESS IS PER AGENT, so its page is too (18 Sep 2026). It used
    // to be one account-level page listing every operator, which is the same
    // mistake the account group as a whole was making: a customer asking
    // "how do I use THIS from Claude Code" was sent to a page about all of
    // them. Gated on the same grant that decides whether the endpoint would
    // return anything - see `CustomerAgentGrants.editor`.
    ...(grants.editor ? [{ segment: "developer", label: "Developer", icon: Terminal }] : []),
    { segment: "about", label: "About", icon: Store },
  ];
}

/** The rows every customer gets, whatever their operator granted. Used where
 *  the grants are not known yet - before the roster read lands - so a menu
 *  never appears and then re-orders itself. */
export const CUSTOMER_AGENT_TABS: CustomerAgentTab[] = customerAgentTabs({
  schedules: false,
  install: false,
  webhooks: false,
  metered: false,
  editor: false,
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

// ------------------------------------------------------------------
// WHAT IS LEFT OF THE ACCOUNT ROWS, AND WHY (18 Sep 2026, revised same day)
// ------------------------------------------------------------------
//
// FIRST ATTEMPT, and it was half right. The customer side had TWO sidebars
// that swapped each other out: `EndUserShell` drew the account rows and no
// agent, and opening an agent replaced the whole navigation with that
// agent's tabs and no way back except one "All your agents" link. So
// `/dashboard` was not a page anybody wanted, it was a TURNSTILE - the only
// route from one agent to another, or from an agent back to your own
// connected accounts, went through it. A page you are forced through on the
// way somewhere else feels redundant because it is: it is doing
// navigation's job.
//
// The fix was the builder's shape - `builderNavGroups` keeps the selected
// agent's tabs above the org-wide rows at all times - so the two groups were
// put on screen together: the agent's tabs, then All agents / All
// connections / All activity / Developer / Account.
//
// WHAT THAT GOT WRONG. The builder's org group works because its rows are
// DIFFERENT THINGS from the agent's: "Keys" is the model keys a whole org
// thinks with, "Org settings" is people and billing, "Approvals" is a queue.
// None of them is the agent row with a wider WHERE clause. The customer's
// were exactly that. "All activity" is the Activity tab summed over every
// agent; "All connections" is the Connections tab summed the same way. Two
// rows one word apart, one of them a superset of the other, seven rows into
// a nine-row sidebar - reported, correctly, as still redundant.
//
// A word of disambiguation fixes an AMBIGUITY. It does not fix a
// DUPLICATION, and this was the second.
//
// SO: one back-out row, at the top, above the agent's name, where it reads
// as the level above rather than as a sibling of the tabs. Everything else
// cross-agent moved onto the page that row leads to, which is what makes
// `/dashboard` a destination at last - "everything I use, everything I have
// connected, everything that has run, and who runs it" is a real question
// and a real page, and it is now the only thing standing at that level.
// Account goes to the FOOT of the sidebar, next to the email address and
// the sign-out button it belongs with.
//
// The routes did not move. `/dashboard/connections` in particular cannot:
// it is where the agent Worker's own OAuth callback lands a customer, and
// the Durable Object that configures that redirect does not know the team
// slug and so cannot build a per-agent URL.

export type CustomerAccountItem = { href: string; label: string; icon: LucideIcon };

/**
 * The brand slot at the top of the customer sidebar, above the agent list.
 *
 * Reads as the level the agents sit inside: all agents, then one of them.
 * The position is load-bearing - the same row underneath the list is a peer
 * of the agents rather than the thing that contains them. (Until 21 Sep 2026
 * what sat under it was one agent's tabs rather than every agent; the
 * argument for this slot did not change with them.)
 */
export const CUSTOMER_ALL_AGENTS: CustomerAccountItem = {
  href: "/dashboard",
  label: "All agents",
  icon: LayoutGrid,
};

/**
 * Pinned to the bottom of the sidebar, above the email address.
 *
 * One row, and it is the one that is genuinely not about any agent: who you
 * are signed in as, which operators hold a relationship with you, and how to
 * leave. Everything else that used to sit in this group was a per-agent page
 * with a wider scope and now lives on `/dashboard`.
 */
export const CUSTOMER_FOOTER_ITEMS: CustomerAccountItem[] = [
  { href: "/dashboard/account", label: "Account", icon: UserCircle },
];

/**
 * The cross-agent pages, for the body of `/dashboard` rather than the
 * sidebar.
 *
 * Each one answers a question that genuinely spans operators and that no
 * per-agent tab can: what does Stranded hold on my behalf in total, what has
 * run for me this week across all of them, which editors am I connected
 * from. Worth keeping, not worth a permanent row - somebody asks these
 * monthly, and they ask "what did this agent just do" constantly.
 */
export const CUSTOMER_EVERYTHING_LINKS: Array<CustomerAccountItem & { blurb: string }> = [
  {
    href: "/dashboard/connections",
    label: "All connections",
    icon: Plug,
    blurb: "Every account you have connected, across every agent — and how to take one back.",
  },
  {
    href: "/dashboard/activity",
    label: "All activity",
    icon: Activity,
    blurb: "Every run any of your agents has made for you, newest first, with what it cost.",
  },
  {
    href: "/dashboard/developer",
    label: "Editor access",
    icon: Terminal,
    blurb: "Every operator you can reach from Claude Code, Cursor or anything else that speaks MCP.",
  },
  // THE ONE CROSS-AGENT PAGE THAT IS NOT A WIDER `WHERE` CLAUSE (22 Sep
  // 2026). The other three are a per-agent tab with the scope opened up; this
  // asks a question no per-agent tab can, because the whole point of it is
  // the comparison - which of my operators charges what, and which date falls
  // due next. A customer of four builders has four processors, four receipts
  // and four cancel buttons, and the one thing Stranded can honestly offer
  // them is the calendar.
  {
    href: "/dashboard/subscriptions",
    label: "Your plans",
    icon: Receipt,
    blurb: "Every agent you pay for, what it costs, and when the period you paid for runs out.",
  },
];

/** One agent a customer actually uses, as the sidebar needs to name it. */
export type CustomerAgentRef = { team: string; agent: string };

/** Where the sticky selection is kept. Same mechanism and the same reasoning
 *  as the builder's `ACTIVE_AGENT_STORAGE_KEY`, under its own key because the
 *  two namespaces are different: a builder's value is a bare agent name
 *  inside their active org, a customer's has to carry the operator too. */
export const ACTIVE_CUSTOMER_AGENT_STORAGE_KEY = "stranded:customer-agent";

function sameRef(a: CustomerAgentRef, b: CustomerAgentRef): boolean {
  return a.team === b.team && a.agent === b.agent;
}

/**
 * Which agent the customer sidebar is about, INCLUDING on a page that is not
 * about an agent at all - the mirror of `resolveActiveAgent`, with one extra
 * rule the builder side does not need.
 *
 * The path always wins: a deep link, a refresh and the back button have to
 * agree with the page being rendered. Failing that, the last selection is
 * used, validated against the roster first - a remembered agent can have been
 * deleted, unpublished, or belong to somebody else entirely on a shared
 * machine, and `live` is null while that roster is still loading, where the
 * hint is trusted provisionally rather than letting the sidebar rebuild
 * itself half a second after every navigation.
 *
 * THE EXTRA RULE IS THE FALLBACK. A builder's is their primary agent, which
 * always exists. A customer has no primary and may have no agents at all, so
 * theirs is "the one you used most recently", and null is a real answer -
 * somebody who has never opened an agent gets the account rows alone, which
 * is the correct sidebar for a dashboard with nothing in it.
 */
export function resolveActiveCustomerAgent(input: {
  pathAgent: CustomerAgentRef | null;
  remembered: CustomerAgentRef | null;
  /** Every agent this customer can reach, or null while the roster loads. */
  live: readonly CustomerAgentRef[] | null;
  /** Used when nothing is remembered: the most recently used agent. */
  fallback: CustomerAgentRef | null;
}): CustomerAgentRef | null {
  if (input.pathAgent) return input.pathAgent;
  if (input.remembered) {
    if (input.live === null) return input.remembered;
    if (input.live.some((ref) => sameRef(ref, input.remembered!))) return input.remembered;
  }
  if (input.live === null) return null;
  return input.fallback;
}
