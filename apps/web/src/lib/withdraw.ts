import { drizzle } from "drizzle-orm/d1";
import { and, eq, like } from "drizzle-orm";
import * as schema from "./db/schema";
import { disarmAutoTopup } from "./auto-topup";
import { getBillingOverview, syncBillingCredit } from "./billing";
import { refundPayment } from "./dodo";
import { findWalletEntry, recordWalletEntry } from "./wallet";

// WITHDRAWING WHAT A BUILDER HAS NOT SPENT (25 Sep 2026). The go-live checkout
// says the wallet is only drawn on once customers turn up and that the rest
// can be taken back; this is the "taken back".
//
// A WITHDRAWAL IS A REFUND of the top-ups themselves, to the card that paid
// them - we hold no payout rail and must not grow one (CLAUDE.md: no money
// moves through Stranded except our own bill). Two limits follow from Dodo's
// refund rules rather than from choice:
//   - only within 30 days of the payment (their rule; 29 here for margin), and
//   - WHOLE payments only. A partial refund has to name the payment's line
//     item and a tax-inclusive split, and a partly spent top-up is rare
//     before any customer has arrived, which is when a withdrawal happens.
//     ponytail: whole payments only; add item-level partial refunds if
//     builders ask for the tail of a half-spent top-up back.
//
// THE WALLET IS DEBITED HERE, under `withdraw:<paymentId>`, rather than when
// `refund.succeeded` arrives, so a second click cannot refund a second
// payment against a balance the first click already emptied. The webhook
// sees that key and does not debit again; `refund.failed` puts it back.

const REFUND_WINDOW_MS = 29 * 24 * 60 * 60 * 1000;

export interface TopupPayment {
  paymentId: string;
  amountCents: number;
  occurredAt: Date;
}

/**
 * Which top-ups a withdrawal of `availableCents` refunds, newest first.
 * The newest money is the unspent money - usage draws on the balance as one
 * pot, and whatever is left is what was paid most recently - so the first
 * payment that does not fit whole is the partly spent one, and everything
 * older than it is spent. Pure, because it is money arithmetic.
 */
export function pickRefunds(payments: TopupPayment[], availableCents: number, now: Date): TopupPayment[] {
  const picked: TopupPayment[] = [];
  let left = availableCents;
  for (const p of [...payments].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())) {
    if (p.amountCents > left) break;
    if (now.getTime() - p.occurredAt.getTime() > REFUND_WINDOW_MS) break;
    picked.push(p);
    left -= p.amountCents;
  }
  return picked;
}

/**
 * Refund one credited top-up in full and debit it under `withdraw:<id>`, so
 * `refund.failed` gives it back and a later Withdraw skips it. Shared with
 * the webhook refunding an automatic recharge nobody wants any more.
 */
export async function refundTopup(
  env: CloudflareEnv,
  organizationId: string,
  payment: { paymentId: string; amountCents: number },
  note: string,
): Promise<boolean> {
  const res = await refundPayment(env, payment.paymentId);
  if (!res.ok) return false;
  await recordWalletEntry(env.DB, {
    organizationId,
    amountCents: -payment.amountCents,
    kind: "refund",
    note,
    entryKey: `withdraw:${payment.paymentId}`,
  });
  return true;
}

export type WithdrawResult =
  | { ok: true; refundedCents: number; keptCents: number }
  | { ok: false; error: string };

export async function withdraw(env: CloudflareEnv, organizationId: string, now = new Date()): Promise<WithdrawResult> {
  // Settles last month and reads this one. What this month has used is owed
  // even though it is not charged until the month closes, so it stays.
  const overview = await getBillingOverview(env, organizationId, now);
  if (!overview.currentCharge) {
    return { ok: false, error: "Couldn't read this month's usage, so we can't tell what is owed. Try again shortly." };
  }
  const available = overview.wallet.balanceCents - overview.currentCharge.totalCents;
  if (available <= 0) return { ok: true, refundedCents: 0, keptCents: Math.max(0, overview.wallet.balanceCents) };

  const rows = await drizzle(env.DB, { schema })
    .select({ entryKey: schema.walletEntry.entryKey, amountCents: schema.walletEntry.amountCents, occurredAt: schema.walletEntry.occurredAt })
    .from(schema.walletEntry)
    .where(and(eq(schema.walletEntry.organizationId, organizationId), eq(schema.walletEntry.kind, "topup"), like(schema.walletEntry.entryKey, "dodo:%")));
  const payments: TopupPayment[] = [];
  for (const r of rows) {
    const paymentId = r.entryKey!.slice("dodo:".length);
    if (await findWalletEntry(env.DB, `withdraw:${paymentId}`)) continue;
    payments.push({ paymentId, amountCents: r.amountCents, occurredAt: r.occurredAt });
  }

  const picks = pickRefunds(payments, available, now);
  // Auto top-up goes off before any refund: withdrawing and then being
  // recharged $20 the next time the page loads is the one outcome worse than
  // not withdrawing. Only when something IS refunded - it used to go off on
  // every click, including the ones that refunded nothing (25 Sep 2026).
  if (picks.length > 0) await disarmAutoTopup(env.DB, organizationId);

  let refunded = 0;
  for (const p of picks) {
    // Dodo refuses a payment that is already refunded or disputed; skip it
    // rather than fail the rest.
    if (await refundTopup(env, organizationId, p, `Withdrawn: refund of Dodo payment ${p.paymentId}`)) {
      refunded += p.amountCents;
    }
  }
  const balance = await syncBillingCredit(env, organizationId).catch(() => overview.wallet.balanceCents - refunded);
  return { ok: true, refundedCents: refunded, keptCents: Math.max(0, balance) };
}
