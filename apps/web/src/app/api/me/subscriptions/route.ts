import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAuth } from "@/lib/auth";
import { listSubscriptions } from "@/lib/subscriptions";

// WHAT THIS PERSON IS PAYING FOR, EVERYWHERE (22 Sep 2026).
//
// One D1 read and no Durable Object - see `lib/subscriptions.ts` for why the
// calendar half of billing can be answered from the ledger while the balance
// half cannot. That is the whole reason this is a route of its own rather
// than a field on `/api/me/agents`, which fans out to one DO per operator.
//
// SORTING AND FILTERING ARE THE BROWSER'S JOB. Every row a customer holds
// fits in one response - this is a person's own subscriptions, not a feed -
// so a query parameter per control would mean a round trip to re-order a list
// already on screen. The functions that do it are pure and tested.

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "unauthenticated" }, { status: 401 });

  const subscriptions = await listSubscriptions(env.DB, { userId: session.user.id });
  // No `endUserId` anywhere in the payload: it is the subject of a capability
  // token and has no business in a browser (see `/api/me/summary`).
  return Response.json({ subscriptions });
}
