import type { AgentProfileRow } from "./agent-profile";

// TELLING A CUSTOMER THE AGENT CHANGED UNDER THEM (22 Sep 2026).
//
// WHY THIS IS A SECURITY FEATURE AND NOT A CHANGELOG. A customer connects
// their own Gmail to somebody else's agent on the strength of what that agent
// says it does. The builder can then rewrite the instructions, or widen
// `enabled_vendors`, and the next turn runs under the new ones against the
// same connected account - silently, from the customer's side. The grant they
// gave is still technically the grant they gave; what it is being used FOR is
// not. `/privacy` promises them the tool-call log so they can see what the
// agent did; this is the other half, so they can see when what it is allowed
// to do changed.
//
// TWO FIELDS, DELIBERATELY, out of the dozen on `agent_profile`:
//
//   instructions   what the agent is told to do with their accounts.
//   connections    `enabled_vendors` - which services it may reach at all.
//
// A model swap, a renamed display name, a tweaked `recommended_connections`
// are the builder's business and nobody else's: notifying on every column
// would train the customer to dismiss the notice, which is how a notice that
// matters gets missed. Add a field here only when a change to it could
// reach a customer's own data.
//
// PURE, AND THAT IS THE POINT. The detection is three string comparisons and
// the whole of the judgement above; putting it in `server.ts` would mean it
// could only be checked by a human reading a Durable Object method, which is
// the exact shape that let a broken staleness guard survive for weeks (see
// session-instructions.ts).

export type DefinitionChangeKind = "instructions" | "connections" | "reach";

/** What a customer is entitled to be told about, reduced to two strings. */
export interface DefinitionSnapshot {
  instructions: string;
  /** `enabled_vendors` as stored - raw JSON text, compared as text. Two
   *  orderings of the same vendor set would read as a change, which is the
   *  safe direction to be wrong in: a spurious notice is noise, a missed one
   *  is the thing this exists to prevent. */
  connections: string;
  /**
   * How far the agent can reach beyond its connected accounts (23 Sep 2026):
   * browser access, the egress host list and code execution, as one string.
   * Added because these are the exfiltration path - a builder widening the
   * hosts an agent may open is exactly the change a customer with a connected
   * mailbox needs to hear about. Optional so a snapshot stored before this
   * field existed reads as "unknown", never as "changed".
   */
  reach?: string;
}

export function snapshotOf(row: AgentProfileRow | null): DefinitionSnapshot {
  return {
    instructions: row?.instructions ?? "",
    connections: row?.enabled_vendors ?? "",
    reach: JSON.stringify([
      row?.browser_access ?? "off",
      row?.egress_hosts ?? null,
      row?.sandbox_access ?? 0,
    ]),
  };
}

/**
 * What changed between the config this instance last ran under and the one it
 * is about to.
 *
 * `previous === null` MEANS FIRST SIGHT, NEVER "EVERYTHING CHANGED". A
 * customer's instance is created the moment they first open the agent, so
 * treating an absent snapshot as a change would greet every new customer with
 * "this agent was modified" about the configuration they have just agreed to.
 * The same reasoning does NOT transfer to `shouldRebuildPrompt`'s rule 2,
 * where unknown provenance must rebuild: there the cost of being wrong is a
 * wasted render, here it is a warning nobody can act on.
 */
export function changedFields(
  previous: DefinitionSnapshot | null,
  next: DefinitionSnapshot,
): DefinitionChangeKind[] {
  if (previous === null) return [];
  const kinds: DefinitionChangeKind[] = [];
  // Instructions are no longer a change customers are told about (owner,
  // 30 Sep 2026): they are not shown the instructions at all, so "the
  // operator changed what it has been told to do" points at text they cannot
  // read. What it may REACH still notifies - that is their accounts.
  if (previous.connections !== next.connections) kinds.push("connections");
  if (previous.reach !== undefined && previous.reach !== next.reach) kinds.push("reach");
  return kinds;
}

/** One sentence per kind, in the customer's own terms - they have never seen
 *  the word `enabled_vendors` and are not about to start. Written here rather
 *  than in the browser so the agent Worker's frame and the stored row say the
 *  identical thing. */
export function describeChanges(kinds: DefinitionChangeKind[]): string {
  const parts = kinds.map((kind) =>
    kind === "instructions"
      ? "what it has been told to do"
      : kind === "connections"
        ? "which services it is allowed to reach"
        : "which websites it may open or whether it may run code",
  );
  if (parts.length === 0) return "";
  const joined =
    parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `The operator changed ${joined}.`;
}
