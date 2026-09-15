import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  isReservedSlug,
  LITERAL_ROUTE_SLUGS,
  RESERVED_TEAM_SLUGS,
  slugCandidates,
  slugify,
} from "./team-slug";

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

  it("never offers a reserved slug bare, but keeps the typed name", () => {
    // A team really called "Chat" is a legitimate name, so it is suffixed
    // rather than refused - but the bare slug must never be offered, since
    // /chat is a real route and its agents would be unreachable.
    const candidates = slugCandidates("Chat");
    expect(candidates).not.toContain("chat");
    for (const candidate of candidates) {
      expect(candidate.startsWith("chat-")).toBe(true);
      expect(isReservedSlug(candidate)).toBe(false);
    }
  });

  it("leaves an unreserved name completely alone", () => {
    expect(slugCandidates("Acme Corp")[0]).toBe("acme-corp");
  });
});

describe("RESERVED_TEAM_SLUGS", () => {
  it("covers every top-level route that exists in app/ today", () => {
    // The list is hand-maintained, so this is the thing that notices when a
    // new top-level route ships without being reserved - the failure mode
    // otherwise is silent and lands on one unlucky team. Dynamic segments
    // ([team]) and files (page.tsx, globals.css) are not path collisions.
    // Dot-directories are deliberately NOT skipped - .well-known is a real
    // path segment, and this assertion is what caught it missing from the
    // list when it was first written.
    const appDir = join(__dirname, "..", "app");
    const routes = readdirSync(appDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("["))
      .map((entry) => entry.name);
    expect(routes.length).toBeGreaterThan(0);
    for (const route of routes) {
      expect(isReservedSlug(route), `/${route} is a route but not a reserved slug`).toBe(true);
    }
  });

  it("holds the impersonation-bait words that are not routes", () => {
    // These are reserved for a different reason from the routes above (a URL
    // on our apex that reads as ours), so losing them would not be caught by
    // the route sweep.
    for (const slug of ["admin", "security", "billing", "support", "verify"]) {
      expect(isReservedSlug(slug)).toBe(true);
    }
  });

  it("is made of things slugify() can actually produce", () => {
    // A reserved word that no name can slugify to is dead weight, and worse,
    // hides a typo (an entry with an underscore or capital would never match).
    // The documented exceptions are the literal route segments, which exist
    // for the server-side check rather than for anything slugify() builds.
    for (const slug of RESERVED_TEAM_SLUGS) {
      if (LITERAL_ROUTE_SLUGS.has(slug)) continue;
      expect(slugify(slug)).toBe(slug);
    }
  });

  it("marks every literal-route entry as one, so the guard above stays honest", () => {
    // Guards the exemption itself: an entry added to LITERAL_ROUTE_SLUGS that
    // slugify() *can* produce would silently excuse a real typo.
    for (const slug of LITERAL_ROUTE_SLUGS) {
      expect(RESERVED_TEAM_SLUGS.has(slug)).toBe(true);
      expect(slugify(slug)).not.toBe(slug);
    }
  });
});
