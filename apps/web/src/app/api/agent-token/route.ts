import { getCloudflareContext } from "@opennextjs/cloudflare";
import { SignJWT } from "jose";
import { createAuth } from "@/lib/auth";

// KB §14a.2: the browser opens its chat WebSocket directly against `agent`,
// carrying a short-lived capability token minted here. 5 minutes is enough
// slack for retries/clock skew while keeping the blast radius small if a
// token leaks via the WebSocket URL's query string (its one query-string
// use case — see apps/agent/src/server.ts's resolveIdentity()).
const TOKEN_TTL_SECONDS = 5 * 60;

export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = createAuth(env);

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return Response.json({ error: "unauthenticated" }, { status: 401 });
  }

  const teamId = session.session.activeOrganizationId;
  if (!teamId) {
    return Response.json({ error: "no active organization" }, { status: 400 });
  }

  const memberRole = await auth.api.getActiveMemberRole({ headers: request.headers });

  const secret = new TextEncoder().encode(env.AGENT_TOKEN_SECRET);
  const token = await new SignJWT({ teamId, role: memberRole.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(session.user.id)
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(secret);

  // ?verify=1 is a Block-7 verification convenience only (proves the
  // service binding + token round-trip end to end), not a product feature.
  // Block 8 owns real UI/data flows through apps/agent.
  if (new URL(request.url).searchParams.get("verify") === "1") {
    const agentResponse = await env.AGENT.fetch("https://agent/debug/team", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const agentResult = await agentResponse.json();
    return Response.json({
      token,
      expiresIn: TOKEN_TTL_SECONDS,
      agentStatus: agentResponse.status,
      agentResult,
    });
  }

  return Response.json({ token, expiresIn: TOKEN_TTL_SECONDS });
}
