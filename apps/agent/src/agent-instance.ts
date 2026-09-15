// Definition vs instance addressing (pivot doc, contexts/stranded-research-
// and-pivot.md §8, 14 Sep 2026): "Agent definition - prompt, skills, tools,
// knowledge base... Agent instance - memory, schedules, triggers, connected
// accounts. One per end-user, many per definition. The Durable Object is
// keyed to the instance, not the definition."
//
// `team_agents` (team-agents.ts) is the DEFINITION registry - name, display
// name, purpose, status. This module is the paired INSTANCE side: the one
// place that turns (team, definition, instance owner) into the string a
// `StrandedAgent` Durable Object is actually addressed by.
//
// Today exactly one instance exists per definition - the builder's own
// "owner instance" - because nothing creates any other kind yet (no
// end-user auth, no path routing). Before this module existed,
// `${teamId}:${name}` was computed inline at 40+ call sites across
// server.ts and mcp-server.ts; every one of them would have needed a second
// edit the day end-user auth ships a real end-user instance. This is the
// seam so only this file grows that branch.
//
// THE OWNER INSTANCE'S KEY IS BYTE-IDENTICAL to what every call site
// computed before this file existed (`${teamId}:${definitionName}`), so
// introducing this changes no running Durable Object's identity and needs
// no data migration. Do not change that formula - every agent created
// before this file existed depends on it resolving to the same DO.
//
// READ THIS BEFORE ADDRESSING AN END-USER INSTANCE FOR REAL: `StrandedAgent`
// (server.ts) does NOT go through `parseInstanceKey` below to recover its
// own teamId/agentName. It parses `this.name` ad hoc, in two subtly
// different ways, at 30+ call sites (`this.name.split(":")[0]` /
// `this.name.split(":")[1]` / `this.name.slice(teamId.length + 1)`) - grep
// `this.name.split(":")` in server.ts. Every one of those sites assumes
// `this.name` has exactly two colon-delimited segments, which is true for
// every owner-instance key that exists today. The moment anything actually
// constructs a non-null-endUserId key below and hands it to
// `getAgentByName`, those 30+ sites start parsing it wrong - most of them
// silently (e.g. `agentName` would come out as `"def:u:eu1"` instead of
// `"def"`, and registry lookups keyed on it just no-op rather than throw,
// per team-agents.ts's own "no-existence-check first" convention). Fixing
// that parsing is real work belonging to whoever wires up the first actual
// end-user instance, done alongside the specific new call path they are
// adding - not sprinkled in speculatively here. Do it by moving every one of
// those sites onto `parseInstanceKey(this.name)`.

export interface AgentInstanceRef {
  teamId: string;
  /** The agent DEFINITION's name (`team_agents.name`) - prompt, tools,
   *  knowledge base, created by the builder. Never contains ":" -
   *  `agent-naming.ts`'s `slugify` guarantees that for every name this
   *  product has ever minted. */
  definitionName: string;
  /** null = the builder's own instance - the only kind that exists today.
   *  A real end-user id, once end-user auth ships, selects that person's
   *  own instance of this definition instead. */
  endUserId: string | null;
}

// Reserved literal segment marking an end-user instance key. Chosen so an
// owner-instance key (always exactly 2 colon-delimited segments, since
// `definitionName` can never contain ":") can never collide with an
// end-user one (always 4+): there is no definition name that slugifies to
// something containing ":", so the two key shapes are disjoint by
// construction, not by convention.
const END_USER_MARKER = "u";

/** Constructs an owner-instance ref - the only kind anything in this
 *  product creates today. */
export function ownerInstance(teamId: string, definitionName: string): AgentInstanceRef {
  return { teamId, definitionName, endUserId: null };
}

/**
 * The Durable Object id for an agent instance. For the owner instance this
 * is exactly `${teamId}:${definitionName}` - unchanged from every call site
 * that computed it inline before this function existed.
 *
 * Throws rather than silently producing an ambiguous key if `teamId` or
 * `definitionName` contains ":" - cheap insurance now, since a malformed key
 * here means two different real things could resolve to the same Durable
 * Object, which is the one failure mode this whole module exists to
 * prevent. Neither should ever contain ":" in practice (`teamId` is a
 * better-auth organization id; `definitionName` is always `slugify()`'d) -
 * this is a loud failure on the assumption breaking, not a case this
 * product is expected to hit.
 */
