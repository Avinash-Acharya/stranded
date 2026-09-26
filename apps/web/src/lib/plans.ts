import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";
import { INCLUDED_RUNS_PER_MONTH, PRICE_PER_RUN_CENTS } from "./pricing";

// WHAT AN AGENT COSTS - reads and writes of `agent_plan`. See the table's own
// comment in schema.ts for why a subscription, a credit pack and a free tier
// are one row shape rather than three.
//
// THE MONEY NEVER COMES THROUGH HERE. A plan carries the builder's own
// checkout URL and this module's job at the end of the flow is to append one
// query parameter to it before the customer leaves. Stranded holds no API key
// for anybody's processor, initiates no charge, and takes no cut.

export const PLAN_PERIODS = ["month", "year", "once"] as const;
export type PlanPeriod = (typeof PLAN_PERIODS)[number];

/** At most this many tiers per agent. A pricing page with more than a handful
 *  of columns is a pricing page nobody reads, and the cap is also what stops
 *  this table being a free-form store. */
export const MAX_PLANS_PER_AGENT = 4;
export const MAX_PLAN_NAME = 32;
export const MAX_PLAN_BLURB = 80;
/** The most runs one tier may grant (owner, 26 Sep 2026): the same number as
 *  the runs included in Stranded's own monthly bill, so the form can say in
 *  one line where per-run charges start. The allowance is org-wide, so this
 *  caps a tier, not the builder's bill. */
export const MAX_GRANT_RUNS = INCLUDED_RUNS_PER_MONTH;

/** The hint under the runs field, built from the pricing constants so the
 *  sentence cannot drift from the bill. */
export function grantRunsHint(): string {
  return (
    `Up to ${MAX_GRANT_RUNS.toLocaleString("en-US")}. Your org's first ` +
    `${INCLUDED_RUNS_PER_MONTH.toLocaleString("en-US")} runs a month are included; ` +
    `after that we charge $${(PRICE_PER_RUN_CENTS / 100).toFixed(2)} a run.`
  );
}
/** Currencies are three letters by definition; anything else is a typo or an
 *  attempt to put something else in the column. */
const CURRENCY_RE = /^[a-z]{3}$/;

export type AgentPlan = {
  id: string;
  agentName: string;
  name: string;
  blurb: string | null;
  priceAmount: number;
  currency: string;
  grantRuns: number;
  period: PlanPeriod;
  checkoutUrl: string | null;
  sort: number;
  archivedAt: string | null;
};

type Row = {
  id: string;
  agentName: string;
  name: string;
  blurb: string | null;
  priceAmount: number;
  currency: string;
  grantRuns: number;
  period: string;
  checkoutUrl: string | null;
  sort: number;
  archivedAt: Date | null;
};

const SELECTION = {
  id: schema.agentPlan.id,
  agentName: schema.agentPlan.agentName,
  name: schema.agentPlan.name,
  blurb: schema.agentPlan.blurb,
  priceAmount: schema.agentPlan.priceAmount,
  currency: schema.agentPlan.currency,
  grantRuns: schema.agentPlan.grantRuns,
  period: schema.agentPlan.period,
  checkoutUrl: schema.agentPlan.checkoutUrl,
  sort: schema.agentPlan.sort,
  archivedAt: schema.agentPlan.archivedAt,
} as const;

function toPlan(row: Row): AgentPlan {
  return {
    id: row.id,
    agentName: row.agentName,
    name: row.name,
    blurb: row.blurb,
    priceAmount: row.priceAmount,
    currency: row.currency,
    grantRuns: row.grantRuns,
    period: (PLAN_PERIODS as readonly string[]).includes(row.period)
      ? (row.period as PlanPeriod)
      : "month",
    checkoutUrl: row.checkoutUrl,
    sort: row.sort,
    archivedAt: row.archivedAt?.toISOString() ?? null,
  };
}

/** Live tiers for one agent, in display order. Archived rows are left out -
 *  they exist so a ledger entry can still name what granted it, not to be
 *  sold. */
