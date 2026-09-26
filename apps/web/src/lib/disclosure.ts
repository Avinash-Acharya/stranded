// THE READING END OF A DISCLOSURE SNAPSHOT (21 Sep 2026).
//
// The types are duplicated from `apps/agent/src/disclosure.ts` rather than
// imported, for the reason `billingMonth` already carries: the two Workers do
// not share a module graph. Only the SHAPE is duplicated here - the
// classification itself, which is the part a mistake in is a safety claim,
// stays in one place on the agent Worker and is tested there.
//
// PARSED DEFENSIVELY, because this text was written by a previous deploy. A
// listing published before a field existed must render as a listing with that
// field missing, never as a thrown page - a public URL that 500s because its
// snapshot is a version behind is a far worse outcome than a page that says
// less than it could.

export type ConnectionOrigin = "platform" | "operator";

export interface DisclosedConnection {
  id: string;
  label: string;
  host: string;
  origin: ConnectionOrigin;
  /** Absent on a listing published before 26 Sep 2026. */
  auth?: "oauth" | "token" | "none";
}

export interface DisclosedSchedule {
  name: string;
  schedule: string;
  timezone: string;
}

export interface AgentDisclosure {
  connections: DisclosedConnection[];
  tools: string[];
  schedules: DisclosedSchedule[];
  triggers: string[];
  browserAccess: "off" | "read" | "drive";
  /** Hosts the agent may open. Empty means unrestricted, which the page says
   *  in words rather than by rendering nothing. */
  egressHosts: string[];
  sandbox: boolean;
}

function asArray<T>(value: unknown, map: (item: Record<string, unknown>) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  const out: T[] = [];
  for (const item of value) {
    if (item && typeof item === "object") {
      const mapped = map(item as Record<string, unknown>);
      if (mapped) out.push(mapped);
    }
  }
  return out;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Snapshot text to a disclosure, or null when there is nothing usable. */
export function parseDisclosure(raw: string | null): AgentDisclosure | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const source = parsed as Record<string, unknown>;
  return {
    connections: asArray(source.connections, (c) => {
      const id = str(c.id);
      if (!id) return null;
      return {
        id,
        label: str(c.label) || id,
        host: str(c.host),
        // UNKNOWN FALLS TO "operator", the cautious side, which is the same
        // rule the agent Worker applies when it cannot identify a server.
        origin: c.origin === "platform" ? "platform" : "operator",
        ...(c.auth === "oauth" || c.auth === "token" || c.auth === "none" ? { auth: c.auth } : {}),
      };
    }),
    tools: Array.isArray(source.tools) ? source.tools.filter((t) => typeof t === "string") : [],
    schedules: asArray(source.schedules, (s) => {
      const name = str(s.name);
      return name ? { name, schedule: str(s.schedule), timezone: str(s.timezone) } : null;
    }),
    triggers: Array.isArray(source.triggers)
      ? source.triggers.filter((t) => typeof t === "string")
      : [],
    browserAccess:
      source.browserAccess === "read" || source.browserAccess === "drive"
        ? source.browserAccess
        : "off",
    egressHosts: Array.isArray(source.egressHosts)
      ? source.egressHosts.filter((h): h is string => typeof h === "string")
      : [],
    sandbox: source.sandbox === true,
  };
}

/** Does this listing reach a server its own operator runs, AND that a
 *  customer signs in through? The one boolean the warning is drawn from. A
 *  server needing no sign-in, or reached on the operator's own key, holds no
 *  account of the customer's, so there is nothing there to revoke. An older
 *  snapshot with no sign-in type counts, the cautious side. */
export function hasOperatorRunServer(disclosure: AgentDisclosure | null): boolean {
  return Boolean(
    disclosure?.connections.some((c) => c.origin === "operator" && c.auth !== "none" && c.auth !== "token"),
  );
}
