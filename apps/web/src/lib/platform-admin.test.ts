import { describe, expect, it, vi } from "vitest";
import {
  clampLimit,
  fetchPlatformAgents,
  PLATFORM_ADMIN_HEADER,
  PLATFORM_MAX_LIMIT,
  PLATFORM_PAGE_LIMIT,
  summarizePlatformAgents,
  verifyPlatformAdmin,
  type PlatformTeamAgents,
  type PlatformTeamRow,
} from "./platform-admin";

function fetcher(impl: (input: string, init?: RequestInit) => Promise<Response>): Fetcher {
  return { fetch: vi.fn(impl) } as unknown as Fetcher;
}

const TEAM: PlatformTeamRow = {
  teamId: "org_1",
  slug: "acme",
  name: "Acme",
  createdAt: "2026-09-01T00:00:00.000Z",
  memberCount: 3,
};

describe("verifyPlatformAdmin", () => {
  it("passes the caller's secret through and accepts a 200", async () => {
    const agent = fetcher(async () => new Response("{}", { status: 200 }));
    const result = await verifyPlatformAdmin(
      agent,
      new Headers({ [PLATFORM_ADMIN_HEADER]: "s3cret" }),
    );
    expect(result).toEqual({ ok: true, secret: "s3cret" });
    expect(agent.fetch).toHaveBeenCalledWith(
      "https://agent/admin/whoami",
      expect.objectContaining({ headers: { [PLATFORM_ADMIN_HEADER]: "s3cret" } }),
    );
  });

  it("rejects a missing header without spending a subrequest", async () => {
    const agent = fetcher(async () => new Response("{}", { status: 200 }));
    const result = await verifyPlatformAdmin(agent, new Headers());
    expect(result).toEqual({ ok: false, status: 401, error: "Unauthorized" });
    expect(agent.fetch).not.toHaveBeenCalled();
  });

  it("rejects a wrong secret", async () => {
    const agent = fetcher(async () => new Response("{}", { status: 401 }));
    const result = await verifyPlatformAdmin(
      agent,
      new Headers({ [PLATFORM_ADMIN_HEADER]: "wrong" }),
    );
    expect(result).toEqual({ ok: false, status: 401, error: "Unauthorized" });
  });

  // The one that matters: a verification that cannot complete must not
  // become a pass, or a deploy blip turns into an open listing of every team.
  it("fails closed when the agent Worker is unreachable", async () => {
    const agent = fetcher(async () => {
      throw new Error("no route to host");
    });
    const result = await verifyPlatformAdmin(
      agent,
      new Headers({ [PLATFORM_ADMIN_HEADER]: "s3cret" }),
    );
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ status: 502 });
  });

  it("fails closed on an unexpected status rather than guessing", async () => {
    const agent = fetcher(async () => new Response("boom", { status: 500 }));
    const result = await verifyPlatformAdmin(
      agent,
      new Headers({ [PLATFORM_ADMIN_HEADER]: "s3cret" }),
    );
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ status: 502 });
  });
});

describe("clampLimit", () => {
  it("defaults when the caller sent nothing usable", () => {
    expect(clampLimit(undefined)).toBe(PLATFORM_PAGE_LIMIT);
    expect(clampLimit(Number.NaN)).toBe(PLATFORM_PAGE_LIMIT);
  });

  it("caps the fan-out so one call cannot exhaust the subrequest budget", () => {
    expect(clampLimit(10_000)).toBe(PLATFORM_MAX_LIMIT);
  });

  it("never returns zero or negative", () => {
    expect(clampLimit(0)).toBe(1);
    expect(clampLimit(-5)).toBe(1);
  });
});

describe("fetchPlatformAgents", () => {
  it("attaches each team's registry and forwards the secret", async () => {
    const agent = fetcher(
      async () =>
        new Response(JSON.stringify({ agents: [{ name: "agent_default", status: "active" }] }), {
          status: 200,
        }),
    );
    const [result] = await fetchPlatformAgents(agent, "s3cret", [TEAM]);
    expect(result.slug).toBe("acme");
    expect(result.agents).toHaveLength(1);
    expect(result.error).toBeNull();
    expect(agent.fetch).toHaveBeenCalledWith(
      "https://agent/admin/agents?teamId=org_1",
      expect.objectContaining({ headers: { [PLATFORM_ADMIN_HEADER]: "s3cret" } }),
    );
  });

  // The operator opens this screen when something is already wrong. One
  // unhappy TeamDO must not blank the whole page.
  it("isolates one team's failure instead of failing the page", async () => {
    const agent = fetcher(async (input) =>
      input.includes("org_bad")
        ? new Response("nope", { status: 500 })
        : new Response(JSON.stringify({ agents: [] }), { status: 200 }),
    );
    const results = await fetchPlatformAgents(agent, "s3cret", [
      TEAM,
      { ...TEAM, teamId: "org_bad", slug: "bad" },
    ]);
    expect(results[0].error).toBeNull();
    expect(results[1].error).toContain("500");
    expect(results[1].agents).toEqual([]);
  });

  it("survives a thrown fetch the same way", async () => {
    const agent = fetcher(async () => {
      throw new Error("binding down");
    });
    const [result] = await fetchPlatformAgents(agent, "s3cret", [TEAM]);
    expect(result.error).toBe("binding down");
  });

  it("url-encodes a team id rather than splicing it in raw", async () => {
    const agent = fetcher(async () => new Response(JSON.stringify({ agents: [] })));
    await fetchPlatformAgents(agent, "s3cret", [{ ...TEAM, teamId: "org/1 2" }]);
    expect(agent.fetch).toHaveBeenCalledWith(
      "https://agent/admin/agents?teamId=org%2F1%202",
      expect.anything(),
    );
  });
});

describe("summarizePlatformAgents", () => {
  const rows = (...agents: Array<Partial<PlatformTeamAgents["agents"][number]>>) =>
    agents.map((agent) => ({
      name: "a",
      displayName: null,
      status: "active",
      purpose: null,
      taskCount: null,
      scheduleSummary: null,
      createdAt: null,
      suspendedAt: null,
      suspendedReason: null,
      ...agent,
    }));

  it("counts active, archived and failed teams", () => {
    const summary = summarizePlatformAgents([
      { ...TEAM, error: null, agents: rows({}, { status: "archived" }) },
      { ...TEAM, teamId: "org_2", error: "boom", agents: [] },
    ]);
    expect(summary).toMatchObject({ teams: 2, agents: 2, active: 1, archived: 1, failed: 1 });
  });

  // Suspension is its own column, not a status value, precisely so a builder
  // cannot clear an operator action by archiving. The summary has to agree:
  // a suspended-and-archived agent is reported as suspended.
  it("counts a suspended agent as suspended even when it is also archived", () => {
    const summary = summarizePlatformAgents([
      {
        ...TEAM,
        error: null,
        agents: rows({ status: "archived", suspendedAt: "2026-09-15T00:00:00.000Z" }),
      },
    ]);
    expect(summary.suspended).toBe(1);
    expect(summary.archived).toBe(0);
  });
});
