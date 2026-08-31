/**
 * Which team an inbound MCP connection acts as.
 *
 * The original api/mcp/route.ts required `memberships.length === 1` and
 * answered 400 otherwise. That was written when a user could only ever be in
 * one team, and it stopped being true the moment the team switcher shipped
 * (Aug 2026): the same accounts the switcher exists for were the ones locked
 * out of MCP entirely, with an error that told them to leave a team.
 *
 * The fix is the URL the landing page has always advertised - one endpoint
 * per team, `/api/mcp/t/{slug}` - so a person in five teams connects five
 * times under five names instead of picking a winner. `/api/mcp` stays as
 * the unqualified form and now resolves rather than refusing.
 *
 * The path segment is ROUTING, NOT AUTHORIZATION. better-auth's mcp plugin
 * stores no audience on an access token (`getMCPProtectedResourceMetadata`
 * returns one configured `resource` string for the whole deployment, and
 * `withMcpAuth` only checks the token's signature and expiry), so the same
 * bearer token is accepted at every path here. What actually binds a request
 * to a team is the membership lookup below - the slug only ever selects from
 * rows that already belong to `session.userId`, and a slug with no matching
 * membership row is refused. Same shape as every other identity path in this
 * codebase: the caller names what it wants, the server re-derives whether
 * they may have it.
 *
 * Pure and DI-free on purpose, same reason as safe-next.ts and
 * apps/agent's debug-routes.ts: this repo's vitest has no
 * @cloudflare/vitest-pool-workers, so a function that takes rows and returns
 * a decision is the only shape that is actually testable.
 */
export type McpMembership = {
  organizationId: string;
  slug: string;
  role: string;
};

export type McpTeamSelection =
  | { ok: true; teamId: string; role: string; slug: string }
  | { ok: false; status: number; error: string };

/** Normalises the `{team}` path segment. better-auth lowercases slugs on
 *  create, and a URL typed by hand may not be - never a shape check, since
 *  the value is only ever compared against the caller's own membership
 *  rows and never interpolated into a query. */
function normaliseSlug(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim().toLowerCase();
  return trimmed ? trimmed : undefined;
}

export function selectMcpTeam(input: {
  /** The `{team}` path segment, or undefined for the unqualified /api/mcp. */
  requestedSlug?: string;
  memberships: readonly McpMembership[];
  /** The session's active organization, when there is one. Only consulted
   *  for the unqualified endpoint, and only as a tiebreak - an MCP client
   *  holds a long-lived OAuth token and has no idea the browser switched
   *  teams, so this is a sensible default, never a guarantee. */
  activeOrganizationId?: string | null;
  /** Used to build the actionable per-team URLs in the ambiguity error. */
  baseUrl: string;
}): McpTeamSelection {
  const { memberships, baseUrl } = input;
  const requested = normaliseSlug(input.requestedSlug);

  if (memberships.length === 0) {
    // Previously a bare 400 with no explanation. An MCP client surfaces this
    // string verbatim in a terminal, so it is the entire support experience.
    return {
      ok: false,
      status: 403,
      error: `This account is not a member of any Stranded team. Create or join one at ${baseUrl}, then reconnect.`,
    };
  }

  if (requested) {
    const match = memberships.find((m) => m.slug.toLowerCase() === requested);
    if (!match) {
      // 404, and deliberately does not distinguish "no such team" from "you
      // are not in it" - this endpoint is reachable by anyone holding any
      // valid token, so separating the two would turn it into a probe for
      // which team slugs exist.
      return {
        ok: false,
        status: 404,
        error: `No team "${requested}" for this account.${describeTeams(memberships, baseUrl)}`,
      };
    }
    return { ok: true, teamId: match.organizationId, role: match.role, slug: match.slug };
  }

  if (memberships.length === 1) {
    const only = memberships[0];
    return { ok: true, teamId: only.organizationId, role: only.role, slug: only.slug };
  }

  const active = memberships.find((m) => m.organizationId === input.activeOrganizationId);
  if (active) {
    return { ok: true, teamId: active.organizationId, role: active.role, slug: active.slug };
  }

  // Several teams and nothing to break the tie. Refusing is right - silently
  // picking one would attach a terminal to the wrong team's memory, which is
  // the single worst failure this product can have - but the refusal has to
  // hand back the exact URLs that do work.
  return {
    ok: false,
    status: 400,
    error: `This account belongs to several teams, so Stranded cannot tell which one this connection is for. Reconnect using a team-specific endpoint.${describeTeams(memberships, baseUrl)}`,
  };
}

/** The per-team endpoints, appended to the errors above. Lists only the
 *  caller's own teams, so it discloses nothing they cannot already read. */
function describeTeams(memberships: readonly McpMembership[], baseUrl: string): string {
  const urls = memberships.map((m) => `  ${mcpTeamUrl(baseUrl, m.slug)}`).join("\n");
  return `\n\nAvailable to this account:\n${urls}`;
}

/** The one place this URL is spelled out - the API that returns it to the
 *  UI, the UI that shows it, and the errors above all come through here, so
 *  the connect string a user copies cannot drift from the route that serves
 *  it. */
export function mcpTeamUrl(baseUrl: string, slug: string): string {
  return `${baseUrl.replace(/[/]+$/, "")}/api/mcp/t/${encodeURIComponent(slug)}`;
}
