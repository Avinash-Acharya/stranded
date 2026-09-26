import { describe, expect, it } from "vitest";
import {
  checkoutHref,
  isCancellable,
  isLowBalance,
  lowBalanceThreshold,
  topUpLabel,
  topUpOffer,
  formatPrice,
  fromMinorUnits,
  planAllowanceLabel,
  planFromLabel,
  planListingKey,
  planPriceLabel,
  toMinorUnits,
  validatePlan,
  type AgentPlan,
  type PlanInput,
} from "./plans";

// The pure half of pricing: what a builder may declare, how a price survives
// the round trip through a text input, and the one thing Stranded adds to a
// checkout link. The D1 half is covered by using it.

function plan(overrides: Partial<AgentPlan> = {}): AgentPlan {
  return {
    id: "p1",
    agentName: "triage",
    name: "Starter",
    blurb: null,
    priceAmount: 500,
    currency: "usd",
    grantRuns: 100,
    period: "month",
    checkoutUrl: "https://buy.stripe.com/test_123",
    sort: 0,
    archivedAt: null,
    ...overrides,
  };
}

function input(overrides: Partial<PlanInput> = {}): PlanInput {
  return {
    name: "Starter",
    priceAmount: 500,
    currency: "usd",
    grantRuns: 100,
    period: "month",
    checkoutUrl: "https://buy.stripe.com/test_123",
    ...overrides,
  };
}

describe("validatePlan", () => {
  it("accepts a paid tier with a checkout link", () => {
    expect(validatePlan(input())).toEqual({ ok: true });
  });

  it("accepts a free tier with no checkout link", () => {
    expect(validatePlan(input({ priceAmount: 0, checkoutUrl: null }))).toEqual({ ok: true });
  });

  it("refuses a paid tier with nowhere to pay", () => {
    const result = validatePlan(input({ checkoutUrl: null }));
    expect(result.ok).toBe(false);
  });

  it("refuses a free tier that still carries a checkout link", () => {
    const result = validatePlan(input({ priceAmount: 0 }));
    expect(result.ok).toBe(false);
  });

  // The one that matters: this URL becomes an anchor on a page strangers read.
  it("refuses a non-https checkout link", () => {
    for (const url of ["http://buy.example.com/x", "javascript:alert(1)", "not a url"]) {
      expect(validatePlan(input({ checkoutUrl: url })).ok).toBe(false);
    }
  });

  it("refuses a tier that includes no runs", () => {
    expect(validatePlan(input({ grantRuns: 0 })).ok).toBe(false);
    expect(validatePlan(input({ grantRuns: 1.5 })).ok).toBe(false);
  });

  it("caps a tier at the runs included in our own bill", () => {
    expect(validatePlan(input({ grantRuns: 10_000 })).ok).toBe(true);
    expect(validatePlan(input({ grantRuns: 10_001 })).ok).toBe(false);
  });

  it("refuses a fractional or negative price", () => {
    expect(validatePlan(input({ priceAmount: -1 })).ok).toBe(false);
    expect(validatePlan(input({ priceAmount: 4.5 })).ok).toBe(false);
  });

  it("refuses a currency that is not three letters", () => {
    expect(validatePlan(input({ currency: "dollars" })).ok).toBe(false);
    expect(validatePlan(input({ currency: "" })).ok).toBe(false);
  });

  it("refuses an unnamed tier", () => {
    expect(validatePlan(input({ name: "   " })).ok).toBe(false);
  });
});

describe("minor units", () => {
  it("round-trips a price through the form", () => {
    for (const amount of [0, 5, 500, 1999, 100000]) {
      expect(toMinorUnits(fromMinorUnits(amount, "usd"), "usd")).toBe(amount);
    }
  });

  // 19.99 * 100 is 1998.9999999999998 in floating point; truncating it would
  // quietly charge a cent less than the builder typed.
  it("rounds rather than truncates", () => {
    expect(toMinorUnits("19.99", "usd")).toBe(1999);
    expect(toMinorUnits("0.07", "usd")).toBe(7);
  });

  it("treats a zero-decimal currency as having no cents", () => {
    expect(toMinorUnits("500", "jpy")).toBe(500);
    expect(fromMinorUnits(500, "jpy")).toBe("500");
    expect(formatPrice(500, "jpy")).toContain("500");
  });

  it("refuses text that is not a price rather than reading it as zero", () => {
    for (const text of ["five", "1.234", "-2", "1,000", "1e3"]) {
      expect(toMinorUnits(text, "usd")).toBeNull();
    }
  });

  it("reads an empty field as free", () => {
    expect(toMinorUnits("", "usd")).toBe(0);
  });
});

