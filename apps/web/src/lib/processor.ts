import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";
import { hashToken, randomToken, sealSecret, timingSafeEqual } from "./secret-box";

// THE ONE ROW THAT CONNECTS A BUILDER'S PROCESSOR TO US.
//
// The whole integration is two strings swapped once: we generate a URL, they
// paste it into their Stripe dashboard, Stripe shows them a signing secret,
// they paste that back. Nothing else is exchanged, ever, in either direction.

/** Long enough for a Stripe portal link with a query string, short enough
 *  that the column is not a paste bin. */
export const MAX_PORTAL_URL = 500;

export type EndpointSummary = {
  id: string;
  provider: string;
  /** The full URL to paste into the processor's dashboard. */
  url: string;
  /** Whether a signing secret has been saved. The secret itself is never
   *  read back out to anybody, including its owner - if they lose it they
   *  roll it at Stripe and paste the new one. */
  hasSigningSecret: boolean;
  /** Where a customer of this team goes to cancel, change their card or read
   *  an invoice. Null until the builder pastes it. */
  portalUrl: string | null;
  lastEventAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
};

/** THE PATH SECRET IS SHOWN EXACTLY ONCE, at creation, because it is only ever
 *  stored hashed. Everything after that renders the URL with it masked. */
export type CreatedEndpoint = EndpointSummary & { fullUrl: string };

function publicUrl(baseUrl: string, id: string, pathSecret: string): string {
  return `${baseUrl.replace(/\/$/, "")}/api/hooks/${id}/${pathSecret}`;
}

export async function getEndpoint(
  d1: D1Database,
  params: { organizationId: string; provider: string; baseUrl: string },
): Promise<EndpointSummary | null> {
  const db = drizzle(d1, { schema });
  const [row] = await db
    .select()
    .from(schema.processorEndpoint)
    .where(
      and(
        eq(schema.processorEndpoint.organizationId, params.organizationId),
        eq(schema.processorEndpoint.provider, params.provider),
      ),
    )
    .limit(1);
  if (!row) return null;
  return {
    id: row.id,
    provider: row.provider,
    // Masked, because the real one is not recoverable and a half-URL that
    // looks complete would be pasted into Stripe and silently 404.
    url: publicUrl(params.baseUrl, row.id, "•".repeat(12)),
    hasSigningSecret: Boolean(row.signingSecretCiphertext),
    portalUrl: row.portalUrl,
    lastEventAt: row.lastEventAt?.toISOString() ?? null,
    lastErrorAt: row.lastErrorAt?.toISOString() ?? null,
    lastError: row.lastError,
  };
}

/**
 * Create the endpoint, or replace its URL.
 *
 * ROTATION IS THE SAME OPERATION AS CREATION, deliberately. A builder who
 * thinks their URL leaked should be able to replace it in one click, and
 * making that a different code path is how one of the two ends up subtly
 * unlike the other. The old URL stops working the moment this returns.
 */
export async function createEndpoint(
  d1: D1Database,
  params: { organizationId: string; provider: string; baseUrl: string },
): Promise<CreatedEndpoint> {
  const db = drizzle(d1, { schema });
  const id = randomToken(12);
  const pathSecret = randomToken(24);
  const now = new Date();
  const values = {
    id,
    organizationId: params.organizationId,
    provider: params.provider,
    pathSecretHash: await hashToken(pathSecret),
    // Rotating the URL deliberately keeps the signing secret: they are
    // separate facts, and clearing one because the other changed would mean
    // an unexplained outage after a routine rotation.
    updatedAt: now,
  };
  await db
    .insert(schema.processorEndpoint)
    .values(values)
    .onConflictDoUpdate({
      target: [schema.processorEndpoint.organizationId, schema.processorEndpoint.provider],
      set: { id: values.id, pathSecretHash: values.pathSecretHash, updatedAt: now },
    });

  const summary = await getEndpoint(d1, params);
  return {
    ...(summary ?? {
      id,
      provider: params.provider,
      url: "",
      hasSigningSecret: false,
      portalUrl: null,
      lastEventAt: null,
      lastErrorAt: null,
      lastError: null,
    }),
    fullUrl: publicUrl(params.baseUrl, id, pathSecret),
  };
}

export async function saveSigningSecret(
  d1: D1Database,
  params: {
    organizationId: string;
    provider: string;
    signingSecret: string;
    encryptionKey: string | undefined;
  },
): Promise<void> {
  const db = drizzle(d1, { schema });
  const sealed = await sealSecret(params.encryptionKey, params.signingSecret);
  await db
    .update(schema.processorEndpoint)
    .set({
      signingSecretCiphertext: sealed.ciphertext,
      signingSecretIv: sealed.iv,
      // A new secret clears the last error: the most common reason to paste
      // one is that the old one was wrong, and leaving the complaint on screen
      // afterwards makes a fixed thing look broken.
      lastError: null,
      lastErrorAt: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.processorEndpoint.organizationId, params.organizationId),
        eq(schema.processorEndpoint.provider, params.provider),
      ),
    );
}