export async function listPlans(
  d1: D1Database,
  params: { organizationId: string; agentName: string; includeArchived?: boolean },
): Promise<AgentPlan[]> {
  const db = drizzle(d1, { schema });
  const where = params.includeArchived
    ? and(
        eq(schema.agentPlan.organizationId, params.organizationId),
        eq(schema.agentPlan.agentName, params.agentName),
      )
    : and(
        eq(schema.agentPlan.organizationId, params.organizationId),
        eq(schema.agentPlan.agentName, params.agentName),
        isNull(schema.agentPlan.archivedAt),
      );
  const rows = await db
    .select(SELECTION)
    .from(schema.agentPlan)
    .where(where)
    .orderBy(asc(schema.agentPlan.sort), asc(schema.agentPlan.createdAt));
  return rows.map(toPlan);
}

/** The same list, addressed the way a public URL is: by slug. One joined read
 *  rather than a slug lookup followed by a plan lookup. */
export async function listPlansBySlug(
  d1: D1Database,
  params: { teamSlug: string; agentName: string },
): Promise<AgentPlan[]> {
  const db = drizzle(d1, { schema });
  const rows = await db
    .select(SELECTION)
    .from(schema.agentPlan)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.agentPlan.organizationId))
    .where(
      and(
        eq(schema.organization.slug, params.teamSlug),
        eq(schema.agentPlan.agentName, params.agentName),
        isNull(schema.agentPlan.archivedAt),
      ),
    )
    .orderBy(asc(schema.agentPlan.sort), asc(schema.agentPlan.createdAt));
  return rows.map(toPlan);
}

/** `<teamSlug>/<agentName>` - how a directory row is keyed. */
export function planListingKey(teamSlug: string, agentName: string): string {
  return `${teamSlug}/${agentName}`;
}

/**
 * Every live tier for a whole page of listings, in ONE read.
 *
 * The directory used to print `pricingNote` - a sentence the builder typed -
 * or "Pricing not stated", while real tiers sat in `agent_plan` two clicks
 * away. That is the same staleness the listing page already refuses to accept
 * for a price: the note is prose and may drift, the number is the thing a
 * reader acts on. Per the money rules, the price is the one listing field
 * read LIVE, and a grid of thirty cards cannot do that with thirty queries.
 *
 * Over-selects slightly on purpose. An agent name is unique within a team and
 * not across the product, so the pair is what identifies a row, and D1 has no
 * tuple `IN`. Filtering on the two columns separately can return a plan for
 * `otherTeam/support` when the page holds `thisTeam/support`, so the bucketing
 * below keys on the exact pair and the extra rows fall on the floor - never
 * into another team's card.
 */
export async function listPlansForListings(
  d1: D1Database,
  listings: { teamSlug: string; agentName: string }[],
): Promise<Map<string, AgentPlan[]>> {
  const out = new Map<string, AgentPlan[]>();
  if (listings.length === 0) return out;

  const db = drizzle(d1, { schema });
  const slugs = [...new Set(listings.map((l) => l.teamSlug))];
  const names = [...new Set(listings.map((l) => l.agentName))];
  const wanted = new Set(listings.map((l) => planListingKey(l.teamSlug, l.agentName)));

  const rows = await db
    .select({ ...SELECTION, teamSlug: schema.organization.slug })
    .from(schema.agentPlan)
    .innerJoin(schema.organization, eq(schema.organization.id, schema.agentPlan.organizationId))
    .where(
      and(
        inArray(schema.organization.slug, slugs),
        inArray(schema.agentPlan.agentName, names),
        isNull(schema.agentPlan.archivedAt),
      ),
    )
    .orderBy(asc(schema.agentPlan.sort), asc(schema.agentPlan.createdAt));

  for (const row of rows) {
    const key = planListingKey(row.teamSlug ?? "", row.agentName);
    if (!wanted.has(key)) continue;
    const list = out.get(key);
    if (list) list.push(toPlan(row as Row));
    else out.set(key, [toPlan(row as Row)]);
  }
  return out;
}

