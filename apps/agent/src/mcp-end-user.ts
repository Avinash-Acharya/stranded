import { McpServer } from "@modelcontextprotocol/server";
import { getAgentByName } from "agents";
import { z } from "zod";
import { endUserMcpAgentNames } from "./agent-fanout";
import { instanceKeyFor } from "./agent-instance";
import { claimEndUserInstance } from "./end-user-instance";
import { capture as captureAnalytics } from "./analytics";
import { MCP_SERVER_VERSION } from "./mcp-analytics";
import type { EndUserIdentity } from "./identity";
import type { TeamDO } from "./team";

// THE CUSTOMER'S OWN MCP SERVER (end-user dashboard, 15 Sep 2026) - what a
// coding agent connects to so somebody can use the agents they subscribe to
// from their editor instead of from a browser tab.
//
// A SEPARATE SERVER, NOT A ROLE BRANCH INSIDE `createStrandedMcpServer`, and
// the reasons are not stylistic:
//
//   - The tools are genuinely different, not a subset. The builder's server
//     exposes `search_knowledge` (any of their agents' ingested documents),
//     `get_activity` (every agent's turns, with their text) and `run_agent`
//     (which for a member writes an approval row). None of those are things a
//     customer may see or do - a knowledge base is the operator's reference
//     material, the activity log carries other people's conversations, and
//     there is no approval relationship between a customer and a team they are
//     not in.
//   - The identity types are disjoint by construction (`identity.ts`'s two
//     strict inverses). A single server taking `Identity | EndUserIdentity`
//     would put a `typeof` branch between a customer and a team's memory, and
//     the next tool added to the shared file would default to being in both.
//
// So: one file per side of the marketplace, and the only thing they share is
// the analytics envelope and the registry-validation rule.
//
// EVERY DO THIS ADDRESSES IS THE CALLER'S OWN INSTANCE. `endUserId` comes off
// a signed token; no tool here takes one as a parameter. `agentName` is
// caller-supplied and therefore validated against the team's real registry
// before it is used to address anything - the same rule, for the same reason,
// as `run_agent`'s own check on the builder side (an unvalidated name would
// lazily create an unregistered Durable Object that no teardown ever reaches).

const MCP_END_USER_SERVER_NAME = "stranded-agents";

// Reported as `$mcp_listed_tool_names` so "advertised versus called" stays
// answerable for this server too. Kept beside the registrations below so
// adding a fourth tool without adding it here is an obvious omission.
export const STRANDED_END_USER_MCP_TOOL_NAMES = ["list_agents", "ask_agent", "get_usage"];

