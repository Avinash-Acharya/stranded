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
// involved. The two catalogs happen to share the id "sentry" today because
// they're two facets of the same vendor, not because they're the same list.
//
// Kept DO-independent (no Workers-runtime API, `fetch` passed in rather than
// called globally) so the full paste -> live-validate decision is directly
// unit-testable without a Durable Object - same "extract the pure logic"
// idiom agent-naming.ts, agent-config.ts, and schedule-validation.ts already
// use in this codebase.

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
  /** Builds the one live-validation request Block 9's "paste -> validate ->
   *  store" flow makes before ever storing anything - given this provider's
   *  already-type-checked field values. */
  buildValidateRequest(fields: Record<string, string>): { url: string; headers: HeadersInit };
}

// Verbatim from the pre-generalization Sentry-only branch: same URL shape
// (`/issues/?limit=1`), same header, same field names/order. Adding the next
// bucket-A credential (Linear, Stripe, ...) is one more entry here, not a
// new `if (provider === ...)` branch in server.ts.
export const bucketACredentialProviders: BucketACredentialProvider[] = [
  {
    id: "sentry",
    label: "Sentry",
    fields: ["token", "org", "project"],
    nonSecretFields: ["org", "project"],
    buildValidateRequest: ({ token, org, project }) => ({
      url: `https://sentry.io/api/0/projects/${org}/${project}/issues/?limit=1`,
      headers: { Authorization: `Bearer ${token}` },
    }),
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
// branch is a separate concern, untouched by this task). `fetchImpl` is
// injected (never a bare global `fetch` call) purely so this is testable
// with a mock - at runtime server.ts always passes the real `fetch`.
export async function resolveBucketACredential(
  provider: unknown,
  rest: Record<string, unknown>,
  fetchImpl: typeof fetch,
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

  const { url, headers } = config.buildValidateRequest(fields);
  const check = await fetchImpl(url, { headers, signal: AbortSignal.timeout(10000) });
  if (!check.ok) {
    return { ok: false, status: 400, error: "that key didn't work" };
  }

  return { ok: true, providerId: config.id, credential: fields };
}
