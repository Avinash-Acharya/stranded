/**
 * WHAT STRANDED CHARGES A BUILDER, and the arithmetic that turns a month of
 * observed usage into a number of cents (21 Sep 2026).
 *
 * WHY THIS IS NOT "$2 PER ACTIVE PAYING END USER", which is what the pricing
 * doc of 20 Sep 2026 said. Because "paying" is not a fact Stranded can
 * observe. Money never flows through us (CLAUDE.md: no aggregator, inbound
 * webhooks only), so everything we know about who paid a builder arrives from
 * a webhook that builder configured, signed with a secret they pasted, from a
 * processor account they own. A builder who declares no pricing tiers at all
 * writes ZERO entitlement rows and keeps running agents on our Durable
 * Objects for nothing - and that is not an exploit, it is the design working
 * as specified. A price that is zeroed by declining to configure something is
 * not a price. `apps/agent/src/billable-runs.ts` has the long version.
 *
 * SO THE PRICE IS QUOTED AGAINST WHAT WE OBSERVE: active end users, meaning
 * distinct people who actually ran something on our infrastructure this
 * month, counted by us where it happens. "Active" is deliberately a weaker
 * claim than "paying" - it says nothing about whether the builder got paid,
 * which is not ours to know and never will be.
 *
 * WHY THERE IS STILL A PER-USER LINE AT ALL, rather than pricing runs
 * outright. Because a builder's bill should track their business rather than
 * their implementation: an agent that answers in one turn should not cost a
 * quarter of one that takes four, and per-run pricing quietly penalises
 * exactly the thoughtful, multi-step work this harness exists for. The runs
 * line exists underneath it as a floor, for the shape the per-user price
 * cannot see: the builder with zero customers running the harness for their
 * own team, which was free under every version of this model until today.
 *
 * ONE CURRENCY, USD minor units, integer. Same stance as `walletEntry`.
 *
 * NOT DERIVED FROM ANYTHING AND DELIBERATELY BORING. These are four numbers
 * a founder changes by editing four numbers. There is no per-team override,
 * no discount table and no grandfathering - when one of those is genuinely
 * needed it will be needed in a specific shape, and inventing that shape now
 * means maintaining a pricing engine for a product with zero paying builders
 * (the doc's §7: five builder conversations have not happened yet).
 */

/** Cents per distinct end user who ran anything this month. */
export const PRICE_PER_ACTIVE_END_USER_CENTS = 200;

/** Cents per run, over the included allowance. The floor under a builder with
 *  no customers - see the header. */
export const PRICE_PER_RUN_CENTS = 1;

/** Runs included before `PRICE_PER_RUN_CENTS` starts, per month, per team.
 *  Sized so ordinary building - a few agents, a handful of schedules, real
 *  testing - stays inside it and only sustained unattended use pokes out.
 *  At the 10-minute schedule floor one saturated task is ~4,300 runs/month,
 *  so this is roughly "two agents on a tight schedule, free". */
export const INCLUDED_RUNS_PER_MONTH = 10_000;

/**
 * WHAT A NEW TEAM STARTS WITH (21 Sep 2026), written into the wallet once and
 * then behaving like any other movement.
 *
 * A REAL LEDGER ROW, not a number added to the balance at read time. A
 * balance that is a sum plus a constant is one that disagrees with its own
 * history, and the first support conversation about it is unanswerable. As a
 * row it shows up as "Welcome credit" and the arithmetic stays one SUM.
 *
 * Matched by the `credit_cents` DEFAULT in apps/agent's TeamDO, which is what
 * covers a team nobody has pushed to yet. `pricing-parity.test.ts` fails if
 * the two drift.
 */
export const WELCOME_CREDIT_CENTS = 500;

export interface MonthUsage {
  runs: number;
  activeEndUsers: number;
}

export interface MonthCharge {
  /** What the builder owes for the month, in USD cents. Never negative. */
  totalCents: number;
  endUserCents: number;
  runCents: number;
  /** Runs that fell outside `INCLUDED_RUNS_PER_MONTH`. Shown on the bill,
   *  because "you were charged for runs" is unreadable without it. */
  billableRuns: number;
}

/**
 * Price one month. Pure, and that is the whole point: the arithmetic behind a
 * bill is the last thing that should require a database and a Durable Object
 * to exercise - the same stance `summariseWallet` and `summariseLedger` take,
 * for the same reason stated in `entitlements.ts`.
 *
 * THE TWO LINES ADD RATHER THAN TAKE A MAXIMUM. A builder with customers AND
 * heavy unattended use is doing both things and the bill says so; picking the
 * larger of the two would mean a team's own automation is free as long as
 * they also have one customer, which is the hole this was written to close.
 */
export function priceMonth(usage: MonthUsage): MonthCharge {
  const endUserCents = Math.max(0, usage.activeEndUsers) * PRICE_PER_ACTIVE_END_USER_CENTS;
  const billableRuns = Math.max(0, usage.runs - INCLUDED_RUNS_PER_MONTH);
  const runCents = billableRuns * PRICE_PER_RUN_CENTS;
  return {
    totalCents: endUserCents + runCents,
    endUserCents,
    runCents,
    billableRuns,
  };
}

/** Prose for the one line on a builder's billing page. Lives here so the
 *  number and the sentence describing it cannot drift - the same trade
 *  `free-pro.ts` makes with its three spellings of one date. */
export function describePrice(): string {
  const perUser = (PRICE_PER_ACTIVE_END_USER_CENTS / 100).toFixed(2);
  return (
    `$${perUser} per active customer per month, plus $${(PRICE_PER_RUN_CENTS / 100).toFixed(2)} ` +
    `per run after the first ${INCLUDED_RUNS_PER_MONTH.toLocaleString("en-US")}.`
  );
}
