import { getCloudflareContext } from "@opennextjs/cloudflare";
import { count, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/lib/db/schema";

// Block 9: the landing page's pre-signup email capture. Unauthenticated on
// purpose - there's no session yet at this point. Basic format check only,
// no double opt-in, no ESP integration this sprint (explicit scope boundary,
// not an oversight).
// Ceiling on the whole table - see the comment at the write below.
const CAPTURED_EMAIL_CAP = 50_000;

export async function POST(request: Request) {
  const { email, company } = await request.json<{ email?: string; company?: string }>();

  // Honeypot: a hidden field real users never see or fill. Not real
  // bot-protection (no rate limiting, no CAPTCHA), just a free floor against
  // the most naive scrapers - answer with a fake success so a bot can't tell
  // it was rejected.
  if (typeof company === "string" && company.length > 0) {
    return Response.json({ ok: true });
  }

  if (typeof email !== "string" || !email.includes("@") || email.length > 320) {
    return Response.json({ error: "invalid email" }, { status: 400 });
  }
  // Normalised before the dedupe lookup below, or "A@b.com" and "a@b.com"
  // each take a row and the idempotency is decorative.
  const normalised = email.trim().toLowerCase();
  if (!normalised) return Response.json({ error: "invalid email" }, { status: 400 });

  const { env } = await getCloudflareContext({ async: true });

  // Workers Rate Limiting binding (wrangler.jsonc) - the platform primitive,
  // not a counter hand-rolled into D1 or KV. Keyed on the normalised address
  // rather than the caller's IP: the docs explicitly advise against IPs as
  // keys, and an address is the thing actually being written here.
  //
  // Its own documented limits are why this is a floor and not the defence:
  // enforcement is per Cloudflare location, and the API is "permissive,
  // eventually consistent, and intentionally designed to not be used as an
  // accurate accounting system." A distributed flood with varying addresses
  // still gets through - which is what the row ceiling below is for.
  //
  // Refuses with the same { ok: true } every other rejection path uses, so a
  // caller still cannot tell stored from dropped.
  // Keyed on the caller, not the address (23 Sep 2026): the address is
  // whatever the caller typed, so keying on it let a script submit a new one
  // every time and fill the table to its cap, after which real sign-ups were
  // silently dropped.
  const { success } = await env.CAPTURE_EMAIL_LIMITER.limit({
    key: request.headers.get("cf-connecting-ip") ?? "unknown",
  });
  if (!success) return Response.json({ ok: true });

  const db = drizzle(env.DB, { schema });

  // This is the only unauthenticated write in the product, and it writes to
  // the SAME D1 database that holds every user, session and organization
  // row. D1 is capped per database, so an unbounded insert here is not a
  // junk-data problem, it is an availability one: fill it and auth stops
  // being able to write sessions for everyone. There is no rate limiting in
  // front of it either (better-auth's own limiter is off, and this route
  // isn't a better-auth route regardless), so the only real defences are
  // these two, both cheap and neither requiring a migration:
  //
  // 1. Idempotent per address - re-posting the same email is a no-op rather
  //    than another row. captured_email.email is indexed (schema.ts), so
  //    this lookup is not a scan.
  // 2. A hard ceiling on the table. Past it the route stops writing
  //    entirely; a landing-page capture list is worth far less than the
  //    auth database staying writable.
  //
  // Both answer { ok: true } exactly like a real capture, for the same
  // reason the honeypot above does: a caller should not be able to tell a
  // stored address from a skipped one, or probe whether an address is
  // already on the list.
  const existing = await db
    .select({ id: schema.capturedEmail.id })
    .from(schema.capturedEmail)
    .where(eq(schema.capturedEmail.email, normalised))
    .limit(1);
  if (existing.length > 0) return Response.json({ ok: true });

  const [{ total }] = await db.select({ total: count() }).from(schema.capturedEmail);
  if (total >= CAPTURED_EMAIL_CAP) {
    console.warn(
      `[stranded-web] capture-email at capacity (${total}/${CAPTURED_EMAIL_CAP}) - dropping`,
    );
    return Response.json({ ok: true });
  }

  await db.insert(schema.capturedEmail).values({ id: crypto.randomUUID(), email: normalised });
  return Response.json({ ok: true });
}
