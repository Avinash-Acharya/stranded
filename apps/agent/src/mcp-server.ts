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
// Ships 3 of the KB's 5 named tools (recall, get_activity, run_agent) -
// create_task/get_task need a real task/background-run backend this repo
// doesn't have yet (no Tasks DO, no tasks table); inventing one as a side
// effect of wiring MCP would be new scope, not this block's. Logged in the
// KB, not silently dropped.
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

  // Owner/admin only - the first concrete instance of open decision #14
  // ("which actions require approval, and who may give it"): recall and
  // get_activity are read-only and open to every role, but this triggers a
  // real, BYOK-billed turn.
  if (identity.role !== "member") {
    server.registerTool(
      "run_agent",
      {
        description: "Send a message to one of this team's agents and wait for its reply.",
        inputSchema: { text: z.string(), agentName: z.string().optional() },
      },
      async ({ text, agentName }) => {
        const agent = await getAgentByName(
          env.StrandedAgent,
          `${identity.teamId}:${agentName ?? DEFAULT_AGENT_NAME}`,
        );
        // Cast: same DO-stub RPC typing issue as server.ts's /debug/message
        // route (submitMessages' union-heavy signature collapses to `never`
        // under the RPC type transform even though it's a real public
        // method) - identical polling shape, reused verbatim, including the
        // narrowed inline type (submitMessages' and inspectSubmission's real
        // SDK return types don't structurally match each other, same as in
        // that route).
        const rpc = agent as unknown as {
          submitMessages(
            messages: { id: string; role: string; parts: { type: string; text: string }[] }[],
          ): Promise<{ submissionId: string; status: string }>;
          inspectSubmission(
            submissionId: string,
          ): Promise<{ submissionId: string; status: string } | null>;
          debugLastAssistantText(): Promise<string | null>;
        };
        const submission = await rpc.submitMessages([
          { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] },
        ]);
        let status = submission;
        for (let i = 0; i < 30; i++) {
          if (status.status === "completed" || status.status === "error") break;
          await new Promise((resolve) => setTimeout(resolve, 1000));
          status = (await rpc.inspectSubmission(submission.submissionId)) ?? status;
        }
        const reply = await rpc.debugLastAssistantText();
        return { content: [{ type: "text", text: reply ?? "(no reply)" }] };
      },
    );
  }

  return server;
}
