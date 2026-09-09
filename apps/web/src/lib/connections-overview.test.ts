import { describe, expect, it } from "vitest";
import { agentTriggers, type AgentConnections } from "./connections-overview";

function agent(patch: Partial<AgentConnections> = {}): AgentConnections {
  return {
    name: "agent_default",
    displayName: "Default",
    isPrimary: true,
    webhook: { configured: false, enabled: false, lastFiredAt: null, tripped: false },
    email: {
      configured: false,
      enabled: false,
      address: "",
      available: true,
      lastFiredAt: null,
      tripped: false,
    },
    slack: {
      connected: false,
      enabled: false,
      workspaceName: null,
      available: true,
      lastFiredAt: null,
      tripped: false,
    },
    tools: [],
    vendors: [],
    ...patch,
  };
}

describe("agentTriggers", () => {
  // The point of the whole overview: an agent nobody has wired up says so,
  // rather than listing chat/schedule/MCP - which reach every agent and so
  // say nothing about this one.
  it("returns nothing for an agent with no inbound channel set up", () => {
    expect(agentTriggers(agent())).toEqual([]);
  });

  it("lists a configured webhook", () => {
    const [t] = agentTriggers(
      agent({ webhook: { configured: true, enabled: true, lastFiredAt: null, tripped: false } }),
    );
    expect(t.kind).toBe("webhook");
    expect(t.live).toBe(true);
    // A webhook URL carries its own secret, so it never travels to a
    // team-wide overview - it belongs on the agent's own page.
    expect(t.detail).toBeNull();
  });

  // The state this screen exists to surface. "Configured" and "will actually
  // fire" are different things, and a trigger someone believes is live and
  // is not is exactly what goes unnoticed.
  it("reports a disabled trigger as configured but not live", () => {
    const [t] = agentTriggers(
      agent({ webhook: { configured: true, enabled: false, lastFiredAt: null, tripped: false } }),
    );
    expect(t.live).toBe(false);
    expect(t.tripped).toBe(false);
  });

  it("reports a tripped breaker as not live, even while enabled", () => {
    const [t] = agentTriggers(
      agent({ webhook: { configured: true, enabled: true, lastFiredAt: null, tripped: true } }),
    );
    expect(t.live).toBe(false);
    expect(t.tripped).toBe(true);
  });

  it("shows the address for email and the workspace for Slack", () => {
    const triggers = agentTriggers(
      agent({
        email: {
          configured: true,
          enabled: true,
          address: "abc@stranded.page",
          available: true,
          lastFiredAt: null,
          tripped: false,
        },
        slack: {
          connected: true,
          enabled: true,
          workspaceName: "Acme",
          available: true,
          lastFiredAt: null,
          tripped: false,
        },
      }),
    );
    expect(triggers.map((t) => t.detail)).toEqual(["abc@stranded.page", "Acme"]);
  });

  // An agent whose address exists but whose platform has no EMAIL_DOMAIN
  // gets "" from the agent Worker rather than a bouncing address. Null here,
  // never an empty string rendered as a blank line.
  it("does not render an empty address", () => {
    const [t] = agentTriggers(
      agent({
        email: {
          configured: true,
          enabled: true,
          address: "",
          available: false,
          lastFiredAt: null,
          tripped: false,
        },
      }),
    );
    expect(t.detail).toBeNull();
  });

  it("keeps a fixed order so the list does not reshuffle between agents", () => {
    const all = agentTriggers(
      agent({
        webhook: { configured: true, enabled: true, lastFiredAt: null, tripped: false },
        email: {
          configured: true,
          enabled: true,
          address: "a@b.c",
          available: true,
          lastFiredAt: null,
          tripped: false,
        },
        slack: {
          connected: true,
          enabled: true,
          workspaceName: "Acme",
          available: true,
          lastFiredAt: null,
          tripped: false,
        },
      }),
    );
    expect(all.map((t) => t.kind)).toEqual(["webhook", "email", "slack"]);
  });
});
