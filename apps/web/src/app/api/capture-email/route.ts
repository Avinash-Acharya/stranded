import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/lib/db/schema";

// Block 9: the landing page's pre-signup email capture. Unauthenticated on
// purpose - there's no session yet at this point. Basic format check only,
// no double opt-in, no ESP integration this sprint (explicit scope boundary,
// not an oversight).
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

  const { env } = await getCloudflareContext({ async: true });
  const db = drizzle(env.DB, { schema });
  await db.insert(schema.capturedEmail).values({ id: crypto.randomUUID(), email });
  return Response.json({ ok: true });
}
