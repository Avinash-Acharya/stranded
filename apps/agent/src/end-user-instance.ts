import { instanceKeyFor, type AgentInstanceRef } from "./agent-instance";
import type { TeamDO } from "./team";

/**
 * Address an end user's own instance of an agent, paying the per-team daily
 * cap the first time that instance has ever existed.
 *
 * ITS OWN MODULE, AND THE EXTRACTION IS THE FIX (15 Sep 2026). This sequence
 * used to live inline in the public chat handler, back when chat was the only
 * thing that could bring an end-user instance into being. It now has three
 * more callers - the dashboard's API, the customer's MCP `ask_agent` tool, and
 * chat itself - and `getAgentByName` CREATES a Durable Object as a side effect
 * of addressing it. So without this, a customer clicking "Manage" on an agent
 * in a team they had used, but on an agent they had not, would create an
 * instance that no cap counted and no `agent_instances` row recorded.
 *
 * Both halves of that matter:
 *
 *   - **Uncapped creation** from a signed-in stranger is exactly the risk
 *     pivot doc §10 names ("any signed-in account can spawn a Durable Object
 *     against any public agent... a crude per-org-per-day cap belongs before
 *     the URL is public").
 *   - **An unregistered instance** is the worse of the two. `agent-destroy.ts`
 *     enumerates `agent_instances` to tear every instance of a definition
 *     down, so one missing from that registry survives its own agent's
 *     deletion - a Durable Object with a customer's conversation in it that
 *     nothing left in the product can ever reach or remove.
 *
 * Lives here rather than in `server.ts` so `mcp-end-user.ts` can call it
 * without importing the module that imports it - a real cycle, and one whose
 * symptom would be an undefined function at module-init time rather than a
 * type error.
 *
 * Charged ONLY on the first sighting of a given (definitionName, endUserId)
 * pair - never against somebody returning to an instance they already have.
 *
 * Registration happens BEFORE the DO is addressed, not after: registering
 * first means `agent_instances` can never lag behind a Durable Object that
 * already exists, which is the same ordering `registerAgent` follows for the
 * owner instance.
 */
export const INSTANCE_CAP_MESSAGE =
  "This agent has reached its daily limit for new visitors - try again tomorrow.";

export async function claimEndUserInstance(
  team: DurableObjectStub<TeamDO>,
  instance: AgentInstanceRef,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (instance.endUserId === null) {
    // A loud failure on the invariant breaking, not a case to handle: the
    // owner instance is created by `registerAgent` and has no visitor cap.
    throw new Error("claimEndUserInstance called for an owner instance");
  }
  const instanceKey = instanceKeyFor(instance);
  if (await team.hasInstance(instanceKey)) return { ok: true };
  if (!(await team.recordInstanceCreation())) {
    return { ok: false, status: 429, error: INSTANCE_CAP_MESSAGE };
  }
  await team.registerEndUserInstance(instanceKey, instance.definitionName, instance.endUserId);
  return { ok: true };
}
