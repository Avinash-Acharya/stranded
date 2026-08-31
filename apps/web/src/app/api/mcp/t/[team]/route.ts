import { handleMcpRequest } from "@/lib/mcp-handler";

// One endpoint per team - the URL the landing page has advertised since the
// first draft, and the answer for anyone in more than one team (the team
// switcher, Aug 2026, made that the normal case rather than an edge one).
//
// The slug selects; it does not authorize. It is only ever matched against
// the caller's own membership rows, and an unmatched slug is a 404 - see
// lib/mcp-team.ts for why that boundary sits there and not here.
async function handle(
  request: Request,
  { params }: { params: Promise<{ team: string }> },
): Promise<Response> {
  const { team } = await params;
  return handleMcpRequest(team)(request);
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