/**
 * What it costs to START, as a label - "Free", "From $19/mo", "$20 once" -
 * or null when the builder has declared no tiers at all.
 *
 * A FREE TIER WINS when there is one, which is the honest answer rather than
 * a flattering one: it is genuinely the least a reader can pay, and burying
 * it to show a bigger number on the card would be the first lie on the first
 * screen.
 *
 * A ONE-OFF PACK DOES NOT WIN AGAINST A SUBSCRIPTION, and finding out why is
 * what this function is for (17 Sep 2026). `period: "once"` is the shape of
 * two different products: a prepaid pack sold on its own, and a TOP-UP sold
 * alongside a monthly plan - `topUpOffer` below already reads it the second
 * way, and picks the cheapest `once` tier as the thing to offer somebody
 * running low. A top-up is by design the smallest number on the pricing
 * table, because it is an add-on to a plan you already hold.
 *
 * So the naive "cheapest of everything" answered "From $9 once" for an agent
 * whose real entry price is $19 a month - a number nobody can actually start
 * at, on the card that decides whether they click. Caught by rendering a
 * seeded agent's social card and reading it.
 *
 * The rule: when an agent has any recurring tier, the entry price is the
 * cheapest of THOSE, because a subscription is a way in and an add-on is
 * not. When every tier is one-off, packs are the whole product and the
 * cheapest of them is exactly right.
 */
/** Whether a tier has anything to CANCEL: a paid monthly or yearly one. A
 *  pack and a free tier have no next payment, so a Cancel beside them points
 *  at a billing portal with nothing in it (27 Sep 2026). */
export function isCancellable(tier: { period: string | null; priceAmount: number | null }): boolean {
  return (tier.period === "month" || tier.period === "year") && (tier.priceAmount ?? 0) > 0;
}

export function planFromLabel(plans: AgentPlan[]): string | null {
  if (plans.length === 0) return null;
  const recurring = plans.filter((plan) => plan.period !== "once");
  const entries = recurring.length > 0 ? recurring : plans;
  const cheapest = [...entries].sort((a, b) => a.priceAmount - b.priceAmount)[0]!;
  const label = planPriceLabel(cheapest);
  // "From" against the WHOLE set, not just the entry tiers: an agent with one
  // plan and one top-up does have more to pay than the plan alone.
  return plans.length > 1 && cheapest.priceAmount > 0 ? `From ${label}` : label;
}

// WRITES ----------------------------------------------------------------

export type PlanInput = {
  id?: string;
  name: string;
  blurb?: string | null;
  priceAmount: number;
  currency: string;
  grantRuns: number;
  period: PlanPeriod;
  checkoutUrl?: string | null;
};

/**
 * Validate one tier as it arrived from the form.
 *
 * THE CHECKOUT URL IS THE PART THAT MATTERS. It is builder-supplied text that
 * ends up as an anchor on a page strangers read, so it is checked for a scheme
 * rather than trusted: https only, parsed by the URL constructor instead of a
 * regex, which is what keeps `javascript:` and every other scheme out by
 * construction. The host is deliberately NOT restricted to known processors -
 * the whole premise is that the builder brings their own, and an allowlist
 * here would be us deciding who they may take money with.
 */
