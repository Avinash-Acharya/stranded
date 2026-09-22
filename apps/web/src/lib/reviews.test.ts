import { describe, expect, it } from "vitest";
import { isValidRating, normaliseAuthorName, normaliseBody, summariseReviews } from "./reviews";

describe("summariseReviews", () => {
  it("reports no average at all when nobody has rated it", () => {
    // Not zero. An unreviewed listing drawn as a nought-star agent is one
    // punished for being new, which is how a directory stops filling up.
    expect(summariseReviews([])).toEqual({ count: 0, average: null });
  });

  it("averages to one decimal", () => {
    expect(summariseReviews([5, 4, 4])).toEqual({ count: 3, average: 4.3 });
  });

  it("keeps a whole number whole", () => {
    expect(summariseReviews([4, 4, 4])).toEqual({ count: 3, average: 4 });
  });
});

describe("isValidRating", () => {
  it("takes the five the form can produce", () => {
    expect([1, 2, 3, 4, 5].every(isValidRating)).toBe(true);
  });

  it("refuses anything else rather than clamping it", () => {
    // A browser sending 0, 6 or 4.7 is not a user who nearly got it right -
    // it is a request the form cannot make, so it is refused.
    for (const value of [0, 6, 4.7, -1, "5", null, undefined, NaN]) {
      expect(isValidRating(value)).toBe(false);
    }
  });
});

describe("normaliseBody", () => {
  it("treats whitespace as no words at all", () => {
    expect(normaliseBody("   \n ")).toBeNull();
  });

  it("caps an essay", () => {
    expect(normaliseBody("x".repeat(5000))?.length).toBe(1500);
  });
});

describe("normaliseAuthorName", () => {
  it("prefers what the author typed", () => {
    expect(normaliseAuthorName("Sam", "Samantha Okafor")).toBe("Sam");
  });

  it("falls back to the account name when they cleared the field", () => {
    expect(normaliseAuthorName("  ", "Samantha Okafor")).toBe("Samantha Okafor");
  });

  it("never leaves a review unsigned", () => {
    expect(normaliseAuthorName(null, null)).toBe("A customer");
  });
});
