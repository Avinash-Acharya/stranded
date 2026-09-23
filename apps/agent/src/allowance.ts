import type { SqlTaggedTemplate } from "./team-agents";

/**
 * THE METER (17 Sep 2026). What a customer has left, and the one place a run
 * is subtracted from it.
 *
 * WHY THIS LIVES IN TeamDO AND NOT IN D1. D1 holds the money record - every
 * payment the builder's processor told us about, in
 * `end_user_entitlement_event`. That table is written a handful of times per
 * customer per year and read by a human. A *counter* is the opposite shape:
 * written on every single turn, read before every single turn, and never
 * interesting on its own. Putting it in D1 would mean a cross-worker write on
 * the hot path of every conversation, and `apps/agent` does not read D1 at all
 * (CLAUDE.md). So the money record and the counter are two different stores on
 * purpose, and the direction of travel between them is one-way: a grant is
 * PUSHED here when a payment lands, and consumption never travels back.
 *
 * ONE ROW PER GRANT, NOT ONE ROW PER CUSTOMER. The tempting shape is a single
 * row holding `granted` and `used`, recomputed whenever a payment arrives. It
 * is wrong in a way that only shows up in the second month: `granted` would
 * have to drop when last month's allowance expires, while `used` kept climbing
 * from the beginning of time, and the difference between them would stop
 * meaning anything. Storing the grants themselves instead makes the expiry do
 * all the work - an expired row simply stops being counted, carrying its own
 * `used` out of the sum with it. That is the same arithmetic `summariseLedger`
 * does on the D1 side, which is not a coincidence; it is what keeps the two
 * halves agreeing on the word "remaining".
 *
 * It also means a subscription, a prepaid pack and a free tier need no special
 * cases here whatsoever. They differ only in what `expires_at` holds, exactly
 * as they differ only in `period` on the plan (CLAUDE.md's one-mechanism rule).
 *
 * NOTHING IN THIS FILE RESETS ANYTHING ON A SCHEDULE, and there is no cron
 * anywhere near it. A customer's allowance "renews" because a renewal payment
 * arrived and pushed a new row. If the payment never comes, the old row
 * expires and the balance goes to zero on its own. That is the whole cutoff
 * mechanism, and it is why a failed charge needs no separate lockout path -
 * see `end-user-entitlement`'s note on dunning.
 *
 * THE COUNTER IS AUTHORITATIVE AND THE LEDGER IS NOT, for consumption. If this
 * Durable Object's storage were ever lost, the grants can be re-pushed from D1
 * but the `used` counts cannot be reconstructed - `run_outcomes` is not a
 * substitute, because it has no notion of which grant a run was drawn from and
 * includes runs from before metering existed. The failure mode is that
 * customers get their runs back, which is the right way round for that to
 * fail.
 *
 * THERE IS NO AUTOMATIC CHARGE AND THERE CANNOT BE ONE. "Auto top-up" in this
 * product means the offer finds the customer, not that the product finds their
 * card: Stranded holds no API key for any processor and initiates no payment
 * (CLAUDE.md - inbound webhooks only). What is automatic is the fall-through -
 * a `once` tier never expires, so the meter spends the perishable monthly
 * grant first and lands on the pack by itself, with no configuration and no
 * special case in `consumeRun`. What stays manual is one click through to the
 * operator's own checkout, because the alternative is a product that moves
 * money without being licensed to. See apps/web's `top-up.tsx` for the full
 * version of this, next to the UI it governs.
 *
 * Same DDL-in-team.ts / logic-here split as run-outcomes.ts and
 * activity-log.ts, for the same reason: this repo's vitest has no
 * @cloudflare/vitest-pool-workers, so the arithmetic that decides whether
 * somebody may speak to an agent is tested against real embedded SQLite
 * instead of a mocked Durable Object.
 */

export interface AllowanceGrant {
  /** The SAME key D1's ledger used for this grant, which is what makes
   *  pushing one twice a no-op. A renewal arriving over two webhook
   *  deliveries (Stripe retries for three days) must not hand out two
   *  months, and the primary key is what guarantees that here rather than a
   *  check somebody could forget to write. */
  grantKey: string;
  endUserId: string;
  agentName: string;
  /** Display only - "Starter", so the dashboard can say which tier these
   *  runs came from. Never read by any decision in this file. */
  planName: string | null;
  runs: number;
  /** Epoch ms, or null for a grant that never expires (a prepaid pack). */
  expiresAt: number | null;
}

