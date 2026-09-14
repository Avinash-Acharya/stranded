import { describe, expect, it } from "vitest";
import { instanceKeyFor, ownerInstance, parseInstanceKey } from "./agent-instance";

describe("instanceKeyFor / ownerInstance", () => {
  it("owner instance key is byte-identical to the pre-existing `${teamId}:${name}` format", () => {
    // Every call site across server.ts/mcp-server.ts computed this literally
    // before this module existed - changing this formula changes which
    // Durable Object every agent created before this file existed resolves
    // to. That must never happen.
    expect(instanceKeyFor(ownerInstance("team_dev", "agent_default"))).toBe(
      "team_dev:agent_default",
    );
  });

  it("end-user instance key is disjoint from any owner-instance key", () => {
    const owner = instanceKeyFor(ownerInstance("team_dev", "support-bot"));
    const forUser = instanceKeyFor({
      teamId: "team_dev",
      definitionName: "support-bot",
      endUserId: "eu_123",
    });
    expect(forUser).not.toBe(owner);
    expect(forUser).toBe("team_dev:support-bot:u:eu_123");
  });

  it("rejects a teamId containing ':'", () => {
    expect(() => instanceKeyFor(ownerInstance("team:evil", "agent_default"))).toThrow();
  });

  it("rejects a definitionName containing ':'", () => {
    expect(() => instanceKeyFor(ownerInstance("team_dev", "agent:evil"))).toThrow();
  });
});

describe("parseInstanceKey", () => {
  it("round-trips an owner instance", () => {
    const ref = ownerInstance("team_dev", "agent_default");
    expect(parseInstanceKey(instanceKeyFor(ref))).toEqual(ref);
  });

  it("round-trips an end-user instance", () => {
    const ref = { teamId: "team_dev", definitionName: "support-bot", endUserId: "eu_123" };
    expect(parseInstanceKey(instanceKeyFor(ref))).toEqual(ref);
  });

  it("preserves an end-user id that itself contains ':'", () => {
    const ref = { teamId: "team_dev", definitionName: "support-bot", endUserId: "eu:weird:id" };
    expect(parseInstanceKey(instanceKeyFor(ref))).toEqual(ref);
  });

  it("a two-segment key never parses as an end-user instance", () => {
    expect(parseInstanceKey("team_dev:agent_default").endUserId).toBeNull();
  });
});
