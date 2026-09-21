import { signAgentToken } from "@/lib/agent-token";
import { type MonthCharge, priceMonth } from "@/lib/pricing";
import { readWallet, recordWalletEntry, type WalletSummary } from "@/lib/wallet";

/**
 * LAYER 1's SETTLEMENT (21 Sep 2026) - the bridge between what the agent
 * Worker observed and what comes out of the builder's wallet.
 *
 * THREE STORES, AND ONLY THIS WORKER CAN SEE ALL THREE. TeamDO holds the
 * usage (`billable_run`), D1 holds the wallet, and `pricing.ts` holds the
 * number in between. `apps/agent` cannot read D1 at all (CLAUDE.md) and D1
 * cannot see a Durable Object, so the join happens here - the same shape, and
 * for the same reason, as the builder's customer list.
 *
 * THERE IS NO CRON AND THERE SHOULD NOT BE ONE. A month is settled the next
 * time anybody asks about it, which is exactly the stance `claimFreeTier`
 * takes on the other side of the product: a calendar-period key computed when
 * somebody actually turns up, so a builder who never returns is charged
 * nothing and a builder who does is charged once. A monthly cron across every
 * team would be a fan-out over every Durable Object in the product, on a
 * schedule, to discover that almost all of them did nothing.
 *
 * IDEMPOTENT ON THE PERIOD, not on the delivery. `monthlyChargeKey` names the
 * MONTH, so this can be called on every page load, twice concurrently, or
 * after a failure half way through, and September is still charged once. That
 * is the same guarantee `grantKey` gives Layer 2 and it is structural - a
 * unique index, not a check somebody has to remember.
 *
 * A CHARGE IS NEVER REFUSED HERE. If it takes the balance negative, it takes
 * the balance negative: the ledger's job is to say what is true, and the
 * thing that should have refused is a gate in front of the work, before it
 * happened. A negative balance is a visible bug report about that gate rather
 * than something to paper over by declining to record what was used.
 */

/** Long enough for a cold start on the agent Worker, short enough that a page
 *  render never hangs on it. Same budget as `meter-push`. */
const USAGE_TIMEOUT_MS = 5_000;

export interface MonthUsageResult {
  month: string;
  runs: number;
  builderRuns: number;
  activeEndUsers: number;
}

/**
 * Read one month of observed usage out of TeamDO.
 *
 * WHY A SELF-MINTED TOKEN, and why `role: "owner"`. Same answer `meter-push`
 * gives: there is no session here - the caller may be a webhook - and `web`
 * is the only holder of `AGENT_TOKEN_SECRET` besides `agent`. The subject is
 * synthetic because the thing acting is the billing system rather than a
 * person, and every place that records "who did this" should say so.
 *
 * The token is scoped by the team it names, and `organizationId` comes from a
 * verified session or a verified webhook - never from a request body.
 */
export async function readMonthUsage(
  env: CloudflareEnv,
  organizationId: string,
  month?: string,
): Promise<{ ok: true; usage: MonthUsageResult } | { ok: false; error: string }> {
  try {
    const token = await signAgentToken(
      { userId: "system:billing", teamId: organizationId, role: "owner", agentName: "" },
      env,
    );
    const url = new URL("https://agent/api/team/billable-usage");
    if (month) url.searchParams.set("month", month);
    const res = await env.AGENT.fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(USAGE_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, error: `agent responded ${res.status}` };
    return { ok: true, usage: (await res.json()) as MonthUsageResult };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "usage read failed" };
  }
}

/** 'YYYY-MM' UTC. Duplicated from `billable-runs.ts` rather than imported -
 *  the two Workers do not share a module graph, and the four lines are
 *  cheaper than a shared package. `billing.test.ts` pins the format. */
export function billingMonth(now: Date): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** The month before the one `now` falls in - the only month that can be
 *  settled, since a month still running has more usage coming. */
export function previousMonth(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
}

export interface SettlementResult {
  month: string;
  charge: MonthCharge;
  /** False when this month was already settled - a success, not an error.
   *  The row it names exists either way. */
  written: boolean;
}

/**
 * Settle one CLOSED month: price its usage and take it out of the wallet.
 *
 * REFUSES A MONTH THAT HAS NOT ENDED, loudly rather than by silently doing
 * nothing. Charging the month in progress would write a row keyed on that
 * month for a total that is still climbing, and the idempotency key would
 * then stop the corrected figure ever being written - the failure would be
 * permanent and silent, which is the worst of both. The guard is the reason
 * `previousMonth` exists next to it.
 *
 * A ZERO CHARGE STILL WRITES A ROW. A month where a builder owed nothing is a
 * fact worth being able to point at, and a wallet history with September
 * missing reads like something went wrong.
 */
export async function settleMonth(
  env: CloudflareEnv,
  organizationId: string,
  month: Date,
  now = new Date(),
): Promise<{ ok: true; result: SettlementResult } | { ok: false; error: string }> {
  const key = billingMonth(month);
  if (key >= billingMonth(now)) {
    return { ok: false, error: "that month has not ended yet" };
  }

  const usage = await readMonthUsage(env, organizationId, key);
  if (!usage.ok) return usage;

  const charge = priceMonth(usage.usage);
  const written = await recordWalletEntry(env.DB, {
    organizationId,
    // NEGATIVE, because a charge is stored as a movement rather than in a
    // separate table - the balance is one SUM. See `walletEntry`.
    amountCents: -charge.totalCents,
    kind: "charge",
    note:
      `${key}: ${usage.usage.activeEndUsers} active customers, ` +
      `${usage.usage.runs} runs (${charge.billableRuns} billable)`,
    entryKey: monthlyChargeKeyFor(organizationId, key),
  });

  return { ok: true, result: { month: key, charge, written } };
}

/** The same key `monthlyChargeKey` builds, from a 'YYYY-MM' string rather
 *  than a Date - this side already has the string, and re-deriving a Date
 *  from it only to format it back is a round trip that can disagree. */
export function monthlyChargeKeyFor(organizationId: string, month: string): string {
  return `charge:${organizationId}:${month}`;
}

export interface BillingOverview {
  wallet: WalletSummary;
  /** The month in progress, so a builder can see the bill forming. Never
   *  charged - see `settleMonth`'s guard. */
  currentMonth: MonthUsageResult | null;
  currentCharge: MonthCharge | null;
  /** Set when the agent Worker could not be reached. The wallet still
   *  answers; usage is missing rather than wrong, the same degradation the
   *  customer list chose. */
  usageError: string | null;
}

/**
 * Everything the builder's billing page renders, and the one caller that
 * settles as a side effect.
 *
 * SETTLING ON A READ is what replaces the cron, and the last month is the
 * only one it tries: a builder who has been away since June does not get six
 * charges appearing at once from one page load, they get the most recent, and
 * the rest stay available to a deliberate catch-up. That is a judgement call
 * about surprise rather than about correctness - the rows are idempotent
 * either way.
 */
export async function getBillingOverview(
  env: CloudflareEnv,
  organizationId: string,
  now = new Date(),
): Promise<BillingOverview> {
  // Failure here is never fatal to the page. A month that could not be
  // settled is settled on the next visit; the key makes that safe.
  await settleMonth(env, organizationId, previousMonth(now), now).catch(() => null);

  const [wallet, usage] = await Promise.all([
    readWallet(env.DB, organizationId),
    readMonthUsage(env, organizationId),
  ]);

  return {
    wallet,
    currentMonth: usage.ok ? usage.usage : null,
    currentCharge: usage.ok ? priceMonth(usage.usage) : null,
    usageError: usage.ok ? null : usage.error,
  };
}
