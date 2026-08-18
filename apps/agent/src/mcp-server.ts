import { McpServer } from "@modelcontextprotocol/server";
import { getAgentByName } from "agents";
import { z } from "zod";
import type { Identity } from "./identity";
import type { TeamDO } from "./team";

const DEFAULT_AGENT_NAME = "agent_default";

// KB §14 item 6: inbound MCP's tool set. auth already happened before this
// is called (server.ts's /mcp route runs resolveIdentity() first, same as
// every other route) - identity is a closure, not read via
// getMcpAuthContext(), since there's no separate MCP-level auth step here.
// Ships 4 of the KB's 5 named tools (recall, get_activity, run_agent,
// get_task) - create_task stays unbuilt: run_agent is the only creation
// path today, and runWorkflow()'s own (name, params) shape is already
// generic enough that a second approval-gated action later is a small
// addition, not a redesign (KB §14 item 12's log has the detail).
export function createStrandedMcpServer(identity: Identity, env: Env): McpServer {
  const server = new McpServer({ name: "stranded", version: "1.0.0" });
  const team: DurableObjectStub<TeamDO> = env.TeamDO.get(env.TeamDO.idFromName(identity.teamId));

  server.registerTool(
    "recall",
    {
      description: "Search this team's shared memory, or get a summary if no query is given.",
      inputSchema: { query: z.string().optional() },
    },
    async ({ query }) => {
      const text = query ? await team.searchKnowledge(query) : await team.getKnowledgeSummary();
      return { content: [{ type: "text", text: text ?? "(nothing found)" }] };
    },
  );

  server.registerTool(
    "get_activity",
    {
      description: "List this team's recent agent activity (chat turns and scheduled runs).",
      inputSchema: { limit: z.number().int().positive().max(50).optional() },
    },
    async ({ limit }) => {
      const rows = await team.listActivity(limit ?? 20);
      return { content: [{ type: "text", text: JSON.stringify(rows) }] };
    },
  );

  // Block 12 (KB §14 item 12, open decision #14's first real answer, not
  // just role-hiding): owner/admin still run immediately; a member's request
  // is gated behind an owner/admin decision via RunAgentApprovalWorkflow
  // instead of the tool not existing for them at all. Always registered now
  // - the role check moved inside the handler, branching on which path runs.
  server.registerTool(
    "run_agent",
    {
      description:
        "Send a message to one of this team's agents. Owners/admins get an immediate reply; " +
        "members get a pending approval - use get_task with the returned id to check status.",
      inputSchema: { text: z.string(), agentName: z.string().optional() },
    },
    async ({ text, agentName }) => {
      const agent = await getAgentByName(
        env.StrandedAgent,
        `${identity.teamId}:${agentName ?? DEFAULT_AGENT_NAME}`,
      );
      if (identity.role !== "member") {
        const reply = await agent.runApprovedTurn(text, identity.userId);
        return { content: [{ type: "text", text: reply ?? "(no reply)" }] };
      }
      const workflowId = await agent.requestRunAgentApproval(text, identity.userId);
      return {
        content: [
          {
            type: "text",
            text:
              `Approval required - an owner or admin must approve this before it runs. ` +
              `Task id: ${workflowId}. Use get_task to check status.`,
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_task",
    {
      description: "Check the status of a run_agent request that needed approval.",
      inputSchema: { taskId: z.string() },
    },
    async ({ taskId }) => {
      const agent = await getAgentByName(env.StrandedAgent, `${identity.teamId}:${DEFAULT_AGENT_NAME}`);
      const row = await agent.getRunAgentApproval(taskId);
      return { content: [{ type: "text", text: row ? JSON.stringify(row) : "(not found)" }] };
    },
  );

  return server;
}
