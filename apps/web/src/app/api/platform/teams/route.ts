import { getCloudflareContext } from "@opennextjs/cloudflare";
import { clampLimit, listPlatformTeams, verifyPlatformAdmin } from "@/lib/platform-admin";

/**
 * GET /api/platform/teams?limit=&offset=
 *
 * The team list on its own, with no fan-out to `agent`. Same gate as
 * /api/platform/agents beside it.
 *
 * Worth having separately: the fan-out route costs one subrequest per team
 * and is the slow one, and an operator who only needs to find a team id -
 * which is what every kill-switch call needs - should not pay for every
 * team's registry to get it.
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
  return Response.json(
    {
      ...page,
      nextOffset: page.offset + page.limit < page.total ? page.offset + page.limit : null,
    },
    { headers: CORS },
  );
}