describe("labels", () => {
  it("names the period", () => {
    expect(planPriceLabel(plan({ period: "month" }))).toBe("$5/mo");
    expect(planPriceLabel(plan({ period: "year" }))).toBe("$5/yr");
    expect(planPriceLabel(plan({ period: "once" }))).toBe("$5 once");
  });

  it("calls a zero price free rather than $0.00", () => {
    expect(planPriceLabel(plan({ priceAmount: 0 }))).toBe("Free");
  });

  it("says when runs do not expire", () => {
    expect(planAllowanceLabel(plan({ period: "once" }))).toBe("100 runs, no expiry");
    expect(planAllowanceLabel(plan({ period: "month" }))).toBe("100 runs a month");
    expect(planAllowanceLabel(plan({ grantRuns: 1 }))).toBe("1 run a month");
  });
});

describe("the cheapest tier, as a directory card says it", () => {
  it("says nothing at all when a builder has declared no tiers", () => {
    expect(planFromLabel([])).toBeNull();
  });

  // One tier is a price, not a floor. "From $5/mo" when $5/mo is the only
  // thing on offer implies a ceiling that does not exist.
  it("quotes a lone tier as a price rather than as a floor", () => {
    expect(planFromLabel([plan({ priceAmount: 500, period: "month" })])).toBe("$5/mo");
  });

  it("quotes the smallest of several as a floor", () => {
    expect(
      planFromLabel([
        plan({ id: "a", priceAmount: 2000, period: "month" }),
        plan({ id: "b", priceAmount: 500, period: "month" }),
      ]),
    ).toBe("From $5/mo");
  });

  // The honest answer, not the flattering one: a free tier genuinely is the
  // least somebody could pay, and hiding it to print a bigger number on the
  // card would be the first lie on the first screen.
  it("leads with a free tier when there is one", () => {
    expect(
      planFromLabel([
        plan({ id: "paid", priceAmount: 2000, period: "month" }),
        plan({ id: "free", priceAmount: 0, period: "month" }),
      ]),
    ).toBe("Free");
  });

  it("does not order by the number a reader sees, which spans periods", () => {
    // $49/yr is cheaper per year than $5/mo and the sort is on minor units,
    // so the floor is the $5 - which is also the smallest single payment.
    expect(
      planFromLabel([
        plan({ id: "y", priceAmount: 4900, period: "year" }),
        plan({ id: "m", priceAmount: 500, period: "month" }),
      ]),
    ).toBe("From $5/mo");
  });

  // The bug this describe block exists to hold shut. `period: "once"` is the
  // shape of a top-up as well as of a standalone pack, and `topUpOffer`
  // already reads a `once` tier alongside a subscription as the top-up - so
  // a pack is by design the smallest number on the table and is not a way in.
  // Quoting it printed "From $9 once" on the card of an agent whose real
  // entry price is $19 a month.
  it("ignores a one-off pack when there is a subscription to start on", () => {
    expect(
      planFromLabel([
        plan({ id: "starter", priceAmount: 1900, period: "month" }),
        plan({ id: "team", priceAmount: 4900, period: "month" }),
        plan({ id: "pack", priceAmount: 900, period: "once" }),
      ]),
    ).toBe("From $19/mo");
  });

  it("quotes a pack when packs are the whole product", () => {
    // Nothing recurring on offer, so the cheapest one-off IS the entry
    // price - there is no plan being added to.
    expect(
      planFromLabel([
        plan({ id: "small", priceAmount: 900, period: "once" }),
        plan({ id: "big", priceAmount: 2900, period: "once" }),
      ]),
    ).toBe("From $9 once");
  });

  it("still leads with free even when a cheaper pack exists", () => {
    // A free tier is a real way in whatever the packs cost, and it is the
    // one number a reader can act on without paying anything.
    expect(
      planFromLabel([
        plan({ id: "free", priceAmount: 0, period: "month" }),
        plan({ id: "pack", priceAmount: 500, period: "once" }),
      ]),
    ).toBe("Free");
  });

  it("quotes a lone subscription as a price even beside a pack", () => {
    // One way in is a price, not a floor - but the pack means there IS more
    // to pay, so "From" is right here where it was not for a lone tier.
    expect(
      planFromLabel([
        plan({ id: "only", priceAmount: 1900, period: "month" }),
        plan({ id: "pack", priceAmount: 900, period: "once" }),
      ]),
    ).toBe("From $19/mo");
  });
});

describe("how a directory row is keyed", () => {
  // An agent name is unique within a team and not across the product, so the
  // pair is the identity. Keying on the name alone would print one team's
  // price on another team's card.
  it("is the team and the agent together", () => {
    expect(planListingKey("acme", "triage")).toBe("acme/triage");
    expect(planListingKey("acme", "triage")).not.toBe(planListingKey("other", "triage"));
  });
});

