/**
 * The `slug` a new team is created with.
 *
 * Pure and DI-free on purpose, same reason as safe-next.ts and mcp-team.ts:
 * this repo's vitest has no @cloudflare/vitest-pool-workers, so a function
 * that takes a name and returns candidates is the only shape that is
 * actually testable - and this one is worth testing, because its failure
 * mode is a dead end on the first screen of onboarding.
 */
export function slugify(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/**
 * `organization.slug` is UNIQUE across the whole deployment (schema.ts), not
 * per user - it is the `{team}` segment of the MCP endpoint
 * (`/api/mcp/t/{slug}`, lib/mcp-team.ts), which has to name one team
 * globally. So the second team called "Acme" *anywhere in the product*
 * collided, better-auth answered ORGANIZATION_ALREADY_EXISTS, and this page
 * rendered its generic "Could not create organization": an unactionable dead
 * end on the first screen of onboarding, about a name the person has every
 * right to use.
 *
 * Suffixing beats refusing. The team keeps the name that was typed - only
 * the slug moves - and nobody types a slug from memory: the connect URL is
 * only ever copied from the UI, which builds it through mcpTeamUrl(). It
 * also avoids telling a stranger that some other team holds that name.
 *
 * The suffix is random rather than `-2`, `-3`: a counter has to be probed
 * upward, which both leaks how many teams share a name and burns the attempt
 * budget on a popular one. Four attempts and no more - an unbounded retry
 * against a shared unique index is how a form spins forever - and the last
 * failure still surfaces better-auth's own message rather than a fifth try.
 */
const SLUG_ATTEMPTS = 4;

export function slugCandidates(name: string): string[] {
  // A name with no ASCII letters or digits at all ("日本語", an emoji) slugifies
  // to the empty string, which is not a route segment and would have made an
  // unreachable MCP endpoint. It has always been able to happen here.
  const base = slugify(name) || "team";
  return Array.from({ length: SLUG_ATTEMPTS }, (_, i) =>
    i === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 6)}`,
  );
}
