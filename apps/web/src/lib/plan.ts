import { and, count, eq, gt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";

/**
 * Plan tiers and the two ceilings they carry (KB §11a.1).
 *
 * Sep 2026: **every account is created on `pro` and nobody is charged.** The
 * product is pre-revenue and what it needs from these first accounts is
 * product-validation feedback, not money — so they get the Pro tier as
 * collaborators, comped, and the subscription is recorded per account
 * (`user.plan`) rather than assumed by a constant. When billing lands, the
 * change is `DEFAULT_PLAN` -> "free" plus a real write to `user.plan` at
 * checkout; every enforcement site below already reads the column and needs
 * no edit. That is the whole reason the grant is a row and not a hardcoded
 * number.
 *
 * The numbers are KB §11a.1's table, not invented here: Free 1 person /
 * 1 agent, Pro 10 people / 5 agents, Scale unlimited. Change them there
 * first — that table is the spec and this map is its implementation.
 *
 * End-user auth (14 Sep 2026): `maxMembers`/`seatsInUse` below count ONLY
 * `member`/`invitation` rows - an end user of a hosted agent is neither
 * (schema.ts's `end_user` table is disjoint from both), so end users
 * structurally cannot count against a team's people-per-team ceiling, which
 * was never meant for them. This is a fact about the query shape, not a
 * guard added here - there is nothing to change in this file for it to stay
 * true. Whether an end-user-count ceiling should exist later, for cost
 * containment, is an open product question and deliberately NOT decided or
 * half-built here - see plan.test.ts's trip-wire test.
 */
export const PLANS = ["free", "pro", "scale"] as const;
export type Plan = (typeof PLANS)[number];

export type PlanLimits = {
  /** Active agents per team. Enforced in `apps/agent` (planAgentCreation), which
   *  learns it from the `maxAgents` claim on the capability token. */
  maxAgents: number;
  /** People per team, counting accepted members and live pending invitations
   *  alike — see `seatsInUse`. */
  maxMembers: number;
};

/** A JWT payload round-trips through JSON and `JSON.stringify(Infinity)` is
 *  `null`, so "unlimited" has to be a real finite number. Kept here (rather
 *  than in agent-token.ts, where it used to live) because maxMembers needs
 *  exactly the same treatment for exactly the same reason. */
export const UNLIMITED = Number.MAX_SAFE_INTEGER;

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  free: { maxAgents: 1, maxMembers: 1 },
  pro: { maxAgents: 5, maxMembers: 10 },
  scale: { maxAgents: UNLIMITED, maxMembers: UNLIMITED },
};

/** What a brand-new account gets, and what an unrecognised value falls back
 *  to. `pro` while the comp is running; `free` the day billing ships. */
export const DEFAULT_PLAN: Plan = "pro";

/** Total-fallback, never-throw: an unknown string in this column must not be
 *  able to 500 a request or, worse, resolve to "unlimited". */
export function parsePlan(value: unknown): Plan {
  return typeof value === "string" && (PLANS as readonly string[]).includes(value)
    ? (value as Plan)
    : DEFAULT_PLAN;
}

export function limitsForPlan(plan: Plan): PlanLimits {
  return PLAN_LIMITS[plan];
}

export type SeatUsage = { members: number; pendingInvitations: number };

/**
 * A pending invitation holds a seat.
 *
 * Without this, ten invitations against a ten-seat team all look free at
 * invite time and then fail one by one at accept time — better-auth only
 * counts *accepted* members (crud-invites.mjs), so the person who gets
 * rejected is the invitee, who did nothing wrong and cannot fix it. Counting
 * the invitation as taken moves the refusal to the inviter, at the moment
 * they cause it.
 */
export function seatsInUse(usage: SeatUsage): number {
  return usage.members + usage.pendingInvitations;
}

/**
 * The team's plan is its **owner's** plan.
 *
 * The grant lives on `user` (that is where a subscription belongs — a person
 * pays, and it follows them), but every limit here is per-team, so something
 * has to bridge the two. The owner is that bridge: `member.role` containing
 * "owner" is exactly one person per team and cannot be granted to anyone
 * else (auth.ts's beforeUpdateMemberRole / beforeCreateInvitation), so this
 * cannot be gamed by inviting a Pro user into a Free team.
 *
 * Reads the owner *membership*, deliberately not `organization.createdBy`:
 * that column is NULL on every organization created before it shipped, which
 * is a trap this codebase has already been caught by once — see
 * team-creation.ts, where the same cap bound nobody for exactly this reason.
 *
 * Falls back to DEFAULT_PLAN when a team somehow has no owner row rather
 * than throwing: a team with no owner is a bug to fix, not a reason to lock
 * its members out of their own agents.
 */
export async function teamPlan(d1: D1Database, organizationId: string): Promise<Plan> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({ role: schema.member.role, plan: schema.user.plan })
    .from(schema.member)
    .innerJoin(schema.user, eq(schema.user.id, schema.member.userId))
    .where(eq(schema.member.organizationId, organizationId));

  // Roles are a comma-joined string in better-auth, so split rather than
  // compare the whole value - same idiom as team-creation.ts.
  const owner = rows.find((r) => r.role.split(",").includes("owner"));
  return parsePlan(owner?.plan);
}

/** Members plus invitations that could still be accepted. An expired
 *  invitation is not holding a seat - nobody can accept it. */
export async function teamSeatUsage(
  d1: D1Database,
  organizationId: string,
): Promise<SeatUsage> {
  const db = drizzle(d1, { schema });
  const [members, invitations] = await Promise.all([
    db
      .select({ n: count() })
      .from(schema.member)
      .where(eq(schema.member.organizationId, organizationId)),
    db
      .select({ n: count() })
      .from(schema.invitation)
      .where(
        and(
          eq(schema.invitation.organizationId, organizationId),
          eq(schema.invitation.status, "pending"),
          gt(schema.invitation.expiresAt, new Date()),
        ),
      ),
  ]);
  return { members: members[0]?.n ?? 0, pendingInvitations: invitations[0]?.n ?? 0 };
}

export type PlanSnapshot = {
  plan: Plan;
  limits: PlanLimits;
  usage: SeatUsage;
  /** Seats left for new people. Never negative - a team that is over its
   *  limit (a plan downgrade, later) reports 0, not -3. */
  seatsRemaining: number;
};

/** One round trip's worth of "what is this team allowed to do", for the UI
 *  and for the invite-time check to share. */
export async function teamPlanSnapshot(
  d1: D1Database,
  organizationId: string,
): Promise<PlanSnapshot> {
  const [plan, usage] = await Promise.all([
    teamPlan(d1, organizationId),
    teamSeatUsage(d1, organizationId),
  ]);
  const limits = limitsForPlan(plan);
  return {
    plan,
    limits,
    usage,
    seatsRemaining: Math.max(0, limits.maxMembers - seatsInUse(usage)),
  };
}