export function validatePlan(input: PlanInput): { ok: true } | { ok: false; error: string } {
  const name = input.name?.trim() ?? "";
  if (!name) return { ok: false, error: "A tier needs a name." };
  if (name.length > MAX_PLAN_NAME) {
    return { ok: false, error: `Tier names are ${MAX_PLAN_NAME} characters or fewer.` };
  }
  if ((input.blurb?.length ?? 0) > MAX_PLAN_BLURB) {
    return { ok: false, error: `That one-liner is longer than ${MAX_PLAN_BLURB} characters.` };
  }
  if (!Number.isInteger(input.priceAmount) || input.priceAmount < 0) {
    return { ok: false, error: "A price is a whole number of cents, or zero." };
  }
  if (!CURRENCY_RE.test(input.currency ?? "")) {
    return { ok: false, error: "Currency should be a three-letter code, like usd or inr." };
  }
  if (!Number.isInteger(input.grantRuns) || input.grantRuns < 1) {
    return { ok: false, error: "A tier has to include at least one run." };
  }
  if (input.grantRuns > MAX_GRANT_RUNS) {
    return { ok: false, error: `A tier can include up to ${MAX_GRANT_RUNS.toLocaleString("en-US")} runs.` };
  }
  if (!(PLAN_PERIODS as readonly string[]).includes(input.period)) {
    return { ok: false, error: "Pick monthly, yearly, or a one-off pack." };
  }
  // A paid tier with nowhere to pay is a button that goes nowhere; a free tier
  // with a checkout link is a contradiction. Both are caught here rather than
  // discovered by a customer.
  const url = input.checkoutUrl?.trim();
  if (input.priceAmount > 0 && !url) {
    return { ok: false, error: "A paid tier needs the checkout link from your payment processor." };
  }
  if (input.priceAmount === 0 && url) {
    return { ok: false, error: "A free tier should not have a checkout link." };
  }
  if (url) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return { ok: false, error: "That checkout link is not a valid URL." };
    }
    if (parsed.protocol !== "https:") {
      return { ok: false, error: "A checkout link has to be https." };
    }
  }
  return { ok: true };
}

/** Replace an agent's whole pricing table in one write.
 *
 *  WHOLE-LIST RATHER THAN PER-ROW because that is what the form edits: a
 *  builder rearranges tiers, renames one and drops another in a single pass,
 *  and reconciling that as a stream of individual edits is how order and
 *  identity get lost. Rows the new list no longer mentions are ARCHIVED, never
 *  deleted - see schema.ts. */
export async function replacePlans(
  d1: D1Database,
  params: { organizationId: string; agentName: string; plans: PlanInput[] },
): Promise<AgentPlan[]> {
  const db = drizzle(d1, { schema });
  const now = new Date();
  const existing = await listPlans(d1, {
    organizationId: params.organizationId,
    agentName: params.agentName,
  });
  const keep = new Set(params.plans.map((p) => p.id).filter(Boolean) as string[]);

  const statements = [
    ...existing
      .filter((row) => !keep.has(row.id))
      .map((row) =>
        db
          .update(schema.agentPlan)
          .set({ archivedAt: now, updatedAt: now })
          .where(eq(schema.agentPlan.id, row.id)),
      ),
    ...params.plans.map((plan, index) => {
      const values = {
        id: plan.id ?? crypto.randomUUID(),
        organizationId: params.organizationId,
        agentName: params.agentName,
        name: plan.name.trim(),
        blurb: plan.blurb?.trim() || null,
        priceAmount: plan.priceAmount,
        currency: plan.currency.toLowerCase(),
        grantRuns: plan.grantRuns,
        period: plan.period,
        checkoutUrl: plan.checkoutUrl?.trim() || null,
        sort: index,
        // An edit un-archives: re-adding a tier you removed should bring the
        // same row back rather than strand the old one and mint a twin.
        archivedAt: null,
        updatedAt: now,
      };
      return db
        .insert(schema.agentPlan)
        .values(values)
        .onConflictDoUpdate({ target: schema.agentPlan.id, set: values });
    }),
  ];

  if (statements.length > 0) {
    const [first, ...rest] = statements;
    await db.batch([first!, ...rest]);
  }
  return listPlans(d1, params);
}

// DISPLAY ---------------------------------------------------------------

/** Currencies whose smallest unit IS the unit - no cents to divide by. Storing
 *  every price in minor units is right, but "minor" is not always a hundredth,
 *  and dividing a yen price by a hundred would show a price a hundred times
 *  too small. */
const ZERO_DECIMAL = new Set(["jpy", "krw", "vnd", "clp", "isk", "xaf", "xof", "xpf"]);

