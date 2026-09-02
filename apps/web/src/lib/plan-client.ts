// The browser half of lib/plan.ts.
//
// A separate module on purpose: plan.ts imports drizzle and the D1 schema,
// so a client component importing anything from it would pull server-only
// code into the bundle. This holds only the shape that comes back over the
// wire from GET /api/team/plan, plus the fetch itself - the same "define the
// row type next to the fetch" idiom the agents page already uses for
// AgentRow.
//
// Nothing here decides a limit. The numbers are whatever the server sent;
// this file must never grow its own copy of the tier table, or the UI and
// the enforcement will drift.

export type TeamPlanSnapshot = {
  plan: "free" | "pro" | "scale";
  limits: { maxAgents: number; maxMembers: number };
  usage: { members: number; pendingInvitations: number };
  seatsRemaining: number;
};

/** Mirrors plan.ts's UNLIMITED. A plan that is not actually capped should
 *  read as "unlimited", not as "0 of 9007199254740991 used". */
const UNLIMITED = Number.MAX_SAFE_INTEGER;

export function isUnlimited(limit: number): boolean {
  return limit >= UNLIMITED;
}

export async function fetchTeamPlan(): Promise<TeamPlanSnapshot> {
  const res = await fetch("/api/team/plan");
  const data = (await res.json()) as TeamPlanSnapshot & { error?: string };
  if (data.error) throw new Error(data.error);
  return data;
}
