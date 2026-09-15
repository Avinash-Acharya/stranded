import { describe, expect, it } from "vitest";
import { mcpTeamUrl } from "./mcp-team";
import { endUserMcpUrl } from "./mcp-end-user";
import { relativeTime } from "./my-agents-client";

describe("endUserMcpUrl", () => {
  it("builds the per-operator endpoint", () => {
    expect(endUserMcpUrl("https://stranded.page", "acme")).toBe(
      "https://stranded.page/api/mcp/u/acme",
    );
  });

  it("tolerates a trailing slash on the origin", () => {
    // Same normalisation `mcpTeamUrl` does - this URL is copied into somebody's
    // editor config, so a double slash is a support ticket, not a cosmetic bug.
    expect(endUserMcpUrl("https://stranded.page/", "acme")).toBe(
      "https://stranded.page/api/mcp/u/acme",
    );
  });

  it("encodes the slug", () => {
    expect(endUserMcpUrl("https://stranded.page", "a b")).toBe(
      "https://stranded.page/api/mcp/u/a%20b",
    );
  });

  it("can never collide with a builder's endpoint for the same team", () => {
    // The two carry different token types and advertise different tools - one
    // reaches a team's shared memory, the other reaches one customer's own
    // instances. A person who is both a builder and a customer of the same
    // team connects both, and their editor must not treat them as one server.
    const slug = "acme";
    expect(endUserMcpUrl("https://stranded.page", slug)).not.toBe(
      mcpTeamUrl("https://stranded.page", slug),
    );
  });
});

describe("relativeTime", () => {
  // SQLite writes `YYYY-MM-DD HH:MM:SS` with no timezone marker, and it is
  // UTC. `new Date()` reads that shape as LOCAL time, so a naive parse is
  // wrong by the viewer's offset - which in India is 5h30m, i.e. every
  // "just now" would read as "5h ago". The Z is what fixes it.
  const iso = (msAgo: number) =>
    new Date(Date.now() - msAgo).toISOString().replace("T", " ").slice(0, 19);

  it("says never when there is nothing", () => {
    expect(relativeTime(null)).toBe("never");
  });

  it("reads a SQLite timestamp as UTC, not as local time", () => {
    expect(relativeTime(iso(5_000))).toBe("just now");
  });

  it("steps up through minutes, hours and days", () => {
    expect(relativeTime(iso(5 * 60_000))).toBe("5m ago");
    expect(relativeTime(iso(3 * 3_600_000))).toBe("3h ago");
    expect(relativeTime(iso(4 * 86_400_000))).toBe("4d ago");
  });

  it("falls back to a date once it is old enough for 'd ago' to stop helping", () => {
    expect(relativeTime(iso(200 * 86_400_000))).toMatch(/\d/);
    expect(relativeTime(iso(200 * 86_400_000))).not.toContain("ago");
  });

  it("never reports a future timestamp as a negative age", () => {
    // Clock skew between the Durable Object and the browser is real and
    // small; "-1m ago" is the kind of detail that makes a page look broken.
    expect(relativeTime(iso(-60_000))).toBe("just now");
  });

  it("degrades to 'unknown' rather than 'Invalid Date' on a malformed value", () => {
    expect(relativeTime("not a date")).toBe("unknown");
  });
});