export function formatPrice(amount: number, currency: string): string {
  const code = currency.toLowerCase();
  const zero = ZERO_DECIMAL.has(code);
  const value = zero ? amount : amount / 100;
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: code.toUpperCase(),
      minimumFractionDigits: zero || value % 1 === 0 ? 0 : 2,
    }).format(value);
  } catch {
    // An unknown-but-well-formed code should still render a number rather than
    // throw the whole page away.
    return `${value} ${code.toUpperCase()}`;
  }
}

/** What the form types, in the unit the column stores. Returns null for text
 *  that is not a price at all, so a typo is a refusal rather than a zero. */
export function toMinorUnits(text: string, currency: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return null;
  // Round rather than truncate: 19.99 is 1998.9999... in binary floating point,
  // and truncating it would quietly charge a cent less than the builder typed.
  return ZERO_DECIMAL.has(currency.toLowerCase()) ? Math.round(value) : Math.round(value * 100);
}

/** The inverse, for putting a stored price back into the form. */
export function fromMinorUnits(amount: number, currency: string): string {
  if (ZERO_DECIMAL.has(currency.toLowerCase())) return String(amount);
  return (amount / 100).toFixed(2).replace(/\.00$/, "");
}

/** "$5/mo", "$49/yr", "$20 once", "Free". */
export function planPriceLabel(plan: AgentPlan): string {
  if (plan.priceAmount === 0) return "Free";
  const price = formatPrice(plan.priceAmount, plan.currency);
  if (plan.period === "month") return `${price}/mo`;
  if (plan.period === "year") return `${price}/yr`;
  return `${price} once`;
}

/** "100 runs a month", "500 runs, no expiry". */
export function planAllowanceLabel(plan: AgentPlan): string {
  const runs = `${plan.grantRuns.toLocaleString("en")} ${plan.grantRuns === 1 ? "run" : "runs"}`;
  if (plan.period === "month") return `${runs} a month`;
  if (plan.period === "year") return `${runs} a year`;
  return `${runs}, no expiry`;
}

/**
 * WHICH TIER TO OFFER SOMEBODY WHO IS RUNNING OUT (17 Sep 2026, slice 4).
 *
 * THE FIRST CHOICE IS A ONE-OFF PACK, and the reason is what the customer is
 * actually asking for at that moment: more runs, now, without changing what
 * they pay every month. A `once` tier never expires, so buying one stacks on
 * top of the month already running rather than replacing it - the meter
 * spends the perishable grant first and falls through to the pack on its own,
 * with nothing to configure and no special case anywhere in the code.
 *
 * THE FALLBACK IS THE CHEAPEST PAID TIER, and it is labelled differently by
 * the caller, because offering a monthly subscription to somebody who wants
 * ten more runs today is the wrong button - but offering nothing is worse
 * than offering the wrong thing when the alternative is a dead end.
 *
 * `kind` is what lets the caller say which of those two happened. It is
 * returned rather than re-derived so the decision is made once, here, where
 * the reasoning lives.
 *
 * Cheapest rather than largest, deliberately: this is an unplanned purchase
 * somebody makes to get unstuck, and the smallest one that does the job is
 * the honest default. A builder who wants the bigger pack offered can price
 * it lower per run, which is what they would do anyway.
 */
/**
 * WHEN A BALANCE COUNTS AS LOW - a fifth of the allowance, floored at five
 * runs, capped at what was granted.
 *
 * DUPLICATED FROM apps/agent's `allowance.ts` AS LITERALS, not shared. The
 * two Workers deliberately share no code (CLAUDE.md, same rule as
 * PRIMARY_AGENT_NAME and the token issuer strings), so this is the same trade
 * those already make. The agent's copy is authoritative: it computes `low`
 * and sends it on the balance frame, and every surface prefers that flag when
 * it has one. This exists for the moment BEFORE the first frame arrives -
 * somebody opening a chat page with three runs left, who has not sent
 * anything yet and so has nothing but the REST read to go on.
 *
 * If these two ever need to differ, they are already separate. If they drift
 * by accident, the symptom is a banner that appears one run early or late,
 * which is why the agent's copy - the one that also drives the refusal - is
 * the one to trust.
 */
