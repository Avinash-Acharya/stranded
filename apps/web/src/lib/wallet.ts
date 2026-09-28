import { and, desc, eq, gte, like } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";

// THE BUILDER'S WALLET, read and written. Layer 1 only - Stranded billing its
// own builders. `entitlements.ts` is the other layer and they never meet: that
// one is a builder's customers paying the builder, through the builder's own
// processor, money we do not touch.
//
// WHY A WALLET AND NOT A METER. The first design drove this off Dodo's usage
// meters, and three of their constraints made it expensive: aggregations are
// count/sum/max/last with no count-distinct, so "unique paying customers this
// month" needed a dedupe trick; `free_threshold` is a static per-meter number
// and ours moves with customer count; and an ingest is rejected once the event
// is more than an hour old, which puts billing on a hot path and makes a
// failed call unbillable revenue. A prepaid balance moves the source of truth
// here, where it can be summed at leisure, and leaves Dodo doing the one thing
// a processor is good at - taking a one-time payment.
//
// THE BALANCE IS DEFERRED REVENUE, not revenue: it is service owed. That is
// why `summariseWallet` returns the two halves separately rather than only the
// net - the books need "what was paid in" and "what has been delivered", and
// a single number answers neither.

/** One row, as the summary reads it. */
export type WalletRow = {
  amountCents: number;
  kind: string;
};

export type WalletSummary = {
  /** What is left to spend. Can go negative: a charge is never refused at the
   *  ledger, because the thing that should refuse is the runtime gate, before
   *  the work happens. A negative balance here means that gate has a bug. */
  balanceCents: number;
  /** Everything ever paid in, including refunds as negatives. */
  toppedUpCents: number;
  /** Everything ever consumed, as a positive number. */
  spentCents: number;
};

/**
 * Sum the log into an answer. Pure, and separated from the query for the same
 * reason `summariseLedger` is: this is money arithmetic, and arithmetic that
 * can only be exercised by standing up a database is arithmetic nobody
 * exercises.
 */
export function summariseWallet(rows: WalletRow[]): WalletSummary {
  let toppedUpCents = 0;
  let spentCents = 0;
  for (const row of rows) {
    if (row.kind === "charge") spentCents += -row.amountCents;
    else toppedUpCents += row.amountCents;
  }
  return { balanceCents: toppedUpCents - spentCents, toppedUpCents, spentCents };
}

/**
 * May this team's first listing go live? Stranded's bill is paid at Go live
 * (owner, 28 Sep 2026), and a team counts as paid by a live mandate, money in
 * the wallet, or the checkout it has just come back from. That last one is
 * read from Dodo and must name THIS team: the id arrives on a URL, so it is a
 * claim until Dodo backs it, and the webhook that arms the mandate trails
 * the redirect.
 */
export function fundedToGoLive(input: {
  organizationId: string;
  mandateId: string | null | undefined;
  balanceCents: number;
  checkout: { organizationId: string | null; status: string; paid: boolean } | null;
}): boolean {
  if (input.mandateId || input.balanceCents > 0) return true;
  const c = input.checkout;
  return c !== null && c.organizationId === input.organizationId && (c.status === "active" || c.paid);
}

/** What one builder has left. */
export async function readWallet(
  d1: D1Database,
  organizationId: string,
): Promise<WalletSummary> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({
      amountCents: schema.walletEntry.amountCents,
      kind: schema.walletEntry.kind,
    })
    .from(schema.walletEntry)
    .where(eq(schema.walletEntry.organizationId, organizationId));
  return summariseWallet(rows);
}

/** Whether a top-up has been credited since `since` - how the billing page
 *  tells a recharge still being debited from one that already landed. */
export async function toppedUpSince(
  d1: D1Database,
  organizationId: string,
  since: Date,
): Promise<boolean> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select({ id: schema.walletEntry.id })
    .from(schema.walletEntry)
    .where(
      and(
        eq(schema.walletEntry.organizationId, organizationId),
        eq(schema.walletEntry.kind, "topup"),
        gte(schema.walletEntry.occurredAt, since),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** The movements behind the number, newest first - what a builder opens when
 *  they disagree with the balance. */
export async function listWalletEntries(
  d1: D1Database,
  organizationId: string,
  limit = 50,
) {
  const db = drizzle(d1, { schema });
  return db
    .select()
    .from(schema.walletEntry)
    .where(eq(schema.walletEntry.organizationId, organizationId))
    .orderBy(desc(schema.walletEntry.occurredAt))
    .limit(limit);
}

/**
 * Write one movement, at most once.
 *
 * Returns false when `entryKey` has already been used, which is a success:
 * the row it names exists. A processor delivers at least once and a monthly
 * charge job can run twice, so the second attempt has to be a no-op rather
 * than a second charge - and the database decides that, not a prior read,
 * because two concurrent deliveries both read "not there yet".
 *
 * Sign is the CALLER's, not inferred from `kind`: an adjustment goes both
 * ways, and a refund is a negative top-up rather than a third concept.
 */
export async function recordWalletEntry(
  d1: D1Database,
  params: {
    organizationId: string;
    amountCents: number;
    kind: "topup" | "charge" | "adjustment" | "refund";
    note?: string;
    /** Omit only for a hand-written adjustment, which has no natural key. */
    entryKey?: string;
  },
): Promise<boolean> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .insert(schema.walletEntry)
    .values({
      id: crypto.randomUUID(),
      organizationId: params.organizationId,
      amountCents: params.amountCents,
      kind: params.kind,
      note: params.note ?? null,
      entryKey: params.entryKey ?? null,
    })
    .onConflictDoNothing()
    .returning({ id: schema.walletEntry.id });
  return rows.length > 0;
}

/** The key a monthly charge is written under. Names the PERIOD, so a job that
 *  runs twice in October writes one row - the same reasoning as
 *  `grantKeyFor`'s period key on the entitlement side. */
export function monthlyChargeKey(organizationId: string, month: Date): string {
  const year = month.getUTCFullYear();
  const mm = String(month.getUTCMonth() + 1).padStart(2, "0");
  return `charge:${organizationId}:${year}-${mm}`;
}

/** One wallet row by its natural key, for reversing what it credited. */
export async function findWalletEntry(
  d1: D1Database,
  entryKey: string,
): Promise<{ organizationId: string; amountCents: number } | null> {
  const [row] = await drizzle(d1, { schema })
    .select({ organizationId: schema.walletEntry.organizationId, amountCents: schema.walletEntry.amountCents })
    .from(schema.walletEntry)
    .where(eq(schema.walletEntry.entryKey, entryKey))
    .limit(1);
  return row ?? null;
}

/** The Dodo payment id of this org's latest top-up, for `returningPayer`. */
export async function lastDodoPaymentId(
  d1: D1Database,
  organizationId: string,
): Promise<string | null> {
  const [row] = await drizzle(d1, { schema })
    .select({ entryKey: schema.walletEntry.entryKey })
    .from(schema.walletEntry)
    .where(
      and(
        eq(schema.walletEntry.organizationId, organizationId),
        eq(schema.walletEntry.kind, "topup"),
        like(schema.walletEntry.entryKey, "dodo:pay_%"),
      ),
    )
    .orderBy(desc(schema.walletEntry.occurredAt))
    .limit(1);
  return row?.entryKey?.slice("dodo:".length) ?? null;
}
