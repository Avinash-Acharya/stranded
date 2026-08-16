import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import { createAuth } from "@/lib/auth";
import * as schema from "@/lib/db/schema";

// Block 9 / KB §11a.10's activation funnel: exactly these four events.
// web-owned control-plane data (D1), not agent-owned per-team data - no need
// to cross the service binding for this one.
const KNOWN_KINDS = [
  "signup",
  "llm_key_pasted",
  "tool_key_pasted",
  "first_successful_run",
] as const;

export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });

  const teamId = session.session.activeOrganizationId;
  if (!teamId) return Response.json({ error: "no active organization" }, { status: 400 });

  const { kind } = await request.json<{ kind?: string }>();
  if (!KNOWN_KINDS.includes(kind as (typeof KNOWN_KINDS)[number])) {
    return Response.json({ error: "unknown event kind" }, { status: 400 });
  }

  const db = drizzle(env.DB, { schema });
  await db.insert(schema.activationEvent).values({
    id: crypto.randomUUID(),
    organizationId: teamId,
    kind: kind as (typeof KNOWN_KINDS)[number],
  });
  return Response.json({ ok: true });
}
