import { handleEndUserMcpRequest } from "@/lib/mcp-end-user-handler";

// The customer's own MCP endpoint - one per builder they use agents from.
// `/api/mcp/u/{team}`, the mirror of the builder's `/api/mcp/t/{team}`.
//
// The slug selects; it does not authorize. It is only ever matched against
// this person's own `end_user` rows, and an unmatched slug is a 404 that does
// not distinguish "no such team" from "you have never used it" - see
// lib/mcp-end-user.ts for why that boundary sits there and not here.
//
// Discovery needs nothing new: `.well-known/oauth-authorization-server` and
// `.well-known/oauth-protected-resource` are deployment-wide (better-auth's
// mcp plugin returns one `resource` for the whole deployment), so a client
// pointed at this path completes the same OAuth flow it would at the builder's.
async function handle(
  request: Request,
  { params }: { params: Promise<{ team: string }> },
): Promise<Response> {
  const { team } = await params;
  return handleEndUserMcpRequest(team)(request);
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
