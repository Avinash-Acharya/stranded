/**
 * WHERE AN AGENT IS ALLOWED TO REACH ON THE OPEN WEB (21 Sep 2026).
 *
 * The trust doc's §5 control number one, scoped honestly to what can actually
 * be enforced. Worth being precise about what this does and does not cover,
 * because the doc's phrase - "the agent can only reach the MCP servers it
 * declared" - is already true of MCP by construction and was never the hole:
 *
 *   MCP servers      A human on the builder's own Connections page is the
 *                    only thing that can add one. No tool writes that table
 *                    and `propose_config` has no field for it, so the set of
 *                    servers an agent can reach IS the declared set, with or
 *                    without this file.
 *   The sandbox      Has no network at all.
 *   Outbound posts   There are none. Every trigger is inbound.
 *   Knowledge ingest A human pastes the URL. That is a person fetching a
 *                   page, not an agent reaching one.
 *   The browser      The actual hole. A `read`-rung agent can open any URL
 *                    the model writes down.
 *
 * So this is an allowlist on the browser, and that is the whole scope.
 *
 * `drive` IS NOT COVERED AND CANNOT BE, which is the one thing here that must
 * not be papered over. On that rung the model writes TypeScript that drives
 * Chrome over CDP; there is no `url` argument to inspect, and a navigation
 * happens inside code we do not parse. An allowlist that silently failed to
 * apply there would be worse than no allowlist, so instead: the list is
 * enforced on `read`, `drive` is honest about being unrestricted, and the
 * agent's public listing says which of the two it is.
 *
 * EMPTY MEANS UNRESTRICTED, deliberately. Every agent that exists today was
 * built without this, and a column defaulting to "deny everything" would
 * switch off working agents on deploy. The list is something a builder opts
 * into, and opting in is what their listing gets to advertise.
 */

/** Hosts, as stored: a JSON array of lowercase hostnames. */
export function parseEgressHosts(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((h): h is string => typeof h === "string")
      .map(normaliseEgressHost)
      .filter((h): h is string => h !== null);
  } catch {
    return [];
  }
}

/**
 * One entry, cleaned up.
 *
 * ACCEPTS WHAT A PERSON WOULD TYPE. `https://example.com/docs`, `example.com`
 * and `*.example.com` all mean the same thing to whoever wrote them, and a
 * field that accepted only one of the three would be a field people get
 * wrong. A port is dropped: a host is a host, and nobody declaring a domain
 * means to allow it only on 443.
 */
export function normaliseEgressHost(input: string): string | null {
  let value = input.trim().toLowerCase();
  if (!value) return null;
  value = value.replace(/^\*\./, "");
  if (value.includes("://")) {
    try {
      value = new URL(value).hostname;
    } catch {
      return null;
    }
  } else {
    // Strip a path, a port, or anything after them, without inventing a
    // scheme - `example.com/docs:8080` has to reduce to `example.com`.
    value = value.split("/")[0]?.split(":")[0] ?? "";
  }
  if (!value || !value.includes(".") || /\s/.test(value)) return null;
  return value;
}

/**
 * May this agent open this URL?
 *
 * SUBDOMAINS OF A DECLARED HOST ARE ALLOWED, which is the behaviour anybody
 * typing `example.com` expects, and the suffix check is anchored on a dot so
 * `notexample.com` cannot match `example.com` - the classic way this kind of
 * check is written wrong.
 *
 * A URL THAT WILL NOT PARSE IS REFUSED once a list exists. With no list there
 * is nothing to enforce and the existing behaviour stands; with a list, an
 * unparseable target is one we cannot say is allowed, and the answer to that
 * is no.
 */
export function isEgressAllowed(rawUrl: string, hosts: string[]): boolean {
  if (hosts.length === 0) return true;
  let host: string;
  try {
    host = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return false;
  }
  return hosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

/** The largest list worth having. A builder with fifty declared domains has
 *  not declared anything; the number is a nudge, and it keeps the JSON in a
 *  profile row small. */
export const MAX_EGRESS_HOSTS = 20;

/** Validate a list on the way in, for the config route. Returns the cleaned
 *  list or an error a human can act on. */
export function validateEgressHosts(
  input: unknown,
): { ok: true; hosts: string[] } | { ok: false; error: string } {
  if (!Array.isArray(input)) return { ok: false, error: "allowedHosts must be an array" };
  if (input.length > MAX_EGRESS_HOSTS) {
    return { ok: false, error: `at most ${MAX_EGRESS_HOSTS} hosts are allowed` };
  }
  const hosts: string[] = [];
  for (const entry of input) {
    if (typeof entry !== "string") return { ok: false, error: "every host must be text" };
    const host = normaliseEgressHost(entry);
    if (!host) return { ok: false, error: `'${entry}' is not a domain name` };
    if (!hosts.includes(host)) hosts.push(host);
  }
  return { ok: true, hosts };
}
