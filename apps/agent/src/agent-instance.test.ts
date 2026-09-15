import { describe, expect, it } from "vitest";
import {
  instanceKeyFor,
  instanceScopeName,
  isEndUserScopeName,
  ownerInstance,
  parseInstanceKey,
} from "./agent-instance";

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

describe("instanceScopeName / isEndUserScopeName", () => {
  it("the owner instance's scope is the bare definition name", () => {
    // Every grant a builder has already connected lives under
    // `/a/<definitionName>` (mcp-oauth-provider.ts's agentOAuthScope). If
    // this ever returns anything else, every existing connection in
    // production is orphaned at once.
    expect(instanceScopeName(ownerInstance("team_dev", "support-bot"))).toBe("support-bot");
  });

  it("an end user gets their own shelf under the same agent", () => {
    expect(
      instanceScopeName({
        teamId: "team_dev",
        definitionName: "support-bot",
        endUserId: "eu_123",
      }),
    ).toBe("support-bot/u/eu_123");
  });

  it("the end-user shelf nests under the builder's, so one prefixed delete sweeps both", () => {
    // What TeamDO.purgeAgentOAuthGrants relies on when an agent is deleted.
    const owner = instanceScopeName(ownerInstance("team_dev", "support-bot"));
    const forUser = instanceScopeName({
      teamId: "team_dev",
      definitionName: "support-bot",
      endUserId: "eu_123",
    });
    expect(forUser.startsWith(`${owner}/`)).toBe(true);
  });

  it("classifies both shapes, which is what decides the legacy-grant fallback", () => {
    expect(isEndUserScopeName("support-bot")).toBe(false);
    expect(isEndUserScopeName("support-bot/u/eu_123")).toBe(true);
  });

  it("does not mistake a neighbouring agent's shelf for an end user's", () => {
    // `/a/support-bot` and `/a/support-bot-v2` are different agents, not an
    // agent and one of its visitors.
    expect(isEndUserScopeName("support-bot-v2")).toBe(false);
  });

  it("an end-user id containing '/' still classifies as an end-user scope", () => {
    // Nothing mints one - end_user.id is a crypto.randomUUID() - but the
    // classifier must not degrade toward the permissive answer if one ever
    // appeared, because the permissive answer is "read the builder's grant".
    expect(isEndUserScopeName("support-bot/u/eu/weird")).toBe(true);
  });
});
