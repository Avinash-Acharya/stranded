/**
 * Whether a user-supplied URL is safe for this Worker to fetch.
 *
 * Two call sites, and the second is the one that matters most:
 *
 *   1. `POST /api/team/mcp/custom` (and the scope probe beside it) - a custom
 *      MCP server URL the team pasted, which this Worker then connects to.
 *   2. A "custom" LLM provider's `baseURL` - which this Worker sends the
 *      team's own **API key** to. A URL that reaches somewhere unintended
 *      here leaks a credential, not just a request.
 *
 * Lives in its own pure module rather than inline in server.ts for the reason
 * agent-naming.ts, agent-fanout.ts and debug-routes.ts all give: this repo's
 * vitest setup has no @cloudflare/vitest-pool-workers, so anything reachable
 * only from a Durable Object is untestable, and a security boundary is the
 * last thing that should go untested because of where it happened to be
 * written. It was inline until 9 Sep 2026 and had a dead branch in it the
 * whole time (below).
 *
 * **What this does not do, deliberately.** It checks the URL as written; it
 * never resolves the hostname. A name that DNS-resolves to a private address
 * still passes, and no amount of string matching fixes that - the real answer
 * is resolve-then-pin, which needs a resolver this runtime does not offer.
 * The reason that gap is acceptable here and would not be on a normal server:
 * a Cloudflare Worker's `fetch` egresses to the public internet, so there is
 * no private network behind it to pivot into, and 169.254.169.254 is not a
 * metadata endpoint from where this code runs. So this is defence in depth
 * and a clear error message for someone who pasted the wrong thing - it is
 * not the only thing standing between a pasted URL and an internal service.
 * If this Worker ever gains a Tunnel, Hyperdrive or a private-network binding,
 * that reasoning expires and this function is no longer sufficient.
 */
/**
 * `::ffff:a.b.c.d` or its normalised twin `::ffff:hhhh:hhhh` -> `"a.b.c.d"`.
 * Returns null for anything that is not an IPv4-mapped IPv6 address, so the
 * caller can fall through to treating the host as-is.
 */
function toMappedIpv4(host: string): string | null {
  const dotted = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(host);
  if (dotted) return dotted[1];

  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host);
  if (!hex) return null;
  const high = parseInt(hex[1], 16);
  const low = parseInt(hex[2], 16);
  return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
}

export function rejectUnsafeVendorUrl(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return "not a valid URL";
  }
  if (parsed.protocol !== "https:") return "must be an https:// URL";

  // `URL.hostname` keeps the brackets on an IPv6 literal - `https://[::1]/`
  // parses to the hostname "[::1]", not "::1". The old check compared against
  // the bare form, so its `host === "::1"` arm could never match anything:
  // dead code sitting inside a security check, which is the worst place for
  // it because it reads as covered. Strip the brackets, then compare.
  const raw = parsed.hostname.toLowerCase();
  const host = raw.startsWith("[") && raw.endsWith("]") ? raw.slice(1, -1) : raw;

  // `::ffff:127.0.0.1` is 127.0.0.1 written as IPv6. Reduce the mapped form
  // to its IPv4 tail so the v4 rules below see it as what it is.
  //
  // Both spellings are handled because the URL parser rewrites one into the
  // other: `new URL("https://[::ffff:127.0.0.1]/").hostname` is
  // `[::ffff:7f00:1]`, the dotted tail folded into two hex groups. Matching
  // only the dotted form (the first version of this did) means the branch
  // never fires on anything a browser or `fetch` actually produces - the same
  // shape of mistake as the bracket bug above, caught here by the test rather
  // than in production.
  const addr = toMappedIpv4(host) ?? host;

  const blocked =
    // Names that resolve to the local machine by convention.
    addr === "localhost" ||
    addr.endsWith(".localhost") ||
    addr === "metadata.google.internal" ||
    // IPv4: loopback, "this network", the three RFC1918 ranges, link-local
    // (which includes 169.254.169.254, the cloud metadata address), and the
    // RFC6598 CGNAT block.
    /^127\./.test(addr) ||
    /^0\./.test(addr) ||
    /^10\./.test(addr) ||
    /^192\.168\./.test(addr) ||
    /^169\.254\./.test(addr) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(addr) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(addr) ||
    // IPv6: unspecified, loopback, unique-local (fc00::/7) and link-local
    // (fe80::/10). Prefix tests on the textual form, because these are
    // literals a person pasted rather than addresses anything resolved.
    addr === "::" ||
    addr === "::1" ||
    /^f[cd][0-9a-f]{2}:/.test(addr) ||
    /^fe[89ab][0-9a-f]:/.test(addr);

  return blocked ? "points at a private, loopback, or link-local address" : null;
}