export interface AllowanceBalance {
  /** Runs in grants that have not expired. */
  granted: number;
  /** Runs drawn from those same grants. Deliberately not a lifetime total:
   *  "43 of 100 used" has to be about the allowance a customer currently
   *  holds, or it reads as an accusation the second month. */
  used: number;
  remaining: number;
  /** When the soonest-expiring live grant runs out - the honest answer to
   *  "when does this reset", with the caveat that it only actually resets if
   *  a payment arrives. Null when nothing held expires. */
  resetsAt: number | null;
  /** Whether this customer has EVER held a grant for this agent, expired
   *  ones included. The difference between "your month ran out" and "you
   *  have not started" is the difference between a renewal prompt and a
   *  pricing page, and a zero balance alone cannot tell them apart. */
  everGranted: boolean;
}

interface GrantRow {
  grant_key: string;
  runs: number;
  used: number;
  expires_at: number | null;
}

/**
 * Push one grant in. Returns whether it was new - false means this exact
 * grant has already been recorded, which is the expected answer on a webhook
 * redelivery and not an error anywhere.
 *
 * A grant of zero or fewer runs is refused rather than stored: it would sit
 * in the table forever being picked up by `consumeRun`'s scan and never
 * satisfying it.
 */
export function recordGrant(sql: SqlTaggedTemplate, grant: AllowanceGrant, now = Date.now()): boolean {
  if (!Number.isInteger(grant.runs) || grant.runs <= 0) return false;
  const before = sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM end_user_allowance WHERE grant_key = ${grant.grantKey}
  `[0];
  if ((before?.n ?? 0) > 0) return false;
  sql`
    INSERT INTO end_user_allowance
      (grant_key, end_user_id, agent_name, plan_name, runs, used, expires_at, created_at)
    VALUES
      (${grant.grantKey}, ${grant.endUserId}, ${grant.agentName}, ${grant.planName},
       ${grant.runs}, 0, ${grant.expiresAt}, ${now})
  `;
  return true;
}

function liveGrants(
  sql: SqlTaggedTemplate,
  endUserId: string,
  agentName: string,
  now: number,
): GrantRow[] {
  return sql<GrantRow>`
    SELECT grant_key, runs, used, expires_at
    FROM end_user_allowance
    WHERE end_user_id = ${endUserId}
      AND agent_name = ${agentName}
      AND (expires_at IS NULL OR expires_at > ${now})
    ORDER BY (expires_at IS NULL), expires_at, created_at
  `;
}

export function readBalance(
  sql: SqlTaggedTemplate,
  input: { endUserId: string; agentName: string },
  now = Date.now(),
): AllowanceBalance {
  const rows = liveGrants(sql, input.endUserId, input.agentName, now);
  const granted = rows.reduce((sum, r) => sum + r.runs, 0);
  const used = rows.reduce((sum, r) => sum + r.used, 0);
  // Only grants with runs still on them can move the reset date: a month
  // already spent to zero expiring tonight is not a reset anybody is waiting
  // for, and showing it as one would promise a refill that no payment is
  // going to cause.
  const expiries = rows
    .filter((r) => r.used < r.runs)
    .map((r) => r.expires_at)
    .filter((e): e is number => e !== null);
  const ever =
    rows.length > 0 ||
    (sql<{ n: number }>`
      SELECT COUNT(*) AS n FROM end_user_allowance
      WHERE end_user_id = ${input.endUserId} AND agent_name = ${input.agentName}
    `[0]?.n ?? 0) > 0;
  return {
    granted,
    used,
    remaining: Math.max(0, granted - used),
    resetsAt: expiries.length > 0 ? Math.min(...expiries) : null,
    everGranted: ever,
  };
}

/**
 * WHEN TO WARN SOMEBODY (17 Sep 2026, slice 4).
 *
 * A fifth of the allowance, with a floor of five runs, capped at what they
 * were granted. The floor is the part that matters: a tenth of a twenty-run
 * plan is two, and two runs is not enough notice to do anything about it.
 *
 * NOT CONFIGURABLE, and that is a decision rather than an omission. A
 * per-agent threshold is a number no builder would ever return to tune, sitting
 * in a form and in a migration and in this function's signature forever. If
 * real usage shows one figure is wrong for everybody, the fix is to change it
 * here once.
 *
 * "Low" is deliberately a separate idea from "out". Somebody at zero is told
 * by the refusal itself, in the conversation; this is for the person who still
 * has runs and a few minutes to act, which is the only moment a top-up is a
 * convenience rather than an interruption.
 */
export const LOW_BALANCE_FLOOR = 5;
export const LOW_BALANCE_FRACTION = 0.2;

export function lowBalanceThreshold(granted: number): number {
  if (granted <= 0) return 0;
  return Math.min(granted, Math.max(LOW_BALANCE_FLOOR, Math.ceil(granted * LOW_BALANCE_FRACTION)));
}

/** True when a customer should be shown the top-up offer. False at zero: that
 *  is not a warning any more, it is the refusal, and it has its own words. */
export function isLowBalance(remaining: number, granted: number): boolean {
  if (remaining <= 0) return false;
  return remaining <= lowBalanceThreshold(granted);
}

export interface ConsumeResult {
  allowed: boolean;
  /** Which grant the run came out of, so a turn that fails can put it back
   *  into the same one rather than into whichever is cheapest to find later. */
  grantKey: string | null;
  remaining: number;
  /** Carried alongside `remaining` (slice 4) so the caller can decide whether
   *  this is LOW without a second read. "Five left" means nothing on its own:
   *  it is most of a ten-run plan and almost none of a thousand-run one. */
  granted: number;
  everGranted: boolean;
  resetsAt: number | null;
}

/**
 * Take one run, if there is one. CHECK AND DECREMENT IN THE SAME CALL,
 * deliberately - the caller must never be able to ask "may I?" and act on the
 * answer, because a customer with one run left and five browser tabs would get
 * five runs out of it. What is being protected is the builder's own model key,
 * so the race is worth money and the single call is the fix.
 *
 * SPENDS THE PERISHABLE FIRST. Grants are ordered by expiry, so a monthly
 * allowance is drawn down before a prepaid pack that never expires. The
 * alternative wastes the month and then bills against runs the customer paid
 * separately for, which is the wrong way round for the customer every time.
 */
export function consumeRun(
  sql: SqlTaggedTemplate,
  input: { endUserId: string; agentName: string },
  now = Date.now(),
): ConsumeResult {
  const rows = liveGrants(sql, input.endUserId, input.agentName, now);
  const target = rows.find((r) => r.used < r.runs);
  const balance = readBalance(sql, input, now);
  if (!target) {
    return {
      allowed: false,
      grantKey: null,
      remaining: 0,
      granted: balance.granted,
      everGranted: balance.everGranted,
      resetsAt: balance.resetsAt,
    };
  }
  sql`
    UPDATE end_user_allowance
    SET used = used + 1
    WHERE grant_key = ${target.grant_key} AND used < runs
  `;
  return {
    allowed: true,
    grantKey: target.grant_key,
    remaining: Math.max(0, balance.remaining - 1),
    granted: balance.granted,
    everGranted: true,
    resetsAt: balance.resetsAt,
  };
}

/**
 * WHAT COUNTS AS A RUN (21 Sep 2026). The question this answers is "the
 * customer said hi - do they pay for that?", and the answer is no.
 *
 * A RUN IS A TURN IN WHICH THE AGENT DID SOMETHING. "Something" is a tool
 * call: reading a mailbox, searching the knowledge base, opening a page,
 * writing a row. A turn that only produced sentences - a greeting, a
 * clarifying question, "what can you do?", the agent asking which invoice
 * was meant - costs the builder a little inference and costs the customer
 * nothing. Billing those was billing for the conversation ABOUT the work
 * rather than for the work, which is the complaint that produced this
 * function; it is also what makes a twenty-run plan feel like eight, because
 * half of a customer's turns are setup for the other half.
 *
 * WHY NOT BILL PER TOOL CALL INSTEAD (the "agent steps" model). The number
 * would become unpredictable in the direction that hurts: one sentence from
 * a customer can fan out into fifteen steps, and a plan whose unit the buyer
 * cannot count before spending it is not a plan they can choose between. A
 * turn is the unit they already understand - they typed it - and the
 * builder's exposure to a runaway turn is bounded by the loop policy rather
 * than by the meter.
 *
 * ABORT STILL COSTS. The model was called and the provider was paid; a
 * refund there is free inference for anybody willing to press stop. An ERROR
 * still does not cost, unchanged - that is our bug, not their turn.
 *
 * ponytail: the ceiling is that unlimited toolless chat is free against the
 * builder's model key. What bounds it is the per-team trigger budget every
 * chat turn already passes through (`recordTriggerFire`), not this function.
 * If a builder is ever drained by conversation alone, the fix is a cheaper
 * model for toolless turns, not billing for greetings.
 */
export function runWasBillable(
  status: "completed" | "error" | "aborted",
  usedTool: boolean,
): boolean {
  if (status === "error") return false;
  if (status === "aborted") return true;
  return usedTool;
}

/**
 * Put a consumed run back, into the grant it came out of.
 *
 * Called when a turn was not billable - see `runWasBillable` for the two
 * cases: the agent broke (charging for that is charging for our own bug), or
 * it only talked and never reached for a tool. Deliberately NOT called when a
 * turn is aborted: the model call was already made and the builder has already
 * paid for those tokens, so refunding there would hand out free inference to
 * anybody willing to press stop.
 *
 * Floored at zero, and scoped to the one grant key, so a duplicated refund
 * cannot manufacture runs out of a grant that was never spent.
 */
export function refundRun(sql: SqlTaggedTemplate, grantKey: string): void {
  sql`
    UPDATE end_user_allowance
    SET used = used - 1
    WHERE grant_key = ${grantKey} AND used > 0
  `;
}

/**
 * Drop grants that expired long enough ago that nobody is going to ask about
 * them.
 *
 * Unlike `run_outcomes` - which is deliberately never pruned, because a rating
 * computed from a run is meant to outlive it - these rows are a working
 * counter, not a record. The record is D1's entitlement ledger, which keeps
 * every grant forever and is what a billing question is actually answered
 * from. Ninety days is long enough that the dashboard's history and any
 * "where did my runs go" conversation are both still answerable from here.
 */
export const ALLOWANCE_RETENTION_DAYS = 90;

export function pruneAllowances(sql: SqlTaggedTemplate, now = Date.now()): number {
  const cutoff = now - ALLOWANCE_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const doomed = sql<{ n: number }>`
    SELECT COUNT(*) AS n FROM end_user_allowance
    WHERE expires_at IS NOT NULL AND expires_at < ${cutoff}
  `[0];
  sql`
    DELETE FROM end_user_allowance
    WHERE expires_at IS NOT NULL AND expires_at < ${cutoff}
  `;
  return doomed?.n ?? 0;
}

/**
 * Everything a customer's own dashboard needs to show for one agent, in one
 * read: the balance plus the tier names behind it.
 */
export interface AllowanceSummary extends AllowanceBalance {
  /** Distinct tier names across the live grants, in the order they expire.
   *  Usually one; two when somebody has a subscription and a top-up pack. */
  planNames: string[];
}

export function summariseAllowance(
  sql: SqlTaggedTemplate,
  input: { endUserId: string; agentName: string },
  now = Date.now(),
): AllowanceSummary {
  const balance = readBalance(sql, input, now);
  const rows = sql<{ plan_name: string | null }>`
    SELECT plan_name
    FROM end_user_allowance
    WHERE end_user_id = ${input.endUserId}
      AND agent_name = ${input.agentName}
      AND (expires_at IS NULL OR expires_at > ${now})
    ORDER BY (expires_at IS NULL), expires_at, created_at
  `;
  const planNames: string[] = [];
  for (const row of rows) {
    if (row.plan_name && !planNames.includes(row.plan_name)) planNames.push(row.plan_name);
  }
  return { ...balance, planNames };
}

/**
 * WHO HOLDS RUNS ON THIS AGENT RIGHT NOW (17 Sep 2026, slice 5) - the meter's
 * half of the builder's customer list.
 *
 * WHY THIS IS A SEPARATE READ RATHER THAN `readBalance` IN A LOOP. The
 * builder's list is one question about every customer at once, and a loop
 * would be one SQL round trip per person on a table whose whole point is that
 * it is cheap to scan. One indexed scan, folded in memory, is the same answer
 * for any number of customers.
 *
 * LIVE GRANTS ONLY, and identically to `readBalance` - same predicate, same
 * ordering - because the number a builder sees next to somebody's name has to
 * be the number that customer sees on their own dashboard. Two different
 * definitions of "remaining" on two screens is a support conversation nobody
 * can win.
 *
 * NO IDENTITY AND NO BEHAVIOUR COMES OUT OF HERE. An opaque per-team
 * `endUserId`, a count of runs and a tier name. Who that id belongs to is a
 * question only D1 can answer and the route above deliberately does not ask;
 * what they did with the runs is not recorded anywhere this could reach.
 */
export interface AllowanceHolder {
  endUserId: string;
  granted: number;
  used: number;
  remaining: number;
  resetsAt: number | null;
  planNames: string[];
}

export function listAllowanceHolders(
  sql: SqlTaggedTemplate,
  agentName: string,
  now = Date.now(),
): AllowanceHolder[] {
  const rows = sql<{
    end_user_id: string;
    plan_name: string | null;
    runs: number;
    used: number;
    expires_at: number | null;
  }>`
    SELECT end_user_id, plan_name, runs, used, expires_at
    FROM end_user_allowance
    WHERE agent_name = ${agentName}
      AND (expires_at IS NULL OR expires_at > ${now})
    ORDER BY end_user_id, (expires_at IS NULL), expires_at, created_at
  `;

  const byUser = new Map<string, AllowanceHolder>();
  // Tracked beside the holder rather than on it: a grant already spent to
  // zero must not move the reset date, for the reason `readBalance` gives -
  // it promises a refill that no payment is going to cause.
  const expiries = new Map<string, number[]>();

  for (const row of rows) {
    let holder = byUser.get(row.end_user_id);
    if (!holder) {
      holder = {
        endUserId: row.end_user_id,
        granted: 0,
        used: 0,
        remaining: 0,
        resetsAt: null,
        planNames: [],
      };
      byUser.set(row.end_user_id, holder);
      expiries.set(row.end_user_id, []);
    }
    holder.granted += row.runs;
    holder.used += row.used;
    if (row.plan_name && !holder.planNames.includes(row.plan_name)) {
      holder.planNames.push(row.plan_name);
    }
    if (row.expires_at !== null && row.used < row.runs) {
      expiries.get(row.end_user_id)!.push(row.expires_at);
    }
  }

  for (const holder of byUser.values()) {
    holder.remaining = Math.max(0, holder.granted - holder.used);
    const live = expiries.get(holder.endUserId) ?? [];
    holder.resetsAt = live.length > 0 ? Math.min(...live) : null;
  }

  return [...byUser.values()];
}

/**
 * Everything this agent ever granted anybody, gone.
 *
 * Called from `removeAgent` when a builder deletes an agent. Scoped by agent
 * name and nothing else, which is also why recreating an agent under a
 * deleted one's name does not inherit its customers' balances - that new
 * agent is a different product, and somebody's leftover runs are not runs
 * they bought for it.
 *
 * The RECORD of what was paid lives in D1 and is untouched by this.
 */
export function dropAgentAllowances(sql: SqlTaggedTemplate, agentName: string): void {
  sql`DELETE FROM end_user_allowance WHERE agent_name = ${agentName}`;
}

/**
 * Take away everything one customer has left on one agent (23 Sep 2026), after
 * the builder refunded them or lost a chargeback. Marks every grant spent
 * rather than deleting it, so the customer's dashboard still shows what they
 * had and used.
 */
export function revokeAllowances(sql: SqlTaggedTemplate, endUserId: string, agentName: string): void {
  sql`
    UPDATE end_user_allowance SET used = granted
    WHERE end_user_id = ${endUserId} AND agent_name = ${agentName}
  `;
}
