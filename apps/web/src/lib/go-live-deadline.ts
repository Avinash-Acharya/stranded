import { and, eq, isNotNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { signAgentToken } from "@/lib/agent-token";
import { agentTabHref } from "@/lib/agent-nav";
import * as schema from "@/lib/db/schema";
import { getOwnListing } from "@/lib/listings";
import { builderRecipients, notify } from "@/lib/notifications";
import { readWallet } from "@/lib/wallet";

// THE GO-LIVE DEADLINE, web's half (owner, 29 Sep 2026): an agent not live 7
// days after it was made is deleted. TeamDO keeps the clock and asks here
// (`/api/internal/go-live-deadline`), because "live" is `agent_listing` and
// only this Worker reads D1.
//
// LIVE MEANS PUBLISHED NOW. A draft is not live. Once TeamDO hears "live" it
// stops asking, so unpublishing later deletes nothing.
//
// THE PRIMARY AGENT CANNOT BE DELETED ON ITS OWN (agent-destroy.ts) - it goes
// with its org. So an unlisted primary takes the org with it only when the
// org has nothing worth keeping: no live agent and no money in its wallet.
// Otherwise it is kept, config-only like every builder chat and bounded by the
// operator cap - deleting a paid org's wallet to punish one unlisted agent
// would be the wrong trade.

export type DeadlineOutcome = "live" | "warned" | "deleted" | "kept";

export async function handleGoLiveDeadline(
  env: CloudflareEnv,
  teamId: string,
  input: { agentName: string; primary: boolean; action: "warn" | "expire"; dueAt: number },
): Promise<DeadlineOutcome | null> {
  const listing = await getOwnListing(env.DB, { organizationId: teamId, agentName: input.agentName });
  if (listing?.publishedAt) return "live";

  const recipients = await builderRecipients(env.DB, teamId);
  if (input.action === "warn") {
    const when = new Date(input.dueAt).toUTCString().replace(/ \d\d:\d\d:\d\d GMT$/, "");
    await notify(env, recipients, {
      kind: "agent_expiring",
      title: `"${input.agentName}" will be deleted on ${when} unless it goes live`,
      body: "Agents that are not live 7 days after they are made are deleted. Go live to keep it.",
      href: agentTabHref(input.agentName, "go-live"),
      dedupeKey: `${teamId}:agent_expiring:${input.agentName}`,
    });
    return "warned";
  }

  const db = drizzle(env.DB, { schema });
  const owner = (
    await db
      .select({ userId: schema.member.userId })
      .from(schema.member)
      .where(and(eq(schema.member.organizationId, teamId), eq(schema.member.role, "owner")))
      .limit(1)
  )[0];
  if (!owner) return null;
  const token = await signAgentToken({ userId: owner.userId, teamId, role: "owner" }, env);
  const auth = { Authorization: `Bearer ${token}` };

  if (!input.primary) {
    const res = await env.AGENT.fetch(`https://agent/api/team/agent/${encodeURIComponent(input.agentName)}`, {
      method: "DELETE",
      headers: auth,
    });
    if (!res.ok) return null;
  } else {
    const liveSibling = await db
      .select({ id: schema.agentListing.id })
      .from(schema.agentListing)
      .where(and(eq(schema.agentListing.organizationId, teamId), isNotNull(schema.agentListing.publishedAt)))
      .limit(1);
    const wallet = await readWallet(env.DB, teamId);
    if (liveSibling.length > 0 || wallet.balanceCents > 0) return "kept";
    const archive = await env.AGENT.fetch("https://agent/api/team/offboard/archive", { method: "POST", headers: auth });
    if (!archive.ok) return null;
    const destroy = await env.AGENT.fetch("https://agent/api/team/offboard/destroy", { method: "POST", headers: auth });
    if (!destroy.ok) return null;
    // member, invitation and agent_listing cascade from it (abandoned-orgs.ts).
    await db.delete(schema.organization).where(eq(schema.organization.id, teamId));
  }

  await notify(env, recipients, {
    kind: "agent_expired",
    title: `"${input.agentName}" was deleted: it did not go live within 7 days`,
    body: input.primary ? "It was your org's first agent, so the org was removed with it." : null,
    dedupeKey: `${teamId}:agent_expired:${input.agentName}`,
  });
  return "deleted";
}
