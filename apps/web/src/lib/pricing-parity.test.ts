import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  INCLUDED_RUNS_PER_MONTH,
  PRICE_PER_ACTIVE_END_USER_CENTS,
  PRICE_PER_RUN_CENTS,
  WELCOME_CREDIT_CENTS,
} from "./pricing";

// THE ONE CHECK THAT STOPS TWO WORKERS DISAGREEING ABOUT MONEY.
//
// `apps/agent` carries its own copy of these numbers, because the spend gate
// runs where the turn runs and that Worker cannot read D1 (CLAUDE.md). The
// copy is deliberate; the DRIFT is not. If the price moves here and not
// there, the gate refuses at the wrong point - silently, in a direction
// nobody notices until an invoice or a support ticket says so.
//
// READ AS TEXT RATHER THAN IMPORTED, because the two apps are separate
// workspaces with separate module graphs and separate Cloudflare bindings;
// importing `apps/agent/src/team.ts` here would drag a Durable Object runtime
// into a web unit test. A regex over the source is ugly and costs nothing,
// and the thing it protects is the number on somebody's card.

const AGENT_PRICING = readFileSync(
  new URL("../../../agent/src/billable-runs.ts", import.meta.url),
  "utf8",
);
const AGENT_TEAM = readFileSync(
  new URL("../../../agent/src/team.ts", import.meta.url),
  "utf8",
);

function constantIn(source: string, name: string): number {
  const match = source.match(new RegExp(`export const ${name} = ([0-9_]+);`));
  if (!match) throw new Error(`${name} not found in the agent Worker's source`);
  return Number(match[1].replace(/_/g, ""));
}

describe("the agent Worker's copy of the price", () => {
  it("charges the same per active customer", () => {
    expect(constantIn(AGENT_PRICING, "PRICE_PER_ACTIVE_END_USER_CENTS")).toBe(
      PRICE_PER_ACTIVE_END_USER_CENTS,
    );
  });

  it("charges the same per run", () => {
    expect(constantIn(AGENT_PRICING, "PRICE_PER_RUN_CENTS")).toBe(PRICE_PER_RUN_CENTS);
  });

  it("includes the same free tranche", () => {
    expect(constantIn(AGENT_PRICING, "INCLUDED_RUNS_PER_MONTH")).toBe(INCLUDED_RUNS_PER_MONTH);
  });

  it("starts a team with the same welcome credit", () => {
    expect(constantIn(AGENT_PRICING, "WELCOME_CREDIT_CENTS")).toBe(WELCOME_CREDIT_CENTS);
  });

  it("defaults the mirrored column to that same welcome credit", () => {
    // The column's DEFAULT is what covers a team `web` has never pushed to -
    // every team that existed before the gate shipped. A DEFAULT that drifts
    // from the constant would hand those teams a different opening balance
    // from the one their wallet says they have.
    const match = AGENT_TEAM.match(
      /ADD COLUMN credit_cents INTEGER NOT NULL DEFAULT ([0-9]+)/,
    );
    expect(match).not.toBeNull();
    expect(Number(match?.[1])).toBe(WELCOME_CREDIT_CENTS);
  });
});
