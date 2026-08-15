// The vendor MCP catalog (KB §6 outbound, §8.4). Unlike a `BucketATool`, there
// is no per-vendor code to write here - the SDK does tool discovery against
// the vendor's own remote MCP server. Adding the next vendor is one entry.

export interface VendorMcpServer {
  id: string;
  url: string;
  auth: { type: "header"; credentialProvider: string } | { type: "oauth" };
}

export const vendorMcpServers: VendorMcpServer[] = [
  {
    id: "github",
    url: "https://api.githubcopilot.com/mcp/",
    // Requires real OAuth - GitHub's MCP server doesn't support Dynamic
    // Client Registration. See mcp-oauth-provider.ts.
    auth: { type: "oauth" },
  },
];
