import { describe, expect, it, vi } from "vitest";
import {
  SANDBOX_RUNS_PER_DAY,
  sandboxAccessFromRow,
  sandboxAllowed,
  sandboxLimitMessage,
} from "./sandbox-access";

describe("sandboxAccessFromRow", () => {
  it("defaults closed for a row that predates the column", () => {
    expect(sandboxAccessFromRow(null)).toBe(false);
    expect(sandboxAccessFromRow({})).toBe(false);
    expect(sandboxAccessFromRow({ sandbox_access: null })).toBe(false);
  });

  it("is on only for exactly 1", () => {
    expect(sandboxAccessFromRow({ sandbox_access: 1 })).toBe(true);
    expect(sandboxAccessFromRow({ sandbox_access: 0 })).toBe(false);
    // Not truthiness: a stray 2 from some future write must not read as a
    // grant. The column is a boolean and 1 is the only true value.
    expect(sandboxAccessFromRow({ sandbox_access: 2 })).toBe(false);
  });
});

describe("sandboxAllowed", () => {
  it("needs both halves", async () => {
    const yes = () => Promise.resolve(true);
    const no = () => Promise.resolve(false);
    await expect(sandboxAllowed({ agentGranted: true, teamHasAddon: yes })).resolves.toBe(true);
    await expect(sandboxAllowed({ agentGranted: true, teamHasAddon: no })).resolves.toBe(false);
    await expect(sandboxAllowed({ agentGranted: false, teamHasAddon: yes })).resolves.toBe(false);
  });

  it("does not ask the team when the agent was never granted", async () => {
    // Cheapest-and-most-decisive first. The agent grant is already in
    // memory; the add-on is an RPC. On the overwhelming majority of turns
    // - every agent nobody switched this on for - this must cost nothing.
    const teamHasAddon = vi.fn(() => Promise.resolve(true));
    await sandboxAllowed({ agentGranted: false, teamHasAddon });
    expect(teamHasAddon).not.toHaveBeenCalled();
  });
});

describe("the ceiling", () => {
  it("is tight enough that two busy teams cannot clear the month in a day", () => {
    // The whole ACCOUNT gets 25 GiB-hours of container memory included per
    // month. At the 60s sleep the sandbox Worker sets, this ceiling is at
    // most ~3.4 hours of uptime per team per day. That is the number to
    // re-derive before anybody loosens this, not a taste preference.
    expect(SANDBOX_RUNS_PER_DAY).toBeLessThanOrEqual(200);
  });

  it("tells the model what to do instead, not just that it failed", () => {
    // The limit is ours, not the builder's mistake, so the refusal has to
    // leave a scheduled run able to finish with what it already has.
    const message = sandboxLimitMessage();
    expect(message).toContain(String(SANDBOX_RUNS_PER_DAY));
    expect(message.toLowerCase()).toContain("say that");
  });
});
