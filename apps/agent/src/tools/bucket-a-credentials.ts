// Task 9 of the onboarding redesign (see .superpowers/sdd/onboarding-redesign-tasks):
// generalizes POST /api/team/credential's Sentry-only `if (provider ===
// "sentry")` branch (server.ts) into a small config-driven list, mirroring
// how `BucketATool` in registry.ts is already meant to be extended
// (registry.ts:5-9's comment: "adding the next bucket-A tool... means
// writing one more object, not touching this wiring"). This is a distinct
// catalog from `BucketATool`/TOOL_CATALOG (agent-profile.ts) on purpose -
// those describe how a tool *runs* once connected (an AI SDK `tool()` with
// an execute function); this describes how its credential gets *validated
// and stored* at paste time, which happens once, server-side, with no model
// involved. Sentry used to be the shared example between the two catalogs
// (pasted token/org/project) - it's reached via its own remote MCP server
// now instead (the generic "paste an MCP URL" flow, not this one), so this
// list is IMAP-only until the next bucket-A vendor that genuinely needs a
// pasted, non-OAuth credential shows up.
//
// Kept DO-independent (no Workers-runtime API, `fetch` passed in rather than
// called globally) so the full paste -> live-validate decision is directly
// unit-testable without a Durable Object - same "extract the pure logic"
// idiom agent-naming.ts, agent-config.ts, and schedule-validation.ts already
// use in this codebase.

import { verifyImapLogin, type ImapConnect } from "./imap-client";

// The one live-validation call Block 9's "paste -> validate -> store" flow
// makes before ever storing anything. Sentry validates over HTTP; IMAP needs
// a TCP+TLS socket instead - `io` carries both injected primitives (same DI
// idiom as the old bare `fetchImpl`) so this module stays testable without a
// Durable Object or a real socket.
export interface BucketAValidateIO {
  fetch: typeof fetch;
  connect: ImapConnect;
}

export interface BucketACredentialProvider {
  id: string;
  label: string;
  /** Field names required in the POST body alongside `provider`, in the
   *  exact order they should appear in a "field, field, ... are required"
   *  validation message and in the stored credential JSON. */
  fields: string[];
  /** Subset of `fields` that identify *what's connected* rather than *how to
   *  authenticate* (e.g. Sentry's org/project slugs, never its token) - safe
   *  to echo back to the browser on GET /api/team/connections so a team can
   *  see what they actually pasted without re-entering it. A wrong-but-
   *  valid org/project (still 200s at paste time, since an empty result set
   *  is a perfectly valid Sentry response) was otherwise invisible after the
   *  fact - the Connections page could only ever say "Connected", with no
   *  way to notice it's connected to the wrong project. */
  nonSecretFields: string[];
  /** One-line disclosure shown under this provider's unconnected paste form
   *  on the Connections screen - e.g. IMAP's app password grants far more
   *  access than the one tool that uses it. undefined for providers that
   *  don't need one (Sentry). */
  warning?: string;
  /** Performs the one live-validation call for this provider's already-
   *  type-checked field values. Returns whether the credential works. */
  validate(fields: Record<string, string>, io: BucketAValidateIO): Promise<boolean>;
}

// A pasted IMAP host goes straight into cloudflare:sockets' connect() as a
// raw TCP destination (imap-client.ts). Nothing validated it, so the field
// doubled as "open a TCP connection from this Worker to any host and port
// you name" - a probe primitive, and a way to point the team's stored
// mailbox credentials at a host of the caller's choosing. Owner/admin-only
// now that POST /api/team/credential is gated, which is why this is
// hardening rather than an open door, but a credential field should not be
// a socket API.
//
// Deliberately narrow and shaped like server.ts's rejectUnsafeVendorUrl (a
// hostname denylist, not a resolver): same limitation, same honesty about
// it - a hostname check cannot stop DNS rebinding between here and the
// connect() that follows.
// Explicit checks rather than one regex: the pattern needs escaped dots to
// be correct, and an unescaped dot here is not a syntax error, it is a
// silently wrong filter - `10.` as a regex matches `10mail.com` and would
// reject a real mailbox host. Plain string comparisons cannot go wrong that
// quietly.
const BLOCKED_IMAP_HOSTS = new Set(["localhost", "0.0.0.0", "::1", "metadata.google.internal"]);
const BLOCKED_IMAP_PREFIXES = ["127.", "10.", "192.168.", "169.254."];

