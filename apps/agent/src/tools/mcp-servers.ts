// The vendor MCP catalog (KB §6 outbound, §8.4). Unlike a `BucketATool`, there
// is no per-vendor code to write here - the SDK does tool discovery against
// the vendor's own remote MCP server. Adding the next vendor is one entry.

export interface VendorMcpServer {
  id: string;
  // Task 9 of the onboarding redesign: human-readable label for the
  // Connections screen's vendor list - additive metadata only, not a new
  // vendor. Every existing caller destructures/spreads this interface
  // structurally, so adding a field here is safe.
  label: string;
  url: string;
  auth: { type: "header"; credentialProvider: string } | { type: "oauth" };
}

export const vendorMcpServers: VendorMcpServer[] = [
  {
    id: "github",
    label: "GitHub",
    url: "https://api.githubcopilot.com/mcp/",
    // Requires real OAuth - GitHub's MCP server doesn't support Dynamic
    // Client Registration. See mcp-oauth-provider.ts.
    auth: { type: "oauth" },
  },
];
