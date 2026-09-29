import type { SqlTaggedTemplate } from "./team-agents";

/**
 * WHAT STRANDED BILLS A BUILDER FOR (21 Sep 2026). Layer 1's meter.
 *
 * WHY THIS EXISTS AT ALL, when `end_user_entitlement_event` in D1 already
 * records every customer who ever paid. Because that table is written from a
 * webhook the BUILDER configures, signed with a secret the BUILDER pastes,
 * carrying events from a processor account the BUILDER owns - and Stranded
 * never sees the money (CLAUDE.md: no aggregator, inbound webhooks only). It
 * is an excellent record of what a builder told us happened. It is not
 * something to send them an invoice against, and the three ways it bends are
 * not exotic:
 *
 *   1. Declare no pricing tiers. `team_agents.metered` goes false, every
 *      customer runs free and unmetered, and not one entitlement row is ever
 *      written - while the agents keep running on our Durable Objects. A
 *      builder selling to ten clients they already trust has no use for a run
 *      meter and loses nothing by skipping it.
 *   2. Paste a TEST-mode signing secret. Test events are real events with
 *      real signatures and no money behind them, so the ledger is writable
 *      fiction in either direction.
 *   3. Never connect the webhook at all, and gate access some other way.
 *
 * None of that is an attack; it is what the design permits, and a price that
 * can be zeroed by declining to configure something is not a price. So the
 * thing we charge for is the thing WE observe: runs that happened on our
 * infrastructure, counted where they happen, by us.
 *
 * WHY IT LIVES IN TeamDO AND NOT IN D1, the same answer `allowance.ts` gives:
 * this is written on the hot path of every turn and `apps/agent` cannot read
 * or write D1 at all. It is also the only place that sees every agent of a
 * team at once, which is what "how much did this BUILDER use" needs.
 *
 * ONE ROW PER (MONTH, END USER), which is what makes both questions this has
 * to answer a single query instead of two tables:
 *
 *   - "how many runs" is SUM(runs)
 *   - "how many active end users" is COUNT(*) minus the builder's own row
 *
 * The second is why this is not simply a counter. A count of DISTINCT people
 * cannot be recovered from a total, it has to be accumulated as a set, and a
 * set of ids keyed by month is the cheapest form of that which also expires
 * on its own - last month's rows stop being selected the moment the month
 * changes, with nothing to reset and no cron to reset it.
 *
 * THE BUILDER'S OWN RUNS USE A SENTINEL `end_user_id` OF '' rather than NULL.
 * SQLite treats NULLs as distinct inside a PRIMARY KEY, so a nullable column
 * here would write a brand-new row for every single turn the builder took -
 * the one place this repo's usual "NULLs are distinct" trick is a bug rather
 * than a feature (compare `grantKey`/`entryKey` in apps/web, which want
 * exactly that behaviour).
 *
 * NOTHING PRUNES THIS. One row per customer per month is a rounding error
 * next to `run_outcomes`, and the rows are the evidence behind an invoice -
 * the last thing that should age out on a timer. Revisit if a team ever has
 * tens of thousands of monthly customers, which would be a happy problem.
 */

/** 'YYYY-MM', always UTC. A billing month that moves with the reader's time
 *  zone is one where a run near midnight lands in whichever month the server
 *  that happened to answer felt like. */
