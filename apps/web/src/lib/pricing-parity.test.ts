import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  INCLUDED_RUNS_PER_MONTH,
  OPERATOR_RUNS_PER_DAY,
  PRICE_PER_ACTIVE_END_USER_CENTS,
  PRICE_PER_RUN_CENTS,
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

  it("caps the org's own use at the same number", () => {
    expect(constantIn(AGENT_PRICING, "OPERATOR_RUNS_PER_DAY")).toBe(OPERATOR_RUNS_PER_DAY);
  });

  it("includes the same free tranche", () => {
    expect(constantIn(AGENT_PRICING, "INCLUDED_RUNS_PER_MONTH")).toBe(INCLUDED_RUNS_PER_MONTH);
  });

  it("gives a team no balance until one is pushed", () => {
    // No free credit (23 Sep 2026). The column's DEFAULT is not read at all
    // until `web` has pushed a real balance - see `credit_known`.
    expect(AGENT_TEAM).toMatch(/if \(!row\?\.credit_known\) return 0;/);
  });
});
