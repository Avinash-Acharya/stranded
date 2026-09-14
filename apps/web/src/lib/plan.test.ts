import { describe, it, expect } from "vitest";
import {
  DEFAULT_PLAN,
  PLANS,
  PLAN_LIMITS,
  UNLIMITED,
  limitsForPlan,
  parsePlan,
  seatsInUse,
} from "./plan";

// The numbers are KB §11a.1's tier table. Asserted literally rather than
// derived, because the point of the test is to notice if someone edits the
// map: a cap that quietly changes is exactly the bug this guards.
describe("PLAN_LIMITS", () => {
  it("matches the KB's tier table", () => {
    expect(PLAN_LIMITS.free).toEqual({ maxAgents: 1, maxMembers: 1 });
    expect(PLAN_LIMITS.pro).toEqual({ maxAgents: 5, maxMembers: 10 });
    expect(PLAN_LIMITS.scale).toEqual({ maxAgents: UNLIMITED, maxMembers: UNLIMITED });
  });

  it("has a limit for every plan", () => {
    for (const plan of PLANS) {
      expect(PLAN_LIMITS[plan]).toBeDefined();
    }
  });

  // Infinity would serialize to null through the JWT payload the agent
  // Worker reads maxAgents from, and null fails its typeof check - so the
  // token would be rejected outright rather than meaning "unlimited".
  it("expresses unlimited as a finite, JSON-safe number", () => {
    expect(Number.isFinite(UNLIMITED)).toBe(true);
    expect(JSON.parse(JSON.stringify({ n: UNLIMITED })).n).toBe(UNLIMITED);
  });
});

describe("parsePlan", () => {
  it("accepts every known plan", () => {
    for (const plan of PLANS) {
      expect(parsePlan(plan)).toBe(plan);
    }
  });

  // A column holding junk must not resolve to the most permissive tier.
  it.each([
    ["unknown string", "enterprise"],
    ["empty string", ""],
    ["null", null],
    ["undefined", undefined],
    ["a number", 5],
    ["an object", { plan: "scale" }],
  ])("falls back to the default plan for %s", (_label, value) => {
    expect(parsePlan(value)).toBe(DEFAULT_PLAN);
    expect(parsePlan(value)).not.toBe("scale");
  });

  it("is case-sensitive rather than guessing", () => {
    expect(parsePlan("PRO")).toBe(DEFAULT_PLAN);
  });
});

// Sep 2026: every account is comped onto Pro. This test is the tripwire for
// that being changed by accident rather than on purpose - when billing
// ships, this expectation SHOULD be updated to "free" in the same commit.
describe("DEFAULT_PLAN", () => {
  it("is pro while accounts are comped", () => {
    expect(DEFAULT_PLAN).toBe("pro");
    expect(limitsForPlan(DEFAULT_PLAN)).toEqual({ maxAgents: 5, maxMembers: 10 });
  });
});

describe("seatsInUse", () => {
  it("counts a pending invitation as a taken seat", () => {
    expect(seatsInUse({ members: 8, pendingInvitations: 2 })).toBe(10);
  });

  it("is just the member count when nothing is pending", () => {
    expect(seatsInUse({ members: 3, pendingInvitations: 0 })).toBe(3);
  });

  // The case the invite-time check exists for: nine people in the team and
  // one invitation out is already full, so the tenth invite must be refused
  // at send time rather than bouncing when someone tries to accept it.
  it("reaches the Pro ceiling before the tenth invitation is sent", () => {
    const usage = { members: 9, pendingInvitations: 1 };
    expect(seatsInUse(usage)).toBeGreaterThanOrEqual(PLAN_LIMITS.pro.maxMembers);
  });
});

// End-user auth (14 Sep 2026): a trip-wire, not a real limit. Confirms this
// file has NOT quietly grown an end-user-count dimension - if it ever does,
// this test forces that PR to also revisit plan.ts's own comment on why an
// end-user ceiling was deliberately left undecided rather than half-built.
describe("PlanLimits shape (end-user auth trip-wire)", () => {
  it("has no maxEndUsers-shaped field yet", () => {
    expect(PLAN_LIMITS.pro).not.toHaveProperty("maxEndUsers");
  });
});