export function billingMonth(now: number): string {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** The builder's own instance, as stored. See the header on why not NULL. */
export const BUILDER_SENTINEL = "";

export interface BillableUsage {
  month: string;
  /** Every run on this team in the month, the builder's own included. */
  runs: number;
  /** Runs taken by the builder and their teammates on their own instances. */
  builderRuns: number;
  /** DISTINCT customers who ran anything this month. The number the price is
   *  quoted against - "active", observed by us, with no claim about whether
   *  they paid the builder, which is not ours to know. */
  activeEndUsers: number;
}

interface UsageRow {
  end_user_id: string;
  runs: number;
}

/**
 * Count one run. Called from `beforeTurn`, which is the only chokepoint all
 * seven triggers pass through - the same reason the suspension check sits
 * there rather than at each trigger.
 *
 * COUNTS THE REFUSED TURNS TOO, deliberately, and this is the one judgement
 * call in the file. A turn refused by a rate limit still woke a Durable
 * Object, still ran the context providers, and still cost us; what it did not
 * cost is the model call, which is on the builder's key and never ours. Since
 * the thing being billed is our infrastructure rather than their tokens, the
 * honest thing to count is the wake-up. If the price ever moves to something
 * token-shaped this is the line to revisit.
 */
export function recordBillableRun(
  sql: SqlTaggedTemplate,
  endUserId: string | null,
  now = Date.now(),
): void {
  const month = billingMonth(now);
  const who = endUserId ?? BUILDER_SENTINEL;
  sql`
    INSERT INTO billable_run (month, end_user_id, runs, first_at, last_at)
    VALUES (${month}, ${who}, 1, ${now}, ${now})
    ON CONFLICT(month, end_user_id) DO UPDATE SET
      runs = runs + 1, last_at = ${now}
  `;
}

/** Fold the month's rows into the three numbers an invoice needs. Pure, so
 *  the arithmetic behind a bill is testable without a Durable Object - the
 *  same stance `summariseWallet` and `summariseLedger` take in apps/web. */
export function summariseBillableRuns(rows: UsageRow[], month: string): BillableUsage {
  let runs = 0;
  let builderRuns = 0;
  let activeEndUsers = 0;
  for (const row of rows) {
    runs += row.runs;
    if (row.end_user_id === BUILDER_SENTINEL) builderRuns += row.runs;
    else activeEndUsers += 1;
  }
  return { month, runs, builderRuns, activeEndUsers };
}

export function getBillableUsage(
  sql: SqlTaggedTemplate,
  month: string,
): BillableUsage {
  // An org member's runs as a customer are the builder's own (25 Sep 2026),
  // read at query time so a member marked late is excluded for the whole
  // month, not only from their next run.
  const rows = sql<UsageRow>`
    SELECT CASE WHEN m.end_user_id IS NULL THEN b.end_user_id ELSE ${BUILDER_SENTINEL} END AS end_user_id,
           b.runs AS runs
    FROM billable_run b LEFT JOIN member_end_user m ON m.end_user_id = b.end_user_id
    WHERE b.month = ${month}
  `;
  return summariseBillableRuns(rows, month);
}

/**
 * THE SPEND GATE'S ARITHMETIC (21 Sep 2026), and the one place in this Worker
 * that knows a price.
 *
 * DUPLICATED FROM `apps/web/src/lib/pricing.ts` ON PURPOSE. The two Workers
 * do not share a module graph, and the gate has to run where the turn runs -
 * `agent` cannot read D1 (CLAUDE.md), so it cannot ask `web` what a run costs
 * without putting a network call on the hot path of every message. This is
 * the same trade the low-balance threshold already makes across the two
 * Workers, with the same rule: the copy that guards the work is authoritative
 * for refusing, and `web`'s copy is authoritative for the invoice.
 * `apps/web/src/lib/pricing-parity.test.ts` fails if they drift.
 */
export const PRICE_PER_ACTIVE_END_USER_CENTS = 200;
export const PRICE_PER_RUN_CENTS = 1;
export const INCLUDED_RUNS_PER_MONTH = 10_000;


/** What this month has cost the builder so far, in cents. */
export function accruedCents(usage: BillableUsage): number {
  const endUsers = Math.max(0, usage.activeEndUsers) * PRICE_PER_ACTIVE_END_USER_CENTS;
  const runs = Math.max(0, usage.runs - INCLUDED_RUNS_PER_MONTH) * PRICE_PER_RUN_CENTS;
  return endUsers + runs;
}

/**
 * May this team keep running?
 *
 * STRICTLY GREATER, not `>=`. A team with no credit and no accrual - which is
 * every team that has never had a customer and never passed the included runs
 * - is allowed, and that is the overwhelmingly common case. A gate that
 * refused at zero-against-zero would switch the product off for everybody the
 * day it shipped.
 *
 * `creditCents` is pushed from `web` (the wallet lives in D1) and is stale by
 * however long ago the last push was. Stale in the builder's favour: a
 * top-up pushes immediately, so the number only ever lags downward between a
 * settlement and the next page view.
 */
export function withinCredit(usage: BillableUsage, creditCents: number): boolean {
  return accruedCents(usage) <= creditCents;
}

/**
 * THE OPERATOR CAP (owner, 29 Sep 2026). A team's own runs - the builder's
 * chat outside setup, their own schedules and triggers, and any member using
 * an agent as a customer - are free on Stranded's bill (`member_end_user`,
 * the '' sentinel above), which made the harness a free personal assistant
 * for anyone who never went live, or went live and kept using it themselves.
 * So they are capped, per team per UTC day, low enough to test with and too
 * low to live on. Setup chat and continuations are not counted (admitTurn).
 *
 * Check and increment in one statement pair with no await between them, same
 * as `consumeRun`: "may I?" then acting on it is one free run per tab.
 */
export const OPERATOR_RUNS_PER_DAY = 25;

export function takeOperatorRun(sql: SqlTaggedTemplate, now = Date.now(), cap = OPERATOR_RUNS_PER_DAY): boolean {
  const day = new Date(now).toISOString().slice(0, 10);
  const used = sql<{ runs: number }>`SELECT runs FROM operator_run WHERE day = ${day}`[0]?.runs ?? 0;
  if (used >= cap) return false;
  sql`
    INSERT INTO operator_run (day, runs) VALUES (${day}, 1)
    ON CONFLICT(day) DO UPDATE SET runs = runs + 1
  `;
  sql`DELETE FROM operator_run WHERE day < ${day}`;
  return true;
}
