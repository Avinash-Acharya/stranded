import { handleMcpRequest } from "@/lib/mcp-handler";

// The unqualified endpoint - the `resource` better-auth's mcp plugin
// advertises in its protected-resource metadata (auth.ts), so it is the URL
// a strict RFC 9728 client will insist on. With no team named in the path it
// resolves one (sole membership, else the browser's active team) and refuses
// with the per-team URLs when it genuinely cannot tell - see lib/mcp-team.ts.
const handle = handleMcpRequest();

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
