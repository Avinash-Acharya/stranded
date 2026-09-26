/**
 * WHAT AN AGENT ACTUALLY HOLDS, said out loud (21 Sep 2026).
 *
 * The trust doc's §5 control, and the reason it is machine-generated rather
 * than written by the builder: the published instructions are the builder's
 * CLAIM about what the agent does, and this is the TRUTH about what it can
 * reach. Either one alone is weak. A builder can write a reassuring prompt;
 * they cannot write their way out of a connection list derived from the rows
 * their agent actually runs on.
 *
 * THE FIELD THAT MATTERS MOST IS `origin`, and it is the whole reason this
 * module exists rather than a list of vendor labels. Two agents can look
 * identical in the UI and differ completely on who holds the customer's
 * provider token:
 *
 *   "platform"  a vendor Stranded listed. The host is the vendor's own, the
 *               sign-in is between the customer and that vendor, and the
 *               token never reaches the builder.
 *   "operator"  a server the builder pasted the URL of. Stranded neither
 *               runs it nor vets it. The customer's sign-in happens with
 *               THAT server, which means the builder may hold a live grant
 *               to the customer's account - indefinitely, invisibly, and
 *               unaffected by disconnecting at Stranded.
 *
 * The second is a flag a customer can act on. The first is not. Nothing else
 * in the product distinguishes them, which is what made the disclosure the
 * control rather than a nicety.
 *
 * PURE, AND THAT IS DELIBERATE. This runs against rows fetched elsewhere so
 * the classification - the one part a mistake in is a safety claim rather
 * than a display bug - is testable without standing up a Durable Object. Same
 * argument `vendor-url.ts` makes about a security boundary that happened to
 * be written inline.
 */

export type ConnectionOrigin = "platform" | "operator";

export interface DisclosedConnection {
  id: string;
  label: string;
  /** Hostname only. A path can carry a token; a host cannot, and the host is
   *  the whole question anyway - who is on the other end. */
  host: string;
  origin: ConnectionOrigin;
  /** How a customer reaches it: their own sign-in, the operator's key, or
   *  nothing at all. Absent when the server is unknown - the listing then
   *  keeps its cautious "you sign in" line. */
  auth?: "oauth" | "token" | "none";
}

export interface DisclosedSchedule {
  name: string;
  /** The Think DSL string as written. Shown rather than prettified because a
   *  wrong rendering of "when does this run" is worse than a terse one. */
  schedule: string;
  timezone: string;
}

export interface AgentDisclosure {
  /** Named connections, platform ones first - the list a reader scans for the
   *  operator-run row. */
  connections: DisclosedConnection[];
  /** Built-in tool ids the builder switched on. */
  tools: string[];
  schedules: DisclosedSchedule[];
  /** Which of the seven triggers can start a run on this agent. */
  triggers: string[];
  browserAccess: "off" | "read" | "drive";
  /** Hosts the agent may open, when the builder has declared any. Empty means
   *  it can open anything - which the listing says in those words rather than
   *  by showing an empty list. */
  egressHosts: string[];
  sandbox: boolean;
}

/** A catalog entry or a pasted row, reduced to what disclosure needs. */
export interface KnownServer {
  id: string;
  label: string;
  url: string;
  origin: ConnectionOrigin;
  authKind?: "oauth" | "token" | "none";
}

/**
 * The hostname of a URL, or null if it will not parse.
 *
 * NEVER THE PATH, NEVER THE QUERY. A pasted MCP URL can legitimately carry a
 * token in either - that is how several hosted connectors authenticate - and
 * this string is rendered on a public page. Taking the host is both the
 * honest answer to "who is on the other end" and the only part of the URL
 * that is safe to show.
 */
export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

/**
 * Assemble one agent's disclosure.
 *
 * A CONNECTION WITH NO KNOWN SERVER IS STILL LISTED, as "operator" with an
 * empty host. Dropping it would be the one failure mode that matters: a
 * connection nobody can see is exactly what the disclosure exists to prevent,
 * and "we could not identify this one" is a far better public answer than
 * silence. Unknown defaults to the more cautious of the two origins for the
 * same reason.
 */
export function buildDisclosure(input: {
  connectedVendorIds: string[];
  knownServers: KnownServer[];
  tools: string[];
  tasks: Array<{ name: string; schedule: string; timezone: string; enabled: number }>;
  webhookEnabled: boolean;
  emailEnabled: boolean;
  slackEnabled: boolean;
  endUserMcp: boolean;
  browserAccess: "off" | "read" | "drive";
  egressHosts: string[];
  sandbox: boolean;
}): AgentDisclosure {
  const byId = new Map(input.knownServers.map((s) => [s.id, s]));
  const connections: DisclosedConnection[] = input.connectedVendorIds.map((id) => {
    const server = byId.get(id);
    return {
      id,
      label: server?.label ?? id,
      host: server ? (hostOf(server.url) ?? "") : "",
      origin: server?.origin ?? "operator",
      ...(server?.authKind ? { auth: server.authKind } : {}),
    };
  });
  // Platform first, then alphabetical inside each group, so the operator-run
  // rows land together at the bottom where the warning sits rather than
  // scattered through a list somebody stops reading half way down.
  connections.sort((a, b) => {
    if (a.origin !== b.origin) return a.origin === "platform" ? -1 : 1;
    return a.label.localeCompare(b.label);
  });

  // Chat is unconditional - it is what the agent's page IS - and the rest are
  // listed only when they are switched on, because a trigger a builder has
  // not configured is not something a customer needs to weigh.
  const triggers = ["Chat"];
  if (input.tasks.some((t) => t.enabled === 1)) triggers.push("Schedule");
  if (input.webhookEnabled) triggers.push("Webhook");
  if (input.emailEnabled) triggers.push("Email");
  if (input.slackEnabled) triggers.push("Slack");
  if (input.endUserMcp) triggers.push("MCP");

  return {
    connections,
    tools: [...input.tools].sort(),
    // Disabled tasks are left out: a paused schedule does not run, and
    // listing it would overstate what the agent does. Their PROMPTS are left
    // out of the disclosure entirely - the agent's own instructions are
    // published, but a task prompt is operational text the builder has not
    // been told is public, and the ONE thing this page must never do is leak
    // something a builder did not expect to publish.
    schedules: input.tasks
      .filter((t) => t.enabled === 1)
      .map((t) => ({ name: t.name, schedule: t.schedule, timezone: t.timezone })),
    triggers,
    browserAccess: input.browserAccess,
    // ONLY MEANINGFUL ON THE `read` RUNG. `drive` cannot be allowlisted - the
    // model writes the navigation inside TypeScript - so carrying the list on
    // a driven agent would publish a restriction that is not enforced. See
    // egress.ts.
    egressHosts: input.browserAccess === "read" ? [...input.egressHosts].sort() : [],
    sandbox: input.sandbox,
  };
}

/** Does anything here reach a server the operator runs? The one boolean a
 *  page needs to decide whether to draw the warning. */
export function hasOperatorRunServer(disclosure: AgentDisclosure): boolean {
  return disclosure.connections.some((c) => c.origin === "operator");
}