/**
 * Just the portal link, for the customer-facing side.
 *
 * A read of its own rather than `getEndpoint`, because that one renders a
 * webhook URL - a credential - and this answers a route any signed-in
 * customer of the team may call. A missing endpoint and a builder who has
 * pasted nothing are the same answer here: null, and no Cancel link drawn.
 */
export async function getPortalUrl(
  d1: D1Database,
  params: { organizationId: string; provider: string },
): Promise<string | null> {
  const db = drizzle(d1, { schema });
  const [row] = await db
    .select({ portalUrl: schema.processorEndpoint.portalUrl })
    .from(schema.processorEndpoint)
    .where(
      and(
        eq(schema.processorEndpoint.organizationId, params.organizationId),
        eq(schema.processorEndpoint.provider, params.provider),
      ),
    )
    .limit(1);
  return row?.portalUrl ?? null;
}

/**
 * What may be stored as a portal link: the normalised URL, `null` to clear
 * it, or `false` for "refuse this".
 *
 * PURE, AND SPLIT OUT SO IT CAN BE TESTED. This string is rendered as an
 * `href` on a page other people read, so a `javascript:` or `data:` value
 * pasted into the builder's box would be a stored script running in a
 * customer's browser - the same hole the blog's markdown-not-HTML rule
 * exists to close. https only, nothing else, and an empty string clears.
 */
export function normalisePortalUrl(raw: string): string | null | false {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > MAX_PORTAL_URL) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  // `protocol`, not a prefix check on the raw string: leading whitespace and
  // odd-but-legal spellings both parse to something a `startsWith` would
  // disagree with the browser about.
  if (parsed.protocol !== "https:") return false;
  return parsed.toString();
}

/**
 * Save, or clear, the customer portal link.
 *
 * VALIDATED HERE RATHER THAN TRUSTED, because this string is rendered as an
 * `href` on a page other people read. Anything that is not an https URL is
 * refused outright - a `javascript:` or `data:` value pasted into this box
 * would otherwise be a stored script running in a customer's browser, which
 * is the same shape of hole the blog's markdown-not-HTML rule exists to
 * close. An empty string clears it, so a builder who pastes the wrong thing
 * can take it back down without deleting their whole endpoint.
 *
 * Returns false when the value is refused, so the caller answers 400 rather
 * than silently storing nothing.
 */
export async function savePortalUrl(
  d1: D1Database,
  params: { organizationId: string; provider: string; portalUrl: string },
): Promise<boolean> {
  const value = normalisePortalUrl(params.portalUrl);
  if (value === false) return false;
  const db = drizzle(d1, { schema });
  await db
    .update(schema.processorEndpoint)
    .set({ portalUrl: value, updatedAt: new Date() })
    .where(
      and(
        eq(schema.processorEndpoint.organizationId, params.organizationId),
        eq(schema.processorEndpoint.provider, params.provider),
      ),
    );
  return true;
}

export async function deleteEndpoint(
  d1: D1Database,
  params: { organizationId: string; provider: string },
): Promise<void> {
  const db = drizzle(d1, { schema });
  await db
    .delete(schema.processorEndpoint)
    .where(
      and(
        eq(schema.processorEndpoint.organizationId, params.organizationId),
        eq(schema.processorEndpoint.provider, params.provider),
      ),
    );
}

/** The webhook route's own lookup: by id, then the path secret compared
 *  against its hash. Returns the encrypted signing secret for the caller to
 *  open - this module never decrypts, so a mistake here cannot leak one into
 *  a log line. */
export async function resolveEndpoint(
  d1: D1Database,
  params: { id: string; pathSecret: string },
): Promise<{
  id: string;
  organizationId: string;
  provider: string;
  signingSecretCiphertext: string | null;
  signingSecretIv: string | null;
} | null> {
  const db = drizzle(d1, { schema });
  const [row] = await db
    .select()
    .from(schema.processorEndpoint)
    .where(eq(schema.processorEndpoint.id, params.id))
    .limit(1);
  if (!row) return null;
  const presented = await hashToken(params.pathSecret);
  if (!timingSafeEqual(presented, row.pathSecretHash)) return null;
  return {
    id: row.id,
    organizationId: row.organizationId,
    provider: row.provider,
    signingSecretCiphertext: row.signingSecretCiphertext,
    signingSecretIv: row.signingSecretIv,
  };
}

/** What happened last, for the builder's own page.
 *
 *  A SUCCESS CLEARS THE ERROR and a failure keeps the last success time, so
 *  the two together read as "it works, and the last thing that went wrong was
 *  this" rather than as one overwriting the other. */
export async function recordDelivery(
  d1: D1Database,
  params: { id: string; error?: string },
): Promise<void> {
  const db = drizzle(d1, { schema });
  const now = new Date();
  await db
    .update(schema.processorEndpoint)
    .set(
      params.error
        ? { lastErrorAt: now, lastError: params.error.slice(0, 300) }
        : { lastEventAt: now, lastError: null, lastErrorAt: null },
    )
    .where(eq(schema.processorEndpoint.id, params.id));
}
