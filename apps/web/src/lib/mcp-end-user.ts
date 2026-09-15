/**
 * The customer's own inbound MCP endpoint - one per builder they use.
 *
 * `/api/mcp/u/{team}`, deliberately parallel to the builder's
 * `/api/mcp/t/{team}` and deliberately not the same route with a role branch.
 * The two carry different token types, reach different handlers on the agent
 * Worker, and advertise different tools (`recall`/`get_activity`/`run_agent`
 * against a team's shared memory versus `list_agents`/`ask_agent`/`get_usage`
 * against this person's own instances). One path that decided between them at
 * runtime would put a `typeof` check between a customer and a team's memory.
 *
 * ONE ENDPOINT PER TEAM, for the same reason `mcp-team.ts` gives for the
 * builder side: an MCP client holds a long-lived OAuth token and has no idea
 * the browser switched anything, so a person who uses agents from three
 * builders connects three times under three names rather than picking a
 * winner. There is deliberately no unqualified `/api/mcp/u` - the builder's
 * unqualified form can fall back to a single membership or an active
 * organization, and a customer has neither an active anything nor a natural
 * default.
 *
 * The path segment is ROUTING, NOT AUTHORIZATION - the same caveat, verbatim,
 * that applies to `/api/mcp/t/{team}`. better-auth's mcp plugin stores no
 * audience on an access token, so the same bearer token is accepted at every
 * path here. What binds a request to a team is the `end_user` row lookup the
 * route does against `session.userId` (`findEndUserTeamBySlug`), which creates
 * nothing and refuses a slug this person has never used.
 */
export function endUserMcpUrl(baseUrl: string, slug: string): string {
  return `${baseUrl.replace(/[/]+$/, "")}/api/mcp/u/${encodeURIComponent(slug)}`;
}
