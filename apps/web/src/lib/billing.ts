import { signAgentToken } from "@/lib/agent-token";
import { memberEndUserIds } from "@/lib/customers";
import { type MonthCharge, priceMonth } from "@/lib/pricing";
import { capture as captureAnalytics } from "@/lib/analytics";
import { findWalletEntry, readWallet, recordWalletEntry, toppedUpSince, type WalletSummary } from "@/lib/wallet";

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
    // The org's members, so their runs as a customer are billed as the
    // builder's own. Sent on every read: TeamDO replaces its copy with this.
    url.searchParams.set("members", (await memberEndUserIds(env.DB, organizationId)).join(","));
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

  // Stranded's own revenue: the $2-per-active-customer (and per-run) fee
  // actually taken out of a builder's wallet. Only when newly written.
  if (written) {
    await captureAnalytics(env, "stranded-web", {
      event: "platform_fee_charged",
      distinctId: `org_${organizationId}`,
      teamId: organizationId,
      properties: {
        month: key,
        amountCents: charge.totalCents,
        endUserCents: charge.endUserCents,
        runCents: charge.runCents,
        activeEndUsers: usage.usage.activeEndUsers,
        runs: usage.usage.runs,
      },
    });
  }

  return { ok: true, result: { month: key, charge, written } };
}

/** The same key `monthlyChargeKey` builds, from a 'YYYY-MM' string rather
 *  than a Date - this side already has the string, and re-deriving a Date
 *  from it only to format it back is a round trip that can disagree. */
export function monthlyChargeKeyFor(organizationId: string, month: string): string {
  return `charge:${organizationId}:${month}`;
}

/**
 * Tell the agent Worker what this builder has left (the spend gate's one
 * input, 21 Sep 2026).
 *
 * THE SAME ONE-WAY ROAD `meter-push` describes, for the same reasons: the
 * wallet is a sum over D1, `apps/agent` cannot read D1, and the gate runs on
 * the hot path of every turn where a cross-worker read would be a network
 * round trip between a customer and a reply. So the number is pushed when it
 * changes and the agent recomputes the month's accrual against it locally.
 *
 * FAILURE IS SOFT. A push that does not land leaves the agent on its previous
 * figure, which is the LAST balance we told it - stale, never absent. That
 * degrades toward refusing work for a builder who just topped up, which the
 * next page view fixes, rather than toward running work nobody paid for.
 */
export async function pushBillingCredit(
  env: CloudflareEnv,
  organizationId: string,
  creditCents: number,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const token = await signAgentToken(
      { userId: "system:billing", teamId: organizationId, role: "owner", agentName: "" },
      env,
    );
    const res = await env.AGENT.fetch("https://agent/api/team/billing-credit", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ creditCents }),
      signal: AbortSignal.timeout(USAGE_TIMEOUT_MS),
    });
    return res.ok ? { ok: true } : { ok: false, error: `agent responded ${res.status}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "credit push failed" };
  }
}

/**
 * Settle, then mirror - the one call that both changes the balance and tells
 * the gate about it. Used by the billing page and by the top-up webhook, so
 * the two paths cannot drift apart on whether they remembered to push.
 */
export async function syncBillingCredit(
  env: CloudflareEnv,
  organizationId: string,
): Promise<number> {
  const wallet = await readWallet(env.DB, organizationId);
  await pushBillingCredit(env, organizationId, wallet.balanceCents);
  return wallet.balanceCents;
}

/**
 * The daily cron's half of billing (25 Sep 2026): settle last month for every
 * team that has ever held money.
 *
 * Before this a month was only charged when its builder opened the billing
 * page, and the spend gate only counts the month in progress - so a builder
 * who never opened that page after a month ended kept that month's fee.
 * A team with no wallet rows cannot have accrued anything (the gate refuses
 * past a zero balance), so those are skipped.
 */
export async function settleEveryWallet(
  env: CloudflareEnv,
  now = new Date(),
): Promise<{ teams: number; settled: number }> {
  const month = previousMonth(now);
  const { results } = await env.DB.prepare("SELECT DISTINCT organization_id AS id FROM wallet_entry").all<{ id: string }>();
  let settled = 0;
  for (const { id } of results) {
    // One indexed read skips a month already settled without asking the
    // agent Worker for usage again every day of the month.
    if (await findWalletEntry(env.DB, monthlyChargeKeyFor(id, billingMonth(month)))) continue;
    const result = await settleMonth(env, id, month, now).catch(() => null);
    if (result?.ok && result.result.written) {
      settled++;
      await syncBillingCredit(env, id).catch(() => null);
    }
  }
  return { teams: results.length, settled };
}

/** Longest a mandate charge can take to land: 48 hours plus Dodo's "up to
 *  2-3 additional hours", with a margin. */
const PENDING_RECHARGE_MS = 3 * 24 * 60 * 60 * 1000;

export interface BillingOverview {
  wallet: WalletSummary;
  /** The team's automatic-recharge setting, or null when they have not armed
   *  one. Never carries the Dodo handle - that is ours, not the browser's. */
  autoTopup: {
    thresholdCents: number;
    amountCents: number;
    active: boolean;
    lastError: string | null;
    /** When a recharge started that has not been credited yet. On an Indian
     *  card that is up to ~51 hours (RBI pre-debit rule), so the page has to
     *  say so or an empty wallet reads as a recharge that never fired. */
    pendingSince: string | null;
  } | null;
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

  // AFTER settling, so the number pushed to the gate is the one the charge
  // left behind rather than the one it replaced.
  await syncBillingCredit(env, organizationId).catch(() => null);

  // AND RECHARGE IF THEY ASKED US TO. Import inside the call rather than at
  // the top of the file because `auto-topup.ts` imports `readMonthUsage` from
  // here, and a static cycle between two modules that each need one function
  // from the other is a bundler problem rather than a design one. One indexed
  // read for a team that has not armed anything.
  const { maybeAutoTopUp } = await import("@/lib/auto-topup");
  await maybeAutoTopUp(env, organizationId, now).catch(() => null);

  const [wallet, usage] = await Promise.all([
    readWallet(env.DB, organizationId),
    readMonthUsage(env, organizationId),
  ]);

  const { readAutoTopup } = await import("@/lib/auto-topup");
  const arming = await readAutoTopup(env.DB, organizationId).catch(() => null);
  // Only a live mandate can be mid-debit, and only for so long: past three
  // days a charge that never credited has failed, and the webhook's
  // `subscription.on_hold` is what reports that.
  const since = arming?.subscriptionId && !arming.lastError ? arming.lastChargedAt : null;
  const pending =
    since !== null &&
    now.getTime() - since.getTime() < PENDING_RECHARGE_MS &&
    !(await toppedUpSince(env.DB, organizationId, since).catch(() => true));

  return {
    wallet,
    autoTopup: arming
      ? {
          thresholdCents: arming.thresholdCents,
          amountCents: arming.amountCents,
          // "Armed but not yet chargeable" is a real state - the builder
          // started the flow and has not finished it on Dodo's page - and the
          // page has to be able to say so rather than claim it is on.
          active: Boolean(arming.subscriptionId),
          lastError: arming.lastError,
          pendingSince: pending && since ? since.toISOString() : null,
        }
      : null,
    currentMonth: usage.ok ? usage.usage : null,
    currentCharge: usage.ok ? priceMonth(usage.usage) : null,
    usageError: usage.ok ? null : usage.error,
  };
}
