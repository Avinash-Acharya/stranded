import { describe, expect, it } from "vitest";
import { mcpTeamUrl, selectMcpTeam, type McpMembership } from "./mcp-team";

const BASE = "https://stranded.example";

const acme: McpMembership = { organizationId: "org_acme", slug: "acme", role: "owner" };
const globex: McpMembership = { organizationId: "org_globex", slug: "globex", role: "member" };

describe("selectMcpTeam", () => {
  it("REGRESSION the two-team account that the old `length !== 1` check locked out", () => {
    // The team switcher (Aug 2026) made multi-team accounts normal, and this
    // is the exact case that then answered 400 "must belong to exactly one
    // team" - telling a user to leave a team in order to use the product.
    const chosen = selectMcpTeam({
      requestedSlug: "globex",
      memberships: [acme, globex],
      baseUrl: BASE,
    });
    expect(chosen).toEqual({ ok: true, teamId: "org_globex", role: "member", slug: "globex" });
  });

  it("carries that team's role, not the first membership's", () => {
    // Getting this wrong would hand an owner capability token to someone who
    // is only a member of the team they actually connected to.
    const chosen = selectMcpTeam({
      requestedSlug: "globex",
      memberships: [acme, globex],
      baseUrl: BASE,
    });
    expect(chosen.ok && chosen.role).toBe("member");
  });

  it("refuses a slug the caller has no membership row for", () => {
    const chosen = selectMcpTeam({
      requestedSlug: "acme",
      memberships: [globex],
      baseUrl: BASE,
    });
    expect(chosen.ok).toBe(false);
    expect(!chosen.ok && chosen.status).toBe(404);
  });

  it("does not distinguish a team that does not exist from one the caller is not in", () => {
    // Anyone holding any valid OAuth token can reach this endpoint, so a
    // different answer for the two cases would make it a slug-enumeration
    // probe. Both must produce the identical status and phrasing.
    const notAMember = selectMcpTeam({ requestedSlug: "acme", memberships: [globex], baseUrl: BASE });
    const noSuchTeam = selectMcpTeam({
      requestedSlug: "does-not-exist-anywhere",
      memberships: [globex],
      baseUrl: BASE,
    });
    expect(!notAMember.ok && notAMember.status).toBe(!noSuchTeam.ok && noSuchTeam.status);
    expect(!notAMember.ok && notAMember.error.startsWith('No team "')).toBe(true);
    expect(!noSuchTeam.ok && noSuchTeam.error.startsWith('No team "')).toBe(true);
  });

  it("resolves the unqualified endpoint for a sole membership", () => {
    const chosen = selectMcpTeam({ memberships: [acme], baseUrl: BASE });
    expect(chosen).toEqual({ ok: true, teamId: "org_acme", role: "owner", slug: "acme" });
  });

  it("breaks a tie with the active team, and only among teams the caller is in", () => {
    const chosen = selectMcpTeam({
      memberships: [acme, globex],
      activeOrganizationId: "org_globex",
      baseUrl: BASE,
    });
    expect(chosen.ok && chosen.teamId).toBe("org_globex");
  });

  it("never lets a stale active team select one the caller has left", () => {
    const chosen = selectMcpTeam({
      memberships: [acme, globex],
      activeOrganizationId: "org_they_were_removed_from",
      baseUrl: BASE,
    });
    expect(chosen.ok).toBe(false);
  });

  it("refuses rather than guessing when several teams and no tiebreak", () => {
    // Silently picking one would attach a terminal to the wrong team's
    // memory - the worst failure this product has.
    const chosen = selectMcpTeam({ memberships: [acme, globex], baseUrl: BASE });
    expect(chosen.ok).toBe(false);
    expect(!chosen.ok && chosen.status).toBe(400);
  });

  it("hands back working URLs in every refusal a member can act on", () => {
    // An MCP client prints this string in a terminal and nothing else, so
    // the error IS the recovery path.
    for (const chosen of [
      selectMcpTeam({ memberships: [acme, globex], baseUrl: BASE }),
      selectMcpTeam({ requestedSlug: "nope", memberships: [acme, globex], baseUrl: BASE }),
    ]) {
      expect(!chosen.ok && chosen.error).toContain(`${BASE}/api/mcp/t/acme`);
      expect(!chosen.ok && chosen.error).toContain(`${BASE}/api/mcp/t/globex`);
    }
  });

  it("tells an account in no teams what to do instead of answering a bare 400", () => {
    const chosen = selectMcpTeam({ memberships: [], baseUrl: BASE });
    expect(!chosen.ok && chosen.status).toBe(403);
    expect(!chosen.ok && chosen.error).toContain(BASE);
  });

  it("ignores case and stray whitespace in the path segment", () => {
    for (const requestedSlug of ["ACME", " acme ", "Acme"]) {
      expect(selectMcpTeam({ requestedSlug, memberships: [acme], baseUrl: BASE }).ok).toBe(true);
    }
  });

  it("treats an empty path segment as unqualified rather than as a missing team", () => {
    expect(selectMcpTeam({ requestedSlug: "", memberships: [acme], baseUrl: BASE }).ok).toBe(true);
    expect(selectMcpTeam({ requestedSlug: "   ", memberships: [acme], baseUrl: BASE }).ok).toBe(true);
  });
});

describe("mcpTeamUrl", () => {
  it("is the single spelling of the connect URL", () => {
    expect(mcpTeamUrl(BASE, "acme")).toBe("https://stranded.example/api/mcp/t/acme");
  });

  it("does not double the slash when the configured base URL has a trailing one", () => {
    expect(mcpTeamUrl("https://stranded.example/", "acme")).toBe(
      "https://stranded.example/api/mcp/t/acme",
    );
  });

  it("escapes a slug so it cannot break out of the path segment", () => {
    expect(mcpTeamUrl(BASE, "a/b")).toBe("https://stranded.example/api/mcp/t/a%2Fb");
  });
});
