import { proxyToEndUserApi } from "@/lib/end-user-proxy";

// This customer's own usage of one agent (end-user dashboard, 15 Sep 2026) -
// runs, errors, tokens, average turn time.
//
// The same underlying query the builder's analytics panel runs, with one
// difference that is the entire authorization story: `endUserId` is taken from
// the capability token on the agent side and this route gives the caller no
// way to name one. The builder's own `/api/team/agent/:name/usage` accepts an
// `endUserId` parameter precisely because a builder may legitimately ask about
// any of their customers; a customer may only ever ask about themselves, so
// the parameter does not exist here.
//
// "Tokens", not "cost", for the same reason as the builder's panel: BYOK means
// five providers plus arbitrary custom endpoints with their own frequently-
// changing prices, and a dollar figure would be a maintained price table this
// product has already been burned by once.

export async function GET(request: Request) {
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  if (!team || !agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  return proxyToEndUserApi(request, {
    team,
    path: "/api/end-user/usage",
    search: { agent, days: url.searchParams.get("days") },
  });
}
