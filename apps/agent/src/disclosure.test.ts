import { describe, expect, it } from "vitest";
import {
  buildDisclosure,
  hasOperatorRunServer,
  hostOf,
  type KnownServer,
} from "./disclosure";

// The classification is a SAFETY CLAIM rendered on a public page, so it is
// tested the way vendor-url.ts is: by handing it the shapes that occur in
// production and the ones somebody would get wrong.

const PLATFORM: KnownServer = {
  id: "notion",
  label: "Notion",
  url: "https://mcp.notion.com/sse",
  origin: "platform",
};
const OPERATOR: KnownServer = {
  id: "acme-tools",
  label: "Acme Tools",
  url: "https://tools.acme.example/mcp?token=hunter2",
  origin: "operator",
};

const BASE = {
  knownServers: [PLATFORM, OPERATOR],
  tools: [],
  tasks: [],
  webhookEnabled: false,
  emailEnabled: false,
  slackEnabled: false,
  endUserMcp: false,
  browserAccess: "off" as const,
  egressHosts: [] as string[],
  sandbox: false,
};

describe("hostOf", () => {
  it("keeps the host and nothing else", () => {
    // The path and query are dropped because a pasted MCP URL can carry a
    // token in either, and this string is rendered publicly.
    expect(hostOf("https://tools.acme.example/mcp?token=hunter2")).toBe("tools.acme.example");
  });

  it("lowercases, so one host is not two rows", () => {
    expect(hostOf("https://MCP.Notion.com/sse")).toBe("mcp.notion.com");
  });

  it("is null rather than throwing on junk", () => {
    expect(hostOf("not a url")).toBeNull();
  });
});

describe("buildDisclosure", () => {
  it("names the operator-run server as such", () => {
    const d = buildDisclosure({ ...BASE, connectedVendorIds: ["acme-tools"] });
    expect(d.connections).toEqual([
      { id: "acme-tools", label: "Acme Tools", host: "tools.acme.example", origin: "operator" },
    ]);
    expect(hasOperatorRunServer(d)).toBe(true);
  });

  it("does not flag a vendor Stranded listed", () => {
    const d = buildDisclosure({ ...BASE, connectedVendorIds: ["notion"] });
    expect(d.connections[0]?.origin).toBe("platform");
    expect(hasOperatorRunServer(d)).toBe(false);
  });

  it("treats an unrecognised connection as operator-run, not as absent", () => {
    // The failure that matters: a connection nobody can see is exactly what
    // this page exists to prevent. Unknown falls to the more cautious side.
    const d = buildDisclosure({ ...BASE, connectedVendorIds: ["mystery"] });
    expect(d.connections).toHaveLength(1);
    expect(d.connections[0]).toEqual({
      id: "mystery",
      label: "mystery",
      host: "",
      origin: "operator",
    });
    expect(hasOperatorRunServer(d)).toBe(true);
  });

  it("sorts platform first so the flagged rows group at the end", () => {
    const d = buildDisclosure({ ...BASE, connectedVendorIds: ["acme-tools", "notion"] });
    expect(d.connections.map((c) => c.origin)).toEqual(["platform", "operator"]);
  });

  it("lists only triggers that are switched on, and chat always", () => {
    expect(buildDisclosure({ ...BASE, connectedVendorIds: [] }).triggers).toEqual(["Chat"]);
    const all = buildDisclosure({
      ...BASE,
      connectedVendorIds: [],
      webhookEnabled: true,
      emailEnabled: true,
      slackEnabled: true,
      endUserMcp: true,
      tasks: [{ name: "Morning", schedule: "0 8 * * *", timezone: "UTC", enabled: 1 }],
    }).triggers;
    expect(all).toEqual(["Chat", "Schedule", "Webhook", "Email", "Slack", "MCP"]);
  });

  it("leaves a paused schedule out of both the list and the trigger", () => {
    // A paused task does not run, and saying it does overstates the agent.
    const d = buildDisclosure({
      ...BASE,
      connectedVendorIds: [],
      tasks: [{ name: "Paused", schedule: "0 8 * * *", timezone: "UTC", enabled: 0 }],
    });
    expect(d.schedules).toEqual([]);
    expect(d.triggers).toEqual(["Chat"]);
  });

  it("never carries a task's prompt", () => {
    // Instructions are published by decision; a task prompt is not, and this
    // page must never leak text a builder was not told would be public.
    const d = buildDisclosure({
      ...BASE,
      connectedVendorIds: [],
      tasks: [{ name: "Morning", schedule: "0 8 * * *", timezone: "UTC", enabled: 1 }],
    });
    expect(JSON.stringify(d)).not.toContain("prompt");
    expect(d.schedules[0]).toEqual({ name: "Morning", schedule: "0 8 * * *", timezone: "UTC" });
  });
});

describe("the browser allowlist on a listing", () => {
  it("is published on the read rung, sorted", () => {
    const d = buildDisclosure({
      ...BASE,
      connectedVendorIds: [],
      browserAccess: "read",
      egressHosts: ["zeta.example", "alpha.example"],
    });
    expect(d.egressHosts).toEqual(["alpha.example", "zeta.example"]);
  });

  it("is EMPTY on the driven rung, however many hosts were declared", () => {
    // `drive` cannot be allowlisted - the model writes the navigation inside
    // TypeScript - so publishing a list there would advertise a restriction
    // nothing enforces. That is worse than publishing none.
    const d = buildDisclosure({
      ...BASE,
      connectedVendorIds: [],
      browserAccess: "drive",
      egressHosts: ["alpha.example"],
    });
    expect(d.egressHosts).toEqual([]);
  });
});
