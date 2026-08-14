import { Think } from "@cloudflare/think";
import type { Session } from "@cloudflare/think";
import { createWorkersAI } from "workers-ai-provider";
import { getAgentByName } from "agents";
import type {
  ContextProvider,
  SearchProvider,
} from "agents/experimental/memory/session";
import { TeamDO } from "./team";

export { TeamDO } from "./team";

interface Identity {
  userId: string;
  teamId: string;
  role: "owner" | "admin" | "member";
}

/**
 * KB §14b.1: a stub today, returning a hardcoded dev identity. Day 2 swaps the
 * body for real better-auth resolution in `apps/web`, called over the service
 * binding — every Durable Object name in this codebase must keep deriving from
 * this function so that swap needs no other file to change.
 */
function resolveIdentity(_request: Request): Identity {
  return { userId: "u_dev", teamId: "team_dev", role: "owner" };
}

/**
 * The KB's "TeamSearchProvider" (§9a.4). Cloudflare's own `AgentSearchProvider`
 * needs a synchronous `.sql` over its own DO's storage, so it can't be pointed
 * at a different Durable Object directly — this is a thin `SearchProvider`
 * that RPCs into the Team DO, which holds the real provider instance.
 *
 * Deliberately **read/search only** — no `set()`. `SearchProvider.set` is
 * optional, but implementing it here would give the live model an ungated
 * `set_context`-equivalent tool for team knowledge. CLAUDE.md's closed
 * decisions are explicit: "Never let the model write freely into team
 * memory" — per §9a.6, team knowledge is written by "end-of-run extraction,
 * gated" (the four rules), not mid-turn by the model. That's Block 5's write
 * path, calling `TeamDO.setKnowledgeEntry` directly, server-side — not this
 * provider. (An earlier version of this file exposed `.set()` here; testing
 * it showed the model choosing it over the agent-scoped `memory` block for
 * a plain "remember this" request, silently doing exactly what the KB
 * forbids. Caught before it shipped, not after.)
 */
class TeamSearchProvider implements SearchProvider {
  constructor(private team: DurableObjectStub<TeamDO>) {}

  get() {
    return this.team.getKnowledgeSummary();
  }

  search(query: string) {
    return this.team.searchKnowledge(query);
  }
}

function teamSoul(team: DurableObjectStub<TeamDO>): ContextProvider {
  return {
    get: () => team.getSoul(),
  };
}

export class StrandedAgent extends Think<Env> {
  getModel() {
    return createWorkersAI({ binding: this.env.AI })("@cf/moonshotai/kimi-k2.6");
  }

  async configureSession(session: Session) {
    const teamId = this.name.split(":")[0];
    const team = await getAgentByName(this.env.TeamDO, teamId);
    return session
      .withContext("soul", { provider: teamSoul(team) })
      .withContext("memory", {
        description: "Learned facts and short-term notes",
        maxTokens: 1100,
      })
      .withContext("knowledge", { provider: new TeamSearchProvider(team) })
      .withCachedPrompt();
  }

  // TEMPORARY — Block 2 verification/demo only (KB §14b.2 block 5 is the real
  // chat UI). Lets /debug/message read back a reply without a WebSocket client.
  debugLastAssistantText(): string | null {
    const last = [...this.messages].reverse().find((m) => m.role === "assistant");
    if (!last) return null;
    return last.parts
      .filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join("");
  }
}

// `wrangler types` can't infer the DO class for its own binding, so it emits
// an untyped `DurableObjectNamespace`. Narrow it here rather than casting at
// every call site.
declare global {
  interface Env {
    StrandedAgent: DurableObjectNamespace<StrandedAgent>;
    TeamDO: DurableObjectNamespace<TeamDO>;
  }
}

export default {
  async fetch(request: Request, env: Env) {
    const identity = resolveIdentity(request);
    const url = new URL(request.url);

    // TEMPORARY — debugging aid only. GET reads TeamDO directly (isolates it
    // from model behavior). POST writes directly via setKnowledgeEntry,
    // standing in for Block 5's not-yet-built gated extraction hook - the
    // only thing that should ever call this write path once it exists.
    if (url.pathname === "/debug/team") {
      const team = await getAgentByName(env.TeamDO, identity.teamId);
      if (request.method === "POST") {
        const { key, content } = await request.json<{
          key: string;
          content: string;
        }>();
        await team.setKnowledgeEntry(key, content, {
          writtenBy: identity.userId,
          agentName: "debug-seed",
          runId: crypto.randomUUID(),
        });
        return Response.json({ ok: true });
      }
      const summary = await team.getKnowledgeSummary();
      const q = url.searchParams.get("q");
      const results = q ? await team.searchKnowledge(q) : null;
      const soul = await team.getSoul();
      return Response.json({ summary, results, soul });
    }

    // TEMPORARY — Block 2 verification/demo only. Lets curl trigger a real
    // turn (submitMessages, documented for "webhooks and RPC callers") and
    // read the reply back, so the shared-team-memory demo doesn't need
    // Block 5's WebSocket chat UI to exist yet. `agentName` lets the same
    // team address a second agent instance to prove memory is team-scoped.
    if (url.pathname === "/debug/message" && request.method === "POST") {
      const { agentName, text } = await request.json<{
        agentName?: string;
        text: string;
      }>();
      const agent = await getAgentByName(
        env.StrandedAgent,
        `${identity.teamId}:${agentName ?? "agent_default"}`,
      );
      // Cast: Cloudflare's DO-stub RPC typing resolves submitMessages() (and
      // friends) to `never` - its UIMessage[]/union-heavy signature isn't
      // RPC-safe under that type transform, even though it's a documented
      // public method that works fine at runtime. Debug-only route.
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
      return Response.json({ status, reply });
    }

    // KB §9d.2: the DO instance id is `${team}:agent_default`, never derived
    // from a raw request/conversation/user value.
    const agent = await getAgentByName(
      env.StrandedAgent,
      `${identity.teamId}:agent_default`,
    );
    return agent.fetch(request);
  },
} satisfies ExportedHandler<Env>;
