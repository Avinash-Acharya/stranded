/**
 * Who may reach a `/debug/*` route, and when.
 *
 * Every one of those routes was written as a dev aid and gated by nothing
 * but `resolveIdentity()`, which verifies the capability token's signature
 * and reads no role. That made the owner/admin model advisory rather than
 * enforced: this Worker is publicly reachable (the browser opens its chat
 * WebSocket straight against it, KB §14a.2) and `web`'s GET
 * /api/agent-token hands any signed-in member a real token by design, since
 * a member legitimately needs one to chat. With that token a member could
 * reach /debug/credential and overwrite the team's LLM key, /debug/mcp/
 * disconnect to drop a vendor connection, /debug/team to write or purge
 * team memory outside §9a.6's four-rule write path and its conflict
 * approval, or /debug/message and /debug/approved-turn to run a turn -
 * around the run_agent approval workflow that is the one gated action the
 * product has (§14 item 12).
 *
 * Two independent conditions, both required:
 *
 * 1. Off unless `ENABLE_DEBUG_ROUTES` is exactly "true". wrangler.jsonc's
 *    `vars` pins it to "false", and this Worker has no `env.production`
 *    block, so "false" is what production deploys; `.dev.vars` (gitignored,
 *    never uploaded) turns it on locally. Default-deny, so a debug route
 *    added later is off in production before anyone remembers to think
 *    about it. Answers 404, not 403 - a disabled surface shouldn't confirm
 *    it exists.
 * 2. Owner/admin even when enabled, so local testing exercises the same
 *    role boundary the real routes do rather than a laxer one.
 *
 * One choke point, not a check copied into thirteen handlers: the failure
 * mode being fixed was thirteen handlers each individually forgetting.
 *
 * `/debug/platform-secret` is deliberately NOT covered - it returns earlier
 * in server.ts, before `resolveIdentity()` runs, behind its own admin-secret
 * gate, and is a real production admin route that only shares the prefix.
 * The pathname test here is intentionally exact about that: this function
 * only ever sees paths that reached the post-identity section.
 *
 * Pure and DI-free on purpose, same reason as agent-fanout.ts and
 * agent-naming.ts: this repo's vitest setup has no
 * @cloudflare/vitest-pool-workers, so this is the only shape that is
 * actually testable - and a security boundary is the last thing that should
 * go untested because it was written inline in a fetch handler.
 */
export type DebugRouteRefusal = "not-found" | "forbidden" | null;

export function debugRouteRefusal(input: {
  pathname: string;
  role: string;
  /** Raw binding value. Anything but the exact string "true" means off,
   *  including undefined (binding missing entirely). */
  enableFlag: string | undefined;
}): DebugRouteRefusal {
  if (!input.pathname.startsWith("/debug/")) return null;
  if (input.enableFlag !== "true") return "not-found";
  if (input.role === "member") return "forbidden";
  return null;
}