export const LOW_BALANCE_FLOOR = 5;
export const LOW_BALANCE_FRACTION = 0.2;

export function lowBalanceThreshold(granted: number): number {
  if (granted <= 0) return 0;
  return Math.min(granted, Math.max(LOW_BALANCE_FLOOR, Math.ceil(granted * LOW_BALANCE_FRACTION)));
}

/** True when there are runs left but not many. False at zero, which is not a
 *  warning any more - the agent refuses in its own words there. */
export function isLowBalance(remaining: number, granted: number): boolean {
  if (remaining <= 0) return false;
  return remaining <= lowBalanceThreshold(granted);
}

export type TopUpOffer = { plan: AgentPlan; kind: "pack" | "subscription" };

export function topUpOffer(plans: AgentPlan[]): TopUpOffer | null {
  const buyable = plans.filter((plan) => plan.priceAmount > 0 && plan.checkoutUrl);
  const byPrice = (a: AgentPlan, b: AgentPlan) => a.priceAmount - b.priceAmount;
  const pack = buyable.filter((plan) => plan.period === "once").sort(byPrice)[0];
  if (pack) return { plan: pack, kind: "pack" };
  const sub = buyable.slice().sort(byPrice)[0];
  return sub ? { plan: sub, kind: "subscription" } : null;
}

/** The words on the button. A pack says what it buys, because that is the
 *  whole reason somebody is pressing it; a subscription does not, because
 *  "500 runs" on a recurring charge reads as a one-off and is the kind of
 *  misunderstanding that ends in a chargeback the builder has to handle. */
export function topUpLabel(offer: TopUpOffer): string {
  if (offer.kind === "pack") {
    return `Add ${offer.plan.grantRuns.toLocaleString("en")} runs - ${formatPrice(offer.plan.priceAmount, offer.plan.currency)}`;
  }
  return `See plans from ${formatPrice(offer.plan.priceAmount, offer.plan.currency)}`;
}

/**
 * The builder's checkout link with THE ONE THING STRANDED ADDS: a reference
 * that says which customer is paying.
 *
 * WHY `client_reference_id` AND NOT AN EMAIL. Verified against Stripe's own
 * documentation for payment-link URL parameters: the value may be alphanumeric
 * with dashes or underscores, up to 200 characters, and it comes back on the
 * `checkout.session.completed` event. `end_user.id` is a UUID that fits that
 * charset exactly, carries no personal information, and is already scoped per
 * organization - so it identifies the payer to the one builder who needs to
 * know and is meaningless to anyone else. Matching a payment by billing email
 * would attach it to the wrong person the first time somebody paid with an
 * address that is not their Google login, silently, with nothing in the data
 * to show it had happened.
 *
 * Stripe drops values it considers invalid without saying so, so this refuses
 * to guess: an id that would not survive the trip is left off entirely and the
 * payment lands unmatched, which is visible, rather than arriving mislabelled.
 *
 * THE TIER'S ID GOES ALONG TOO, as `<endUserId>__<planId>`. Without it the
 * event says a payment happened and nothing about WHAT was bought - and the
 * obvious substitute, matching the amount back to a tier, breaks the first
 * time two tiers cost the same or somebody uses a discount code. Both halves
 * are UUIDs, so the pair is 74 characters of the allowed alphabet and the
 * double underscore cannot occur inside either half.
 */
export function checkoutHref(
  plan: AgentPlan,
  endUserId: string,
): string | null {
  if (!plan.checkoutUrl) return null;
  const reference = `${endUserId}__${plan.id}`;
  try {
    const url = new URL(plan.checkoutUrl);
    if (/^[A-Za-z0-9_-]{1,200}$/.test(reference)) {
      url.searchParams.set("client_reference_id", reference);
    }
    return url.toString();
  } catch {
    return plan.checkoutUrl;
  }
}
