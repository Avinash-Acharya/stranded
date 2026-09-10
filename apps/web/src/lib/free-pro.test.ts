import { describe, expect, it } from "vitest";
import { FREE_PRO } from "./free-pro";
import { PLAN_LIMITS } from "./plan";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

describe("FREE_PRO", () => {
  // The landing page prints these two numbers as marketing copy while
  // planAgentCreation and the membership limit enforce the real ones. A page
  // advertising six agents on a plan that refuses the sixth is worse than a
  // page that advertises nothing.
  it("advertises the ceilings the pro plan actually enforces", () => {
    expect(FREE_PRO.maxAgents).toBe(PLAN_LIMITS.pro.maxAgents);
    expect(FREE_PRO.maxMembers).toBe(PLAN_LIMITS.pro.maxMembers);
  });

  it("spells one date three ways and means the same day each time", () => {
    const [year, month, day] = FREE_PRO.untilIso.split("-").map(Number);
    expect(FREE_PRO.until).toBe(`${day} ${MONTHS[month - 1]} ${year}`);
    expect(FREE_PRO.untilShort).toBe(`${day} ${MONTHS[month - 1].slice(0, 3)} ${year}`);
  });

  it("is a real calendar date", () => {
    expect(FREE_PRO.untilIso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(`${FREE_PRO.untilIso}T00:00:00Z`).toISOString().slice(0, 10)).toBe(
      FREE_PRO.untilIso,
    );
  });

  // This one fails on the morning after the offer lapses, and that is the
  // point: deploy.mjs runs the tests, so a deploy cannot ship a landing page
  // and a Terms page still advertising a date that has passed. The landing
  // page claiming seven triggers for two deploys before anyone noticed is the
  // failure this is guarding against, in a place where the claim is money.
  //
  // To clear it: move FREE_PRO.untilIso (and the two spellings beside it)
  // forward, or delete the offer from ThreeLinesSection, CtaSection and
  // terms/page.tsx and delete this file. Either is a two-minute job; leaving
  // a lapsed promise on the page is not.
  it("has not lapsed - see the comment if this is what broke your deploy", () => {
    const endOfDay = new Date(`${FREE_PRO.untilIso}T23:59:59Z`).getTime();
    expect(endOfDay).toBeGreaterThan(Date.now());
  });
});
