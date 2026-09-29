import { tool, type ToolSet } from "ai";
import { z } from "zod";

/**
 * LAZY MCP TOOLS (29 Sep 2026).
 *
 * Every connected MCP server's whole catalog used to ride on every request.
 * One server is fine; a builder who connects five with eighty tools between
 * them sends eighty schemas per step, and the model picks worse from a long
 * list. Past `LAZY_TOOLS_THRESHOLD` vendor tools, none of them are active by
 * default: the agent gets `search_tools` (names and one-line descriptions)
 * and `load_tools` (switch named tools on for the rest of this turn), and
 * `beforeStep` activates only what was loaded.
 *
 * Under the threshold nothing changes - the two tools are not even offered,
 * so an agent with one connection sends exactly what it did before.
 *
 * Loading changes the tool list mid-turn, which costs that request its
 * prompt-cache hit on the tools prefix. That is the trade: one cache miss on
 * a turn that needed a tool, against eighty schemas on every step of every
 * turn.
 */

export const LAZY_TOOLS_THRESHOLD = 20;

// The exact key MCPClientManager.getAITools() (node_modules/agents) gives
// each vendor tool in the merged ToolSet Think's beforeTurn sees as
// ctx.tools - replicated here, not imported, since the SDK doesn't export
// it as a standalone function. Has to match byte-for-byte or activeTools
// filtering silently no-ops instead of disabling anything - confirmed
// against the SDK's own source (node_modules/agents/dist/client-*.js,
// getAITools).
export function mcpToolKey(serverId: string, toolName: string): string {
  return `tool_${serverId.replace(/-/g, "")}_${toolName}`;
}

export function isMcpToolKey(key: string): boolean {
  return key.startsWith("tool_");
}

export interface CatalogEntry {
  serverId: string;
  name: string;
  description?: string;
}

const DESCRIPTION_CHARS = 160;
const SEARCH_LIMIT = 15;

/** Word-overlap ranking over name + description. Deliberately dumb: the model
 *  writes the query and can rephrase it, which beats any scoring here. */
export function searchCatalog(entries: CatalogEntry[], query: string, limit = SEARCH_LIMIT) {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
  const scored = entries.map((entry) => {
    const hay = `${entry.name} ${entry.description ?? ""}`.toLowerCase().replace(/_/g, " ");
    const score = words.reduce((sum, word) => sum + (hay.includes(word) ? 1 : 0), 0);
    return { entry, score };
  });
  const hits = words.length === 0 ? scored : scored.filter((s) => s.score > 0);
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ entry }) => ({
      name: mcpToolKey(entry.serverId, entry.name),
      description: (entry.description ?? "").slice(0, DESCRIPTION_CHARS),
    }));
}

/**
 * `catalog` is read at call time rather than captured, because getTools()
 * runs before a connection that is still coming up has listed its tools.
 * `loaded` is the turn's own set, owned by the agent DO and cleared when a
 * new turn starts.
 */
export function lazyToolTools(catalog: () => CatalogEntry[], loaded: Set<string>): ToolSet {
  return {
    search_tools: tool({
      description:
        "Find tools from this agent's connected services. They are not loaded by default " +
        "because there are many. Search by what you need to do, then call `load_tools` " +
        "with the names you want. Search before telling anyone a service cannot do something.",
      inputSchema: z.object({
        query: z.string().describe("What you need to do, e.g. 'create invoice' or 'list open tickets'."),
      }),
      execute: async ({ query }) => {
        const hits = searchCatalog(catalog(), query);
        return hits.length > 0 ? { tools: hits } : { tools: [], note: "No match. Try other words." };
      },
    }),
    load_tools: tool({
      description:
        "Load tools found with `search_tools` so you can call them. They stay loaded until " +
        "this turn ends. Load only what you are about to use.",
      inputSchema: z.object({
        names: z.array(z.string()).min(1).max(10).describe("Exact names returned by search_tools."),
      }),
      execute: async ({ names }) => {
        const known = new Set(catalog().map((e) => mcpToolKey(e.serverId, e.name)));
        const ok = names.filter((n) => known.has(n));
        for (const name of ok) loaded.add(name);
        const unknown = names.filter((n) => !known.has(n));
        return { loaded: ok, ...(unknown.length > 0 ? { unknown } : {}) };
      },
    }),
  };
}

/** Which of `keys` stay active: every non-MCP key, and only the MCP keys the
 *  model loaded. */
export function lazyActiveKeys(keys: string[], loaded: ReadonlySet<string>): string[] {
  return keys.filter((key) => !isMcpToolKey(key) || loaded.has(key));
}
