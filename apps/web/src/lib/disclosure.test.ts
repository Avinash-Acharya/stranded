import { describe, expect, it } from "vitest";
import { hasOperatorRunServer, parseDisclosure } from "./disclosure";

// A SNAPSHOT IS TEXT WRITTEN BY A PREVIOUS DEPLOY, so this parser's job is to
// survive shapes this deploy never wrote. The public listing page is a URL
// strangers land on; one that 500s because its stored JSON is a version
// behind is worse than one that renders a shorter page.

describe("parseDisclosure", () => {
  it("reads a full snapshot back", () => {
    const raw = JSON.stringify({
      connections: [{ id: "notion", label: "Notion", host: "mcp.notion.com", origin: "platform" }],
      tools: ["imap_list_unread"],
      schedules: [{ name: "Morning", schedule: "0 8 * * *", timezone: "UTC" }],
      triggers: ["Chat", "Schedule"],
      browserAccess: "read",
      egressHosts: ["example.com"],
      sandbox: true,
    });
    expect(parseDisclosure(raw)).toEqual({
      connections: [{ id: "notion", label: "Notion", host: "mcp.notion.com", origin: "platform" }],
      tools: ["imap_list_unread"],
      schedules: [{ name: "Morning", schedule: "0 8 * * *", timezone: "UTC" }],
      triggers: ["Chat", "Schedule"],
      browserAccess: "read",
      egressHosts: ["example.com"],
      sandbox: true,
    });
  });

  it("is null for a listing published before the column existed", () => {
    expect(parseDisclosure(null)).toBeNull();
  });

  it("is null rather than thrown on junk", () => {
    expect(parseDisclosure("{not json")).toBeNull();
    expect(parseDisclosure("[1,2,3]")).not.toBeNull();
  });

  it("treats an unrecognised origin as operator-run", () => {
    // The cautious side, matching the agent Worker's own rule. Anything that
    // is not explicitly a vendor Stranded listed gets the warning.
    const parsed = parseDisclosure(
      JSON.stringify({ connections: [{ id: "x", origin: "something-else" }] }),
    );
    expect(parsed?.connections[0]?.origin).toBe("operator");
    expect(hasOperatorRunServer(parsed)).toBe(true);
  });

  it("drops a connection with no id rather than rendering a blank row", () => {
    const parsed = parseDisclosure(JSON.stringify({ connections: [{ label: "Nameless" }] }));
    expect(parsed?.connections).toEqual([]);
  });

  it("defaults browser access to off rather than to whatever was stored", () => {
    // Failing open on a capability claim would tell a reader an agent can do
    // less than it can, which is the direction that matters here.
    expect(parseDisclosure(JSON.stringify({ browserAccess: "nonsense" }))?.browserAccess).toBe(
      "off",
    );
  });

  it("says no operator-run server when there is no disclosure at all", () => {
    // Absent is not the same as safe, but the page renders the whole band as
    // missing in that case rather than drawing an unwarranted warning.
    expect(hasOperatorRunServer(null)).toBe(false);
  });
});

describe("the browser allowlist in a snapshot", () => {
  it("is empty for a listing published before the field existed", () => {
    // Absent means unrestricted, which is what the page says in words. It
    // must never read as "restricted to nothing".
    expect(parseDisclosure(JSON.stringify({ browserAccess: "read" }))?.egressHosts).toEqual([]);
  });

  it("drops anything in the list that is not text", () => {
    const parsed = parseDisclosure(
      JSON.stringify({ egressHosts: ["example.com", 7, null] }),
    );
    expect(parsed?.egressHosts).toEqual(["example.com"]);
  });
});

describe("a server the customer never signs in to", () => {
  const one = (auth: string | undefined) =>
    parseDisclosure(JSON.stringify({ connections: [{ id: "x", host: "x.example", origin: "operator", auth }] }));

  it("is not flagged when it needs no sign-in or runs on the operator's key", () => {
    expect(hasOperatorRunServer(one("none"))).toBe(false);
    expect(hasOperatorRunServer(one("token"))).toBe(false);
  });

  it("is flagged for an OAuth server, and for an older snapshot with no type", () => {
    expect(hasOperatorRunServer(one("oauth"))).toBe(true);
    expect(hasOperatorRunServer(one(undefined))).toBe(true);
    expect(one("bogus")?.connections[0]?.auth).toBeUndefined();
  });
});
