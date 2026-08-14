import { Think } from "@cloudflare/think";
import { createWorkersAI } from "workers-ai-provider";
import { getAgentByName } from "agents";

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

export class StrandedAgent extends Think<Env> {
  getModel() {
    return createWorkersAI({ binding: this.env.AI })("@cf/moonshotai/kimi-k2.6");
  }

  getSystemPrompt() {
    return "You are Stranded, a persistent operational agent for a team.";
  }
}

// `wrangler types` can't infer the DO class for its own binding, so it emits
// an untyped `DurableObjectNamespace`. Narrow it here rather than casting at
// every call site.
declare global {
  interface Env {
    StrandedAgent: DurableObjectNamespace<StrandedAgent>;
  }
}

export default {
  async fetch(request: Request, env: Env) {
    const identity = resolveIdentity(request);
    // KB §9d.2: the DO instance id is `${team}:agent_default`, never derived
    // from a raw request/conversation/user value.
    const agent = await getAgentByName(
      env.StrandedAgent,
      `${identity.teamId}:agent_default`,
    );
    return agent.fetch(request);
  },
} satisfies ExportedHandler<Env>;