// 172.16.0.0 - 172.31.255.255, the private range a prefix list cannot express.
function isPrivate172(host: string): boolean {
  const parts = host.split(".");
  if (parts[0] !== "172" || parts.length < 2) return false;
  const second = Number(parts[1]);
  return Number.isInteger(second) && second >= 16 && second <= 31;
}

// Ports an IMAP server actually listens on. Anything else is someone using
// this form to reach a different service entirely.
const ALLOWED_IMAP_PORTS = new Set([143, 993]);

export function rejectUnsafeImapTarget(host: string, port: number): string | null {
  const trimmed = host.trim().toLowerCase();
  if (!trimmed) return "host is required";
  // No scheme, no path, no port smuggled into the host, no credentials.
  if (!/^[a-z0-9.-]+$/.test(trimmed)) return "host must be a plain hostname";
  if (
    BLOCKED_IMAP_HOSTS.has(trimmed) ||
    BLOCKED_IMAP_PREFIXES.some((prefix) => trimmed.startsWith(prefix)) ||
    isPrivate172(trimmed)
  ) {
    return "host points at a private, loopback, or link-local address";
  }
  if (!ALLOWED_IMAP_PORTS.has(port)) return "port must be 993 (TLS) or 143";
  return null;
}

// Adding the next bucket-A credential (Linear, Stripe, ...) is one more
// entry here, not a new `if (provider === ...)` branch in server.ts.
export const bucketACredentialProviders: BucketACredentialProvider[] = [
  {
    id: "imap",
    label: "Email (IMAP)",
    fields: ["email", "appPassword", "host", "port"],
    nonSecretFields: ["email", "host", "port"],
    warning:
      "An app password grants full read and send access to this mailbox, not just what this tool uses. " +
      "Works with most IMAP providers — Gmail/Google Workspace (turn on 2-factor authentication, then " +
      "generate an app password under Security in your Google Account), Zoho, Fastmail, self-hosted, and " +
      "others. Leave port as 993 unless your provider says otherwise. Not Outlook or Microsoft 365 — " +
      "Microsoft has disabled basic auth for IMAP there.",
    async validate({ email, appPassword, host, port }, io) {
      const resolvedPort = Number(port) || 993;
      // Checked before connect(), not after: the point is that the socket is
      // never opened to an unsafe target, so a failure here has to be a
      // refusal rather than a failed login.
      if (rejectUnsafeImapTarget(host, resolvedPort)) return false;
      return verifyImapLogin(io.connect, {
        host: host.trim(),
        port: resolvedPort,
        email,
        appPassword,
      });
    },
  },
];

export function findBucketACredentialProvider(
  id: unknown,
): BucketACredentialProvider | undefined {
  return typeof id === "string"
    ? bucketACredentialProviders.find((p) => p.id === id)
    : undefined;
}

export type BucketACredentialResult =
  | { ok: true; providerId: string; credential: Record<string, string> }
  | { ok: false; status: number; error: string };

// The full "is this paste valid, and what should be stored" decision for
// POST /api/team/credential's bucket-A branch (server.ts calls this after
// its own `isLlmProvider(provider)` check has already failed - the LLM/BYOK
// branch is a separate concern, untouched by this task). `io` is injected
// (never a bare global `fetch`/`connect` call) purely so this is testable
// with mocks - at runtime server.ts always passes the real primitives.
export async function resolveBucketACredential(
  provider: unknown,
  rest: Record<string, unknown>,
  io: BucketAValidateIO,
): Promise<BucketACredentialResult> {
  const config = findBucketACredentialProvider(provider);
  if (!config) {
    return { ok: false, status: 400, error: `Unknown provider: ${provider}` };
  }

  const fields: Record<string, string> = {};
  for (const key of config.fields) {
    const value = rest[key];
    if (typeof value !== "string") {
      return { ok: false, status: 400, error: `${config.fields.join(", ")} are required` };
    }
    fields[key] = value;
  }

  const ok = await config.validate(fields, io);
  if (!ok) {
    return { ok: false, status: 400, error: "that key didn't work" };
  }

  return { ok: true, providerId: config.id, credential: fields };
}
