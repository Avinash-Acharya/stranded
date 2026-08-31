/**
 * The guard on OAuth 2.1 Dynamic Client Registration.
 *
 * `POST /api/auth/mcp/register` is better-auth's mcp-plugin DCR endpoint.
 * Reading its handler (node_modules/better-auth/dist/plugins/mcp/index.mjs):
 * it calls `getSessionFromCtx`, then uses the result only to stamp `userId`
 * on the row - it never refuses when there is no session. That is correct
 * per the MCP spec, which requires registration to be reachable by a client
 * that has no credentials yet. It also makes this the second unauthenticated
 * INSERT in the product, and it lands in the SAME D1 that holds every user,
 * session and organization row.
 *
 * That is the capture-email bug again (api/capture-email/route.ts), so it
 * gets the same two defences rather than a new mechanism:
 *
 * 1. The Workers Rate Limiting binding - the platform primitive, not a
 *    counter hand-rolled into D1 or KV.
 * 2. A hard ceiling on `oauth_application`. Past it registration stops; a
 *    new MCP client failing to register is recoverable, the auth database
 *    filling up is not.
 *
 * The key is the caller's IP, unlike capture-email's (which keys on the
 * address being written, because it has one). DCR has no such value - every
 * field in the body is attacker-chosen and free to vary - so the IP is the
 * only thing with any cost attached. Its own weaknesses are why the ceiling
 * carries the real weight: the binding enforces per Cloudflare location, and
 * its docs call it "permissive, eventually consistent, and intentionally
 * designed to not be used as an accurate accounting system." A distributed
 * flood still gets through to the ceiling, which is the point of having one.
 *
 * The path test is a suffix match on better-auth's mounted base path rather
 * than an equality check on a literal, so it keeps working if `basePath`
 * ever moves off the /api/auth default.
 */
export const OAUTH_APPLICATION_CAP = 10_000;

/** True for the DCR endpoint and nothing else - every other better-auth
 *  route passes through untouched. */
export function isMcpRegistrationRequest(request: Request): boolean {
  if (request.method !== "POST") return false;
  const { pathname } = new URL(request.url);
  return pathname === "/api/auth/mcp/register" || pathname.endsWith("/mcp/register");
}

export type RegistrationRefusal = { status: number; body: { error: string; error_description: string } };

/** RFC 7591 shaped, because an MCP client parses this - `error` is the
 *  machine-readable code the spec defines, `error_description` the human
 *  half a terminal prints. */
export function registrationRefusal(reason: "rate-limited" | "at-capacity"): RegistrationRefusal {
  if (reason === "rate-limited") {
    return {
      status: 429,
      body: {
        error: "temporarily_unavailable",
        error_description: "Too many client registrations from this address. Try again in a minute.",
      },
    };
  }
  return {
    status: 503,
    body: {
      error: "temporarily_unavailable",
      error_description: "Client registration is temporarily closed. Contact support@stranded.page.",
    },
  };
}
