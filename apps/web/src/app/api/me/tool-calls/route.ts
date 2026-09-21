import { proxyToEndUserApi } from "@/lib/end-user-proxy";

// WHAT AN AGENT ACTUALLY DID TO THIS PERSON'S ACCOUNTS (21 Sep 2026).
//
// The sibling of `/api/me/runs`, and the answer to what that one cannot say.
// Runs record that something happened, how long it took and what it cost;
// this records what it touched - which tool, on which agent, when, and
// whether it worked.
//
// CONTENT-FREE LIKE ITS SIBLING, and more deliberately so. No arguments and
// no results are stored at all (see the agent Worker's end-user-tool-log.ts),
// because a tool's arguments are the customer's own content - a search term,
// a message id, an address - and putting them behind a route and into a
// browser would recreate, somewhere new, exactly the leak `activity_log` had
// to be emptied of.
//
// SCOPED BY THE MINTED TOKEN. The proxy resolves this person's `end_user` row
// for this team and the agent Worker reads rows for that id, so `team` and
// `agent` narrow a set that was already only ever theirs.

export async function GET(request: Request) {
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  if (!team) return Response.json({ error: "team is required" }, { status: 400 });
  return proxyToEndUserApi(request, {
    team,
    path: "/api/end-user/tool-calls",
    search: { agent: url.searchParams.get("agent"), limit: url.searchParams.get("limit") },
  });
}
