import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAuth } from "@/lib/auth";
import { listNotifications, markRead } from "@/lib/notifications";

// The signed-in person's own notifications - builder and customer alike, since
// one Google account can be both. Scoped by the session, never by a parameter.
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const session = await createAuth(env).api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });
  return Response.json(await listNotifications(env.DB, session.user.id));
}

/** Mark read: `{ ids: [...] }` or `{ all: true }`. */
export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const session = await createAuth(env).api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { ids?: unknown; all?: unknown };
  if (body.all === true) {
    await markRead(env.DB, session.user.id, "all");
  } else if (Array.isArray(body.ids) && body.ids.every((id) => typeof id === "string")) {
    await markRead(env.DB, session.user.id, body.ids as string[]);
  } else {
    return Response.json({ error: "send ids or all" }, { status: 400 });
  }
  return Response.json({ ok: true });
}
