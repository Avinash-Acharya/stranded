import { describe, expect, it } from "vitest";
import { slugCandidates, slugify } from "./team-slug";

describe("slugify", () => {
  it("lowercases and hyphenates a normal team name", () => {
    expect(slugify("Acme Corp")).toBe("acme-corp");
  });

  it("does not leave a leading or trailing hyphen", () => {
    expect(slugify("  !Acme Corp!  ")).toBe("acme-corp");
  });
});

describe("slugCandidates", () => {
  it("tries the plain slug first - an uncontested name is unchanged", () => {
    expect(slugCandidates("Acme Corp")[0]).toBe("acme-corp");
  });

  it("offers alternatives that keep the name recognisable", () => {
    const candidates = slugCandidates("Acme Corp");
    expect(candidates.length).toBeGreaterThan(1);
    for (const candidate of candidates.slice(1)) {
      expect(candidate.startsWith("acme-corp-")).toBe(true);
    }
  });

  it("is bounded - a contested name cannot spin the form forever", () => {
    expect(slugCandidates("Acme Corp").length).toBeLessThanOrEqual(4);
  });

  it("does not probe upward from a counter, so it discloses no team count", () => {
    // Two independent calls must not agree on the retries; a `-2`, `-3`
    // sequence would both leak how many teams share a name and collide with
    // every other person creating that name at the same moment.
    const a = slugCandidates("Acme Corp").slice(1);
    const b = slugCandidates("Acme Corp").slice(1);
    expect(a).not.toEqual(b);
  });

  it("never produces an empty segment for a name with no ASCII at all", () => {
    // "" is not a route segment: it would have made /api/mcp/t/ - an MCP
    // endpoint the team could never connect to.
    for (const candidate of slugCandidates("日本語")) {
      expect(candidate).not.toBe("");
      expect(candidate.startsWith("team")).toBe(true);
    }
  });

  it("every candidate is URL-safe, since the slug is a path segment", () => {
    for (const candidate of slugCandidates("Acme & Co. (2026)!")) {
      expect(candidate).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(encodeURIComponent(candidate)).toBe(candidate);
    }
  });
});