export async function createEndUserMcpServer(
  identity: EndUserIdentity,
  env: Env,
  ctx: ExecutionContext,
): Promise<McpServer> {
  const server = new McpServer({
    name: MCP_END_USER_SERVER_NAME,
    version: MCP_SERVER_VERSION,
  });
  const team: DurableObjectStub<TeamDO> = env.TeamDO.get(env.TeamDO.idFromName(identity.teamId));

  // Read ONCE, for the same two uses as the builder server: the roster written
  // into the tool descriptions, and the guard the handlers check a supplied
  // name against. An MCP tool description is static text fixed at
  // registration, so naming the real agents in one means paying this read on
  // `initialize` and `tools/list` too - and a roster nobody can see is the
  // difference between a usable server and a guessing game.
  const agentRows = await team.listAgents();
  // THE BUILDER'S GRANT, AND THE ONLY PLACE IT IS APPLIED (16 Sep 2026).
  // `end_user_mcp` is off until a human turns it on, so an agent whose builder
  // has not opened it up is not in the roster, not in `list_agents`, and not
  // addressable by name - see `endUserMcpAgentNames` for why all three come
  // off one variable rather than three remembered checks. The grant governs
  // spend: `ask_agent` runs a real turn on the builder's model key from
  // somebody's editor.
  const validNames = endUserMcpAgentNames(agentRows);
  const roster = agentRows
    .filter((row) => validNames.includes(row.name))
    // Names only: `purpose` is the first line of the builder's instructions,
    // which customers are not shown (30 Sep 2026).
    .map((row) => `'${row.name}'`)
    .join(", ");
  const rosterSuffix = roster ? ` Available: ${roster}.` : "";

  // WHICH operator's agents this connection reaches, on every tool. Identical
  // reasoning to the builder server's `teamSuffix`: one person can connect
  // several of these (one endpoint per team - that is why the URL is
  // per-team), and without this they all describe themselves identically and
  // the model picks between them blind.
  const teamSuffix = identity.teamSlug ? ` Provided by '${identity.teamSlug}' on Stranded.` : "";

  // The same PostHog wire contract the builder server emits, with the same two
  // deliberate omissions: `$mcp_parameters` and `$mcp_response` are the
  // customer's own question and the agent's own answer, which is exactly the
  // third-party content the KB forbids putting in traces.
  //
  // `distinctId` is the opaque per-organization end-user id - never a user id
  // or an address (pivot doc §7: an agent receives an id meaningful only
  // within one org, so two builders can never correlate the same person).
  function instrumented<Args extends Record<string, unknown>, R>(
    toolName: string,
    handler: (args: Args) => Promise<R>,
  ): (args: Args) => Promise<R> {
    return async (args: Args) => {
      const startedAt = Date.now();
      const emit = (extra: Record<string, unknown>) =>
        ctx.waitUntil(
          captureAnalytics(env, "stranded-agent", {
            event: "$mcp_tool_call",
            distinctId: identity.endUserId,
            teamId: identity.teamId,
            properties: {
              $mcp_tool_name: toolName,
              $mcp_server_name: MCP_END_USER_SERVER_NAME,
              $mcp_server_version: MCP_SERVER_VERSION,
              $mcp_duration_ms: Date.now() - startedAt,
              callerRole: "end_user",
              ...extra,
            },
          }),
        );
      try {
        const result = await handler(args);
        emit({ $mcp_is_error: false });
        return result;
      } catch (error) {
        emit({
          $mcp_is_error: true,
          $mcp_error_type: error instanceof Error ? error.name : "unknown",
          $mcp_error_message: error instanceof Error ? error.message : undefined,
        });
        throw error;
      }
    };
  }

  /** The registry check every name-taking handler runs first. Returns the
   *  refusal text rather than throwing, so the model reads a sentence naming
   *  what it could have asked for instead of a protocol error. */
  function rejectUnknown(name: string): string | null {
    if (validNames.includes(name)) return null;
    // Distinguishes "not that one" from "none of them", because the two have
    // different fixes and only one of them is the caller's. A model told
    // "Available: " with nothing after it will try again; told that this
    // operator has not turned editor access on, it stops and says so.
    if (validNames.length === 0) {
      return (
        `This operator has not enabled editor access to any of their agents. ` +
        `You can still use them on the web.`
      );
    }
    return `Unknown or unavailable agent '${name}'. Available: ${validNames.join(", ")}`;
  }

  server.registerTool(
    "list_agents",
    {
      description:
        "List the agents you can use on this Stranded account, with what each one is for." +
        teamSuffix,
      inputSchema: {},
    },
    instrumented("list_agents", async () => {
      // Read fresh rather than reusing the roster string above: a description
      // is fixed at registration, but an answer should not be, and this costs
      // one Team DO read on a tool nobody calls in a loop.
      const rows = await team.listAgents();
      const agents = rows
        .filter((row) => validNames.includes(row.name))
        .map((row) => ({
          agentName: row.name,
          displayName: row.display_name ?? row.name,
          // Same honesty as the dashboard: say it is switched off, never why.
          available: !row.suspended_at,
        }));
      return { content: [{ type: "text", text: JSON.stringify(agents) }] };
    }),
  );

  server.registerTool(
    "ask_agent",
    {
      description:
        "Send a message to one of these agents and get its reply. Each agent keeps its own " +
        "memory, connected accounts and history for you, so this is the same agent you talk to " +
        "on the web - not a fresh session." +
        teamSuffix +
        rosterSuffix,
      inputSchema: { agentName: z.string(), text: z.string() },
    },
    instrumented("ask_agent", async ({ agentName, text }) => {
      const refusal = rejectUnknown(agentName);
      if (refusal) return { content: [{ type: "text", text: refusal }] };

      // The kill switch, checked here as well as in `beforeTurn`. Both are
      // needed for the reason the switch's own note gives: `beforeTurn` stops
      // the agent spending and speaking, but an MCP client deserves a refusal
      // that says the agent is unavailable rather than a turn that answers
      // with a canned sentence and looks like the agent's own opinion.
      if (await team.getAgentSuspension(agentName)) {
        return {
          content: [
            {
              type: "text",
              text: `'${agentName}' has been suspended and is not currently available.`,
            },
          ],
        };
      }

      const instance = {
        teamId: identity.teamId,
        definitionName: agentName,
        endUserId: identity.endUserId,
      };
      // Addressing a Durable Object creates it, and this tool is reachable by
      // anything holding a long-lived OAuth token - so the per-team daily cap
      // on brand-new instances is paid here exactly as it is on the chat and
      // dashboard paths. Free for every call after the first.
      const claimed = await claimEndUserInstance(team, instance);
      if (!claimed.ok) return { content: [{ type: "text", text: claimed.error }] };

      const agent = await getAgentByName(env.StrandedAgent, instanceKeyFor(instance));
      const rpc = agent as unknown as { runEndUserTurn(text: string): Promise<string | null> };
      // Not metered here. Every turn on this instance passes `beforeTurn`,
      // which charges the team's shared hourly trigger budget for an end-user
      // turn and this instance's own run ceiling - so a retry loop in
      // somebody's editor (an ordinary Tuesday) is already bounded, and a
      // fourth counter at this one entry point would meter the same spend
      // twice with a different limit for identical work.
      const reply = await rpc.runEndUserTurn(text);
      return { content: [{ type: "text", text: reply ?? "(no reply)" }] };
    }),
  );

  server.registerTool(
    "get_usage",
    {
      description:
        "How much you have used one of these agents recently - runs, errors and token counts." +
        teamSuffix +
        rosterSuffix,
      inputSchema: { agentName: z.string(), days: z.number().int().positive().max(90).optional() },
    },
    instrumented("get_usage", async ({ agentName, days }) => {
      const refusal = rejectUnknown(agentName);
      if (refusal) return { content: [{ type: "text", text: refusal }] };
      // `endUserId` from the token, never from an argument - there is no way
      // to spell "somebody else's usage" through this tool.
      const usage = await team.getAgentUsage(agentName, {
        sinceDays: days ?? 7,
        endUserId: identity.endUserId,
      });
      // `distinctEndUsers` is dropped rather than returned as the constant 1 a
      // single-user query always produces: it is a builder's metric, and
      // handing it to a customer invites reading it as the agent's total.
      const { distinctEndUsers: _drop, ...mine } = usage;
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ agentName, sinceDays: days ?? 7, ...mine }),
          },
        ],
      };
    }),
  );

  return server;
}
