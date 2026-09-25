// What to do when a tool call comes back failed.
//
// Until now nothing did anything: `afterToolCall` took its context as `_ctx`
// and threw it away, so a vendor tool that 401'd every single time was
// invisible everywhere a human looks - no activity row, nothing in chat, and
// a green badge on the Connections page. The only record was an OTel span
// carrying the word "Error" and no message, because storeMessages/storeTools
// are off by design (KB §9d.2) and must stay off.
//
// Pure and synchronous, like agent-webhook/agent-email/agent-slack, so the
// classification can be tested without a Workers runtime. The DO-side half
// (writing the activity row, marking the connection broken) is in server.ts.

/** The activity row's `assistantText` is capped so one enormous vendor error
 *  body cannot dominate the Activity page. Long enough to keep an HTTP status
 *  and a sentence of vendor prose, which is all that has ever been useful. */
export const MAX_TOOL_ERROR_CHARS = 300;

/**
 * Recover the vendor id from the tool key the model actually called.
 *
 * `mcpToolKey()` (server.ts) builds these as `tool_${serverId without
 * dashes}_${toolName}`, and stripping the dashes is what makes the reverse
 * ambiguous: "linear-app" and "linearapp" produce the same prefix. So this
 * matches against the ids that are really connected rather than trying to
 * parse the string, and prefers the longest match - with both connected,
 * `tool_linearapp_x` should resolve to whichever id is actually longer,
 * not to whichever happened to be enumerated first.
 *
 * Returns null for a bucket-A tool (`set_context`, `search_context`, ...),
 * which owns no vendor connection and must never mark one broken.
 */
export function vendorIdForToolKey(toolKey: string, serverIds: Iterable<string>): string | null {
  let best: string | null = null;
  for (const id of serverIds) {
    if (!toolKey.startsWith(`tool_${id.replace(/-/g, "")}_`)) continue;
    if (best === null || id.length > best.length) best = id;
  }
  return best;
}

/**
 * Does this failure mean "the credential is no longer good", as opposed to
 * "that repository does not exist"?
 *
 * Only the first kind should stop the proactive refresh loop and put a
 * Reconnect prompt in front of a human - marking a connection broken because
 * the model asked for a missing issue would be worse than saying nothing.
 *
 * The MCP SDK's own transport already tried to re-authenticate before this
 * point (client/middleware.js: on a 401 it calls auth(), and a dead or
 * missing refresh token ends in `UnauthorizedError`), so by the time a
 * failure reaches here the automatic recovery has already been attempted and
 * lost. That is precisely why this is worth recording rather than retrying.
 *
 * Matched on text because that is all there is: the error crosses the MCP
 * boundary as a plain Error, and the SDK exports no code to compare against.
 * Deliberately narrow - each pattern below is a phrase the SDK or an OAuth
 * server actually emits, not a guess at what an error "probably" says.
 */
export function isAuthFailure(error: unknown): boolean {
  const text = errorText(error).toLowerCase();
  if (!text) return false;
  return (
    text.includes("unauthorized") ||
    text.includes("401") ||
    text.includes("invalid_token") ||
    text.includes("invalid_grant") ||
    text.includes("token expired") ||
    text.includes("token has expired") ||
    text.includes("authentication failed") ||
    text.includes("failed to re-authenticate") ||
    text.includes("requires user authorization")
  );
}

/** Flatten whatever the tool threw into one line worth storing. An MCP tool
 *  can reject with a string, an Error, or a JSON-RPC error object, and the
 *  activity row has one text column. */
export function errorText(error: unknown): string {
  if (error === null || error === undefined) return "";
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message || error.name;
  if (typeof error === "object") {
    const obj = error as { message?: unknown; error?: unknown; code?: unknown };
    if (typeof obj.message === "string") return obj.message;
    if (typeof obj.error === "string") return obj.error;
    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }
  return String(error);
}

export type ToolFailureNotice = {
  /** Which vendor connection to blame, or null for a bucket-A tool. */
  vendorId: string | null;
  /** True when the connection should be marked broken and shown as such. */
  isAuth: boolean;
  /** The single line written to the activity row. */
  text: string;
};

/**
 * Turn a failed tool call into the notice a human will read on /activity.
 *
 * The auth case says what to *do* ("reconnect it"), because that is the only
 * fix and the person reading it cannot be assumed to know that a 401 from a
 * tool means an expired OAuth grant. Everything else is reported plainly and
 * without advice - a tool failing once for its own reasons is normal, and
 * dressing it up as an incident would bury the auth case that matters.
 */
export function describeToolFailure(
  toolKey: string,
  error: unknown,
  serverIds: Iterable<string>,
  /** The failure was on a CUSTOMER's instance. The row lands in the
   *  builder's Activity, and a vendor's error text carries the customer's
   *  own data: on preview it named their GitHub login and what they searched
   *  (25 Sep 2026), against /privacy's "never which person did what". Which
   *  tool failed is the builder's to know; what the vendor said is not. */
  customer = false,
): ToolFailureNotice {
  const vendorId = vendorIdForToolKey(toolKey, serverIds);
  const isAuth = vendorId !== null && isAuthFailure(error);
  const detail = customer ? "" : truncate(errorText(error), MAX_TOOL_ERROR_CHARS);
  const label = (vendorId ? `${vendorId}'s ${toolKey}` : toolKey) + (customer ? " (a customer's account)" : "");
  const text = isAuth
    ? `${label} was refused: the ${vendorId} connection is no longer authorized and needs reconnecting.` +
      (detail ? ` (${detail})` : "")
    : `${label} failed.` + (detail ? ` ${detail}` : "");
  return { vendorId, isAuth, text };
}

function truncate(value: string, max: number): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
}