export function instanceKeyFor(ref: AgentInstanceRef): string {
  if (ref.teamId.includes(":")) {
    throw new Error(`agent-instance: teamId must not contain ':' (got ${JSON.stringify(ref.teamId)})`);
  }
  if (ref.definitionName.includes(":")) {
    throw new Error(
      `agent-instance: definitionName must not contain ':' (got ${JSON.stringify(ref.definitionName)})`,
    );
  }
  if (ref.endUserId === null) {
    return `${ref.teamId}:${ref.definitionName}`;
  }
  // Not yet reachable in production - nothing mints an endUserId today. See
  // the module-level warning above before this ever actually gets called
  // with one.
  return `${ref.teamId}:${ref.definitionName}:${END_USER_MARKER}:${ref.endUserId}`;
}

/**
 * The name this instance's *credentials* are shelved under in the team vault
 * (`mcp-oauth-provider.ts`'s `agentOAuthScope`, which wraps this in `/a/...`).
 *
 * Deliberately NOT `instanceKeyFor`. That key names a Durable Object and
 * leads with `teamId`; this names a shelf inside one team's vault, which is
 * already scoped to that team by construction - repeating the team id inside
 * it would just make every key longer.
 *
 * THE END-USER SUFFIX IS THE WHOLE POINT, and it is a correctness boundary,
 * not a tidiness one. Before it existed, an end-user instance resolved its
 * vendor OAuth grant under `/a/<definitionName>` - the builder's own shelf -
 * so the first end user to connect Gmail would have overwritten the builder's
 * grant, and every end user who connected nothing would have been silently
 * acting as the builder. Nothing could reach that path (an end user had no
 * connect route at all), which is why it was latent rather than live; the
 * end-user connections surface is what made it reachable, so this shipped in
 * the same commit.
 *
 * `definitionName` can never contain "/" (agent-naming.ts's `slugify`), so
 * the two shapes are disjoint the same way the DO key's two shapes are.
 */
export function instanceScopeName(ref: AgentInstanceRef): string {
  return ref.endUserId === null
    ? ref.definitionName
    : `${ref.definitionName}/${END_USER_MARKER}/${ref.endUserId}`;
}

/**
 * Whether a scope name produced above belongs to an end user rather than to
 * the builder's own instance.
 *
 * Exists so the vault proxy can decide the legacy-fallback question *from the
 * scope itself* rather than from a flag every call site has to remember to
 * pass. There are six call sites and the wrong default on any one of them is
 * a visitor silently using the builder's connected account - the kind of
 * invariant that has to hold by construction, not by review.
 *
 * `definitionName` can never contain "/" (agent-naming.ts's `slugify`), so a
 * "/" is only ever the separator this module put there.
 */
export function isEndUserScopeName(scopeName: string): boolean {
  return scopeName.split("/")[1] === END_USER_MARKER;
}

/**
 * The inverse of `instanceKeyFor`. Not used anywhere in production yet -
 * `StrandedAgent` still parses `this.name` ad hoc (see the module warning) -
 * this exists so that migration has a correct, tested function to move onto
 * rather than inventing one under time pressure.
 *
 * `endUserId` is joined back from every segment after the marker (not just
 * the fourth) so a real end-user id containing ":" round-trips correctly if
 * one ever does, even though nothing today is expected to produce one -
 * same "malformed input degrades rather than corrupts" posture as
 * `agent-profile.ts`'s `parseToolIds`.
 */
export function parseInstanceKey(key: string): AgentInstanceRef {
  const parts = key.split(":");
  const teamId = parts[0] ?? "";
  const definitionName = parts[1] ?? "";
  if (parts.length >= 4 && parts[2] === END_USER_MARKER) {
    return { teamId, definitionName, endUserId: parts.slice(3).join(":") };
  }
  return { teamId, definitionName, endUserId: null };
}
