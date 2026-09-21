import { describe, expect, it } from "vitest";
import { cycleFor, hashSeed } from "./live-blobatar";

// EVERY BLOBATAR ON A PAGE POSING IN UNISON was the bug this replaced. What
// keeps them apart is the name, so this is about spread and stability - not
// about the timers, which are React's.
describe("cycleFor", () => {
  const seeds = [
    "stranded:team:acme",
    "stranded:agent:acme/triage",
    "stranded:agent:acme/billing",
    "stranded:user:someone@example.com",
    "stranded:user:someone-else@example.com",
    "stranded:agent:other/triage",
  ];

  it("is stable for one name", () => {
    expect(cycleFor(seeds[0])).toEqual(cycleFor(seeds[0]));
    expect(hashSeed("a")).toBe(hashSeed("a"));
  });

  it("starts different names on different poses and different rhythms", () => {
    const starts = new Set(seeds.map((s) => cycleFor(s).start));
    const periods = new Set(seeds.map((s) => cycleFor(s).period));
    // Six names over six poses will collide sometimes; what must not happen
    // is all six agreeing, which is the symptom being fixed.
    expect(starts.size).toBeGreaterThan(1);
    expect(periods.size).toBeGreaterThan(1);
  });

  it("keeps the period and the offset usable", () => {
    for (const seed of seeds) {
      const { start, period, offset } = cycleFor(seed);
      expect(start).toBeGreaterThanOrEqual(0);
      // A period at or below zero is a setInterval that never rests.
      expect(period).toBeGreaterThan(4_000);
      expect(offset).toBeGreaterThanOrEqual(0);
      expect(offset).toBeLessThan(period);
    }
  });
});
