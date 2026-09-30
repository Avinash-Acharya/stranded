import { proxyToEndUserApi } from "@/lib/end-user-proxy";

// DOWNLOADING ONE FILE the agent made for this customer (share-file.ts on the
// agent Worker). A plain GET so the chat's Download card can be an <a>: the
// session cookie is the credential, and the agent Worker serves the file as
// an attachment from the caller's own instance only.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const team = url.searchParams.get("team");
  const agent = url.searchParams.get("agent");
  const path = url.searchParams.get("path");
  if (!team || !agent || !path) {
    return Response.json({ error: "team, agent and path are all required" }, { status: 400 });
  }
  return proxyToEndUserApi(request, { team, path: "/api/end-user/file", search: { agent, path } });
}