describe("checkoutHref", () => {
  // Verified against Stripe's payment-link URL parameter documentation:
  // alphanumeric, dashes and underscores, up to 200 characters, echoed back on
  // checkout.session.completed.
  it("appends the reference that identifies the payer AND the tier", () => {
    const href = checkoutHref(plan(), "0199b2c1-4a5e-7f00-8c1d-2b3a4c5d6e7f")!;
    expect(new URL(href).searchParams.get("client_reference_id")).toBe(
      "0199b2c1-4a5e-7f00-8c1d-2b3a4c5d6e7f__p1",
    );
  });

  // Two UUIDs and a separator is 74 characters of alphanumerics, dashes and
  // underscores - inside the 200 Stripe documents, and inside the alphabet it
  // documents.
  it("stays within what the processor will carry", () => {
    const href = checkoutHref(
      plan({ id: "0199b2c1-4a5e-7f00-8c1d-2b3a4c5d6e70" }),
      "0199b2c1-4a5e-7f00-8c1d-2b3a4c5d6e7f",
    )!;
    const reference = new URL(href).searchParams.get("client_reference_id")!;
    expect(reference.length).toBeLessThanOrEqual(200);
    expect(reference).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("keeps the query string the builder already had", () => {
    const href = checkoutHref(
      plan({ checkoutUrl: "https://buy.stripe.com/x?prefilled_promo_code=EARLY" }),
      "abc123",
    )!;
    const params = new URL(href).searchParams;
    expect(params.get("prefilled_promo_code")).toBe("EARLY");
    expect(params.get("client_reference_id")).toBe("abc123__p1");
  });

  it("has no link at all for a free tier", () => {
    expect(checkoutHref(plan({ priceAmount: 0, checkoutUrl: null }), "abc123")).toBeNull();
  });

  // Stripe drops a value it considers invalid WITHOUT saying so, so sending
  // one anyway would produce a payment that looks matched and is not. Better
  // an unmatched payment, which is visible, than a mislabelled one.
  it("omits a reference that would not survive the trip", () => {
    const href = checkoutHref(plan(), "not a valid id!")!;
    expect(new URL(href).searchParams.get("client_reference_id")).toBeNull();
  });
});

describe("the top-up offer", () => {
  const monthly = plan({ id: "m", name: "Starter", priceAmount: 500, period: "month" });
  const pack = plan({
    id: "p",
    name: "Top-up 500",
    priceAmount: 900,
    period: "once",
    grantRuns: 500,
  });

  // A pack never expires, so buying one stacks on top of the month already
  // running instead of replacing it - which is the thing somebody who is out
  // of runs actually wants.
  it("prefers a one-off pack over a subscription", () => {
    const offer = topUpOffer([monthly, pack])!;
    expect(offer.kind).toBe("pack");
    expect(offer.plan.id).toBe("p");
  });

  it("falls back to the cheapest paid tier when there is no pack", () => {
    const pricier = plan({ id: "x", name: "Pro", priceAmount: 2000, period: "month" });
    const offer = topUpOffer([pricier, monthly])!;
    expect(offer.kind).toBe("subscription");
    expect(offer.plan.id).toBe("m");
  });

  it("picks the cheapest pack, not the biggest", () => {
    const big = plan({ id: "big", priceAmount: 4000, period: "once", grantRuns: 5000 });
    expect(topUpOffer([big, pack])!.plan.id).toBe("p");
  });

  // A free tier is not something to offer somebody who has run out of it,
  // and a paid tier with no link is a button that goes nowhere.
  it("ignores free tiers and tiers with nowhere to pay", () => {
    const free = plan({ id: "f", priceAmount: 0, checkoutUrl: null });
    const linkless = plan({ id: "l", priceAmount: 500, checkoutUrl: null, period: "once" });
    expect(topUpOffer([free, linkless])).toBeNull();
  });

  it("has nothing to offer when there are no tiers", () => {
    expect(topUpOffer([])).toBeNull();
  });

  // A pack says what it buys, because that is why somebody presses it. A
  // subscription must not, or "500 runs" on a recurring charge reads as a
  // one-off purchase.
  it("says what a pack buys and what a subscription starts at", () => {
    expect(topUpLabel(topUpOffer([pack])!)).toBe("Add 500 runs - $9");
    expect(topUpLabel(topUpOffer([monthly])!)).toBe("See plans from $5");
  });
});

describe("when a balance counts as low", () => {
  // This app's copy of the agent's rule, used only before the first live
  // balance frame arrives. If the two drift, a banner appears one run early
  // or late - so they are checked against the same numbers here.
  it("warns at a fifth, floored at five, capped at the grant", () => {
    expect(lowBalanceThreshold(100)).toBe(20);
    expect(lowBalanceThreshold(20)).toBe(5);
    expect(lowBalanceThreshold(3)).toBe(3);
    expect(lowBalanceThreshold(0)).toBe(0);
  });

  it("is false at zero, which is a refusal rather than a warning", () => {
    expect(isLowBalance(0, 100)).toBe(false);
    expect(isLowBalance(20, 100)).toBe(true);
    expect(isLowBalance(21, 100)).toBe(false);
  });
});

describe("isCancellable", () => {
  it("is true only for a paid monthly or yearly tier", () => {
    expect(isCancellable({ period: "month", priceAmount: 500 })).toBe(true);
    expect(isCancellable({ period: "year", priceAmount: 5000 })).toBe(true);
    expect(isCancellable({ period: "once", priceAmount: 500 })).toBe(false);
    expect(isCancellable({ period: "month", priceAmount: 0 })).toBe(false);
    expect(isCancellable({ period: null, priceAmount: null })).toBe(false);
  });
});
