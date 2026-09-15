import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  clampLimit,
  fetchPlatformAgents,
  listPlatformTeams,
  summarizePlatformAgents,
  verifyPlatformAdmin,
} from "@/lib/platform-admin";

/**
 * GET /api/platform/agents?limit=&offset=
 *
 * Every agent on the platform, one page of teams at a time. The cross-team
 * half of pivot doc §10's "visibility into what is running" - see
 * `lib/platform-admin.ts` for why it lives here rather than in `agent`, and
 * why the secret does not.
 *
 * CORS is wide open, matching `agent`'s own /admin/* routes, because the
 * only client is `apps/admin` - a static Worker on a different origin.
 * Knowing the URL buys nothing without the secret, which a preflight cannot
 * smuggle in on its own.
 */
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "content-type, x-platform-admin-secret",
};

export async function OPTIONS() {
  return new Response(null, { headers: CORS });
}

export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const check = await verifyPlatformAdmin(env.AGENT, request.headers);
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: check.status, headers: CORS });
  }

  const url = new URL(request.url);
  const limit = clampLimit(Number(url.searchParams.get("limit") ?? ""));
  const offset = Number(url.searchParams.get("offset") ?? "") || 0;

  const page = await listPlatformTeams(env.DB, { limit, offset });
  const teams = await fetchPlatformAgents(env.AGENT, check.secret, page.teams);

  return Response.json(
    {
      teams,
      summary: summarizePlatformAgents(teams),
      total: page.total,
      limit: page.limit,
      offset: page.offset,
      nextOffset: page.offset + page.limit < page.total ? page.offset + page.limit : null,
    },
    { headers: CORS },
  );
}
