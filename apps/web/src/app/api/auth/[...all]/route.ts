import { getCloudflareContext } from "@opennextjs/cloudflare";
import { count } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { createAuth } from "@/lib/auth";
import {
  OAUTH_APPLICATION_CAP,
  isMcpRegistrationRequest,
  registrationRefusal,
} from "@/lib/mcp-registration";
import * as schema from "@/lib/db/schema";

async function handler(request: Request) {
  const { env } = await getCloudflareContext({ async: true });

  // One route in this catch-all is an unauthenticated D1 insert by design
  // (OAuth Dynamic Client Registration) - lib/mcp-registration.ts explains
  // why it must stay open and what these two checks are doing. Everything
  // else better-auth serves here is untouched: no blanket limiter on the
  // auth routes, which stays its own decision (wrangler.jsonc).
  if (isMcpRegistrationRequest(request)) {
    const refusal = await refuseRegistration(env, request);
    if (refusal) return Response.json(refusal.body, { status: refusal.status });
  }

  // The password routes are the one guessable secret here. Edge limiter,
  // best-effort like every other one, keyed on the unforgeable client IP.
  if (request.method === "POST" && PASSWORD_ROUTES.some((r) => new URL(request.url).pathname.endsWith(r))) {
    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const { success } = await env.PASSWORD_AUTH_LIMITER.limit({ key: ip });
    if (!success) {
      return Response.json({ message: "Too many attempts. Wait a minute and try again." }, { status: 429 });
    }
  }

  return createAuth(env).handler(request);
}

const PASSWORD_ROUTES = ["/sign-in/email", "/sign-up/email", "/request-password-reset", "/send-verification-email"];

async function refuseRegistration(env: CloudflareEnv, request: Request) {
  // The docs advise against IP keys in general; DCR has no better one, since
  // every field in the body is attacker-chosen and free to vary. Only
  // `cf-connecting-ip` is trusted here - Cloudflare sets it on every request
  // reaching a Worker and a client cannot forge it, which is not true of
  // x-forwarded-for. A missing value (which should not happen in production)
  // shares one bucket rather than skipping the limit.
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const { success } = await env.MCP_REGISTER_LIMITER.limit({ key: ip });
  if (!success) return registrationRefusal("rate-limited");

  const db = drizzle(env.DB, { schema });
  const [{ total }] = await db.select({ total: count() }).from(schema.oauthApplication);
  if (total >= OAUTH_APPLICATION_CAP) {
    console.warn(
      `[stranded-web] oauth_application at capacity (${total}/${OAUTH_APPLICATION_CAP}) - refusing registration`,
    );
    return registrationRefusal("at-capacity");
  }
  return null;
}

export { handler as GET, handler as POST };
