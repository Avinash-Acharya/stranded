// What a customer of a hosted agent may connect, and what they may only be
// told about (end-user dashboard, 15 Sep 2026 - pivot doc §1's "secure
// credential storage" and §8's "instance: memory, schedules, triggers,
// connected accounts").
//
// THE SHAPE OF THE FEATURE, because it is not obvious and the obvious version
// is wrong. A vertical agent is built by one person and used by another: the
// builder writes "triage my inbox and file the invoices", the customer brings
// the inbox. So the two sides of a connection split cleanly:
//
//   - The BUILDER decides WHICH vendors this agent may reach at all. That is
//     `agent_profile.enabled_vendors`, it is a capability grant, and it has
//     always been written only by a human on the Connections page, never by a
//     tool or a `propose_config` patch (see enabled_vendors' own comment on
//     AgentProfileRow - it is load-bearing for KB §16).
//   - The CUSTOMER supplies an ACCOUNT for one of those vendors, and only
//     ever for one of those vendors.
//
// An end user therefore never sees a vendor picker. They see the list the
// builder already chose, and the only verb available to them is "sign in" -
// which is why this module returns rows with a `kind` rather than a flat list
// with an `enabled` flag. Letting an end user add a vendor would let a visitor
// grant a builder's agent a new capability, from a public URL, which is the
// one thing `enabled_vendors` exists to prevent.
//
// THE THREE KINDS, and why "builder" is not a missing feature:
//
//   yours    An OAuth vendor. The customer signs in and the grant lands on
//            their own shelf in the team vault (`/a/<agent>/u/<endUserId>`,
//            agent-instance.ts). This is the only kind they can act on.
//   builder  A token-auth vendor. Its credential is `team.getCredential(...)`
//            - ONE pasted API key per team, belonging to the operator. There
//            is nowhere for a customer's own key to go, and quietly offering
//            a "Connect" button that wrote to the team's single slot would
//            have one customer overwrite the operator's key for everyone.
//            Named and explained instead: this agent reaches that service
//            through its operator's account, which is a fact a customer is
//            entitled to know before they type anything into it.
//   open     A server needing no credential at all. Nothing to do, listed so
//            the list is a complete answer to "what can this thing reach".
//
// Pure and DI-free for the same reason as mcp-team.ts and debug-routes.ts:
// this repo's vitest has no @cloudflare/vitest-pool-workers, so a function
// that takes rows and returns a decision is the only shape that is actually
// testable - and "may this visitor connect this vendor" is exactly the kind
// of decision that should not be readable only by tracing a route handler.

export type EndUserConnectionKind = "yours" | "builder" | "open";

/** The catalog/custom facts this module needs, with nothing secret in them. */
export interface VendorFacts {
  id: string;
  label: string;
  logoUrlDark: string | null;
  logoUrlLight: string | null;
  /** Collapsed from the catalog's richer `VendorAuth` union - all this
   *  decision needs is where the credential comes from. */
  authKind: "oauth" | "token" | "none";
}

/** Live MCP client state for one vendor, as `getMcpServers()` reports it. */
export interface VendorLiveState {
  state: string;
  auth_url: string | null;
  error: string | null;
}

export interface EndUserConnectionRow {
  id: string;
  label: string;
  logoUrlDark: string | null;
  logoUrlLight: string | null;
  kind: EndUserConnectionKind;
  /** Only "connected"/"ready" count - a row exists for every connect
   *  *attempt*, so `Boolean(state)` would call a half-finished consent flow
   *  connected. Same rule the builder's own connections route applies. */
  connected: boolean;
  state: string | null;
  /** Where to send the person for consent, when the SDK has produced one. */
  authUrl: string | null;
  error: string | null;
  /** The grant is dead and needs redoing - a live connection can still be
   *  "connected" while the token behind it 401s on every call. */
  broken: boolean;
}

export function endUserConnectionKind(authKind: VendorFacts["authKind"]): EndUserConnectionKind {
  if (authKind === "oauth") return "yours";
  if (authKind === "token") return "builder";
  return "open";
}

/**
 * The single authorization question this module exists to answer, asked by
 * the connect and disconnect routes before they touch anything.
 *
 * Both halves matter and both have been a real bug in this codebase's
 * lifetime: a vendor the builder never enabled must be refused (that is
 * `enabled_vendors` as a capability grant), and a vendor whose credential is
 * the team's single pasted key must be refused too (that would be one
 * customer overwriting the operator's key for every other customer).
 */
export function endUserMayConnect(
  vendorId: string,
  input: { enabledVendorIds: readonly string[]; vendors: readonly VendorFacts[] },
): { ok: true } | { ok: false; error: string } {
  if (!input.enabledVendorIds.includes(vendorId)) {
    return {
      ok: false,
      error: `This agent does not use "${vendorId}".`,
    };
  }
  const vendor = input.vendors.find((v) => v.id === vendorId);
  if (!vendor) {
    return { ok: false, error: `Unknown service "${vendorId}".` };
  }
  if (endUserConnectionKind(vendor.authKind) !== "yours") {
    return {
      ok: false,
      error: `"${vendor.label}" is connected by this agent's operator, not by you.`,
    };
  }
  return { ok: true };
}

/**
 * The customer-facing connections list for one instance of one agent.
 *
 * Ordered so the only rows they can act on come first: an account they still
 * need to connect is the reason this page exists, and a page that opens on
 * three rows saying "nothing for you to do here" buries it.
 */
export function endUserConnections(input: {
  enabledVendorIds: readonly string[];
  vendors: readonly VendorFacts[];
  serverStates: Readonly<Record<string, VendorLiveState | undefined>>;
  brokenIds: readonly string[];
}): EndUserConnectionRow[] {
  const enabled = new Set(input.enabledVendorIds);
  const broken = new Set(input.brokenIds);
  const rows = input.vendors
    .filter((vendor) => enabled.has(vendor.id))
    .map((vendor): EndUserConnectionRow => {
      const live = input.serverStates[vendor.id];
      const connected = live?.state === "connected" || live?.state === "ready";
      return {
        id: vendor.id,
        label: vendor.label,
        logoUrlDark: vendor.logoUrlDark,
        logoUrlLight: vendor.logoUrlLight,
        kind: endUserConnectionKind(vendor.authKind),
        connected,
        state: live?.state ?? null,
        authUrl: live?.auth_url ?? null,
        error: live?.error ?? null,
        // Never reported on a vendor the customer does not own: a broken mark
        // on a "builder" row would be the operator's problem rendered as the
        // customer's, with a button that cannot fix it.
        broken: endUserConnectionKind(vendor.authKind) === "yours" && broken.has(vendor.id),
      };
    });

  const rank = (row: EndUserConnectionRow) =>
    row.kind !== "yours" ? 2 : row.connected && !row.broken ? 1 : 0;
  return rows.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));
}

/** How many accounts this person still has to connect before the agent can do
 *  everything it was built to do. The number the dashboard puts on a badge. */
export function pendingConnectionCount(rows: readonly EndUserConnectionRow[]): number {
  return rows.filter((row) => row.kind === "yours" && (!row.connected || row.broken)).length;
}
