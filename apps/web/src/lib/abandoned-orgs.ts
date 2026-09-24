import { signAgentToken } from "@/lib/agent-token";

// ABANDONED ONBOARDING (24 Sep 2026, owner's rule: 7 days idle).
//
// Naming an org and an agent creates a TeamDO and an agent Durable Object on
// the spot - the name IS the DO id, so it cannot wait - and somebody who
// closes the tab there leaves both behind for good. This finds them.
//
// Garbage means all three, and each is load-bearing:
//   - the org is older than the window (a new one is not abandoned yet),
//   - nothing of it is published (every finished agent is listed),
//   - no member has had a live session inside the window.
// And then the agent Worker refuses unless every agent is still mid-setup
// (`/api/team/offboard/abandoned`), because "nothing published" is also true
// of a real team that deleted its only agent. D1 narrows, the DO decides.
//
// Only orgs. A user with no org is a customer (or a builder who never named
// one) and owns no Durable Object, so there is nothing to collect.

export const ABANDONED_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
// ponytail: a kept org (idle, unpublished, but some agent finished setup -
// e.g. its only agent was deleted) matches again every day and is re-asked.
// Random order stops those starving the batch; add a "kept" column if they
// ever become common.
const BATCH = 25;

export function abandonedOrgsQuery(cutoff: number) {
  return {
    sql: `SELECT o.id AS id, m.user_id AS owner
      FROM organization o
      JOIN member m ON m.organization_id = o.id AND m.role = 'owner'
      WHERE o.created_at < ?1
        AND NOT EXISTS (SELECT 1 FROM agent_listing l WHERE l.organization_id = o.id)
        AND NOT EXISTS (
          SELECT 1 FROM member mm JOIN session s ON s.user_id = mm.user_id
          WHERE mm.organization_id = o.id AND s.updated_at >= ?1
        )
      GROUP BY o.id
      ORDER BY random()
      LIMIT ${BATCH}`,
    params: [cutoff],
  };
}

export async function sweepAbandonedOrgs(env: CloudflareEnv, now = Date.now()) {
  const { sql, params } = abandonedOrgsQuery(now - ABANDONED_AFTER_MS);
  const { results } = await env.DB.prepare(sql)
    .bind(...params)
    .all<{ id: string; owner: string }>();
  const report: Record<string, string> = {};
  for (const { id, owner } of results) {
    const token = await signAgentToken({ userId: owner, teamId: id, role: "owner" }, env);
    const res = await env.AGENT.fetch("https://agent/api/team/offboard/abandoned", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json().catch(() => ({}))) as { destroyed?: boolean; reason?: string };
    if (data.destroyed) {
      // Same last step as /api/team/offboard: only once every DO is gone.
      // member, invitation and agent_listing cascade from it.
      await env.DB.prepare("DELETE FROM organization WHERE id = ?1").bind(id).run();
      report[id] = "removed";
    } else {
      report[id] = data.reason ?? `kept (HTTP ${res.status})`;
    }
  }
  return report;
}
