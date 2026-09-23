import { getCloudflareContext } from "@opennextjs/cloudflare";
import { jwtVerify } from "jose";
import {
  builderRecipients,
  endUserRecipient,
  notify,
  type NotificationKind,
} from "@/lib/notifications";

// THE AGENT WORKER'S WAY TO RAISE A NOTIFICATION (23 Sep 2026).
//
// `agent` cannot read D1, so it cannot know who is on a team or which Google
// account a customer id belongs to. It says WHAT happened and to WHICH TEAM,
// over its service binding, and this route resolves the people.
//
// The route is on the public web Worker, so the caller proves itself with a
// short-lived token signed on the shared AGENT_TOKEN_SECRET, typed
// `agent_notify` so no chat or builder token can be replayed here. The team in
// the body must match the team in the token.
const AGENT_KINDS: ReadonlySet<NotificationKind> = new Set([
  "out_of_credit",
  "run_failed",
  "approval_waiting",
  "connection_expired",
]);

export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const header = request.headers.get("Authorization") ?? "";
  if (!header.startsWith("Bearer ")) return Response.json({ error: "unauthorized" }, { status: 401 });
  let teamId: string;
  try {
    const { payload } = await jwtVerify(
      header.slice(7),
      new TextEncoder().encode(env.AGENT_TOKEN_SECRET),
      { algorithms: ["HS256"], issuer: "stranded-agent", audience: "stranded-web" },
    );
    if (payload.typ !== "agent_notify" || typeof payload.teamId !== "string") throw new Error();
    teamId = payload.teamId;
  } catch {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    audience?: "builder" | "end_user";
    endUserId?: string;
    kind?: NotificationKind;
    title?: string;
    body?: string;
    href?: string;
    dedupeKey?: string;
  } | null;
  if (!body || !body.kind || !AGENT_KINDS.has(body.kind) || typeof body.title !== "string") {
    return Response.json({ error: "bad notification" }, { status: 400 });
  }

  let userIds: string[] = [];
  if (body.audience === "end_user" && typeof body.endUserId === "string") {
    const userId = await endUserRecipient(env.DB, { organizationId: teamId, endUserId: body.endUserId });
    userIds = userId ? [userId] : [];
  } else if (body.audience === "builder") {
    userIds = await builderRecipients(env.DB, teamId);
  }
  await notify(env, userIds, {
    kind: body.kind,
    title: body.title,
    body: body.body,
    href: body.href,
    // Namespaced by team so one team's key can never collide with another's.
    dedupeKey: body.dedupeKey ? `${teamId}:${body.dedupeKey}` : null,
  });
  return Response.json({ ok: true, recipients: userIds.length });
}
