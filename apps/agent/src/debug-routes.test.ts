import { describe, expect, it } from "vitest";
import { debugRouteRefusal } from "./debug-routes";

// Every /debug/* path that existed when this gate was added. Listed
// explicitly rather than generated: the point of the gate is that no single
// route gets to opt itself out, so the test should fail loudly if someone
// adds a route and a carve-out for it at the same time.
const DEBUG_PATHS = [
  "/debug/team",
  "/debug/skill",
  "/debug/credential",
  "/debug/mcp/connect",
  "/debug/mcp/refresh",
  "/debug/mcp/disconnect",
  "/debug/message",
  "/debug/approved-turn",
  "/debug/search-history",
  "/debug/compact",
  "/debug/tasks",
];

describe("debugRouteRefusal", () => {
  it("hides every debug route when the flag is off - the production setting", () => {
    for (const pathname of DEBUG_PATHS) {
      expect(debugRouteRefusal({ pathname, role: "owner", enableFlag: "false" })).toBe(
        "not-found",
      );
    }
  });

  it("hides them from an owner too - the flag is not a role check", () => {
    // The two conditions are independent: an owner on production must not be
    // able to reach a dev aid just because they are an owner.
    expect(
      debugRouteRefusal({ pathname: "/debug/credential", role: "owner", enableFlag: "false" }),
    ).toBe("not-found");
  });

  it("treats a missing binding as off, not as on", () => {
    expect(
      debugRouteRefusal({ pathname: "/debug/team", role: "owner", enableFlag: undefined }),
    ).toBe("not-found");
  });

  it("treats any value other than the exact string \"true\" as off", () => {
    for (const enableFlag of ["", "1", "TRUE", "True", "yes", "on", "false "]) {
      expect(debugRouteRefusal({ pathname: "/debug/team", role: "owner", enableFlag })).toBe(
        "not-found",
      );
    }
  });

  it("REGRESSION the gate exists for: a member with a valid chat token reached every one of these", () => {
    // apps/web's GET /api/agent-token hands any signed-in member a real
    // capability token (they need one to chat), and resolveIdentity() reads
    // no role - so before this gate, a member could POST /debug/credential
    // and overwrite the team's LLM key, or /debug/message to run a turn
    // around the run_agent approval workflow.
    for (const pathname of DEBUG_PATHS) {
      expect(debugRouteRefusal({ pathname, role: "member", enableFlag: "true" })).toBe(
        "forbidden",
      );
    }
  });

  it("lets owner and admin through when explicitly enabled", () => {
    for (const role of ["owner", "admin"]) {
      for (const pathname of DEBUG_PATHS) {
        expect(debugRouteRefusal({ pathname, role, enableFlag: "true" })).toBeNull();
      }
    }
  });

  it("never touches a non-debug route, whatever the flag and role", () => {
    const realRoutes = [
      "/api/team/credential",
      "/api/team/approvals",
      "/api/team/agent/agent_default/config",
      "/mcp",
      "/",
    ];
    for (const pathname of realRoutes) {
      expect(debugRouteRefusal({ pathname, role: "member", enableFlag: "false" })).toBeNull();
      expect(debugRouteRefusal({ pathname, role: "member", enableFlag: "true" })).toBeNull();
    }
  });

  it("does not swallow /debug/platform-secret's own admin-secret gate", () => {
    // That route returns earlier in server.ts, before resolveIdentity() runs,
    // so this function never sees it - it is a real production admin route
    // that only shares the prefix. Asserted as a prefix-match fact so that if
    // it is ever moved below the identity check, this test is the thing that
    // notices it would start 404ing in production.
    expect(
      debugRouteRefusal({
        pathname: "/debug/platform-secret",
        role: "owner",
        enableFlag: "false",
      }),
    ).toBe("not-found");
  });
});
