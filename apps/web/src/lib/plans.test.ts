import { describe, expect, it } from "vitest";
import {
  checkoutHref,
  formatPrice,
  fromMinorUnits,
  planAllowanceLabel,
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
