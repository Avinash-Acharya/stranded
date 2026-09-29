import { getCloudflareContext } from "@opennextjs/cloudflare";
import { verifyAgentCall } from "@/lib/agent-token";
import { handleGoLiveDeadline } from "@/lib/go-live-deadline";

// TeamDO's go-live deadline asking what to do (lib/go-live-deadline.ts).
// Same shape as /api/internal/notify: a one-minute token signed on the shared
// secret, typed for this route only, naming the team.
export async function POST(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const teamId = await verifyAgentCall(request, env, "agent_go_live_deadline");
  if (!teamId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as {
    agentName?: unknown;
    primary?: unknown;
    action?: unknown;
    dueAt?: unknown;
  } | null;
  if (
    !body ||
    typeof body.agentName !== "string" ||
    typeof body.primary !== "boolean" ||
    (body.action !== "warn" && body.action !== "expire") ||
    typeof body.dueAt !== "number"
  ) {
    return Response.json({ error: "bad request" }, { status: 400 });
  }
  const outcome = await handleGoLiveDeadline(env, teamId, {
    agentName: body.agentName,
    primary: body.primary,
    action: body.action,
    dueAt: body.dueAt,
  });
  if (!outcome) return Response.json({ error: "could not complete" }, { status: 502 });
  return Response.json({ outcome });
}
