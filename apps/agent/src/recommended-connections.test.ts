import { describe, expect, it } from "vitest";
import { validateConfigPatch, MAX_RECOMMENDED_CONNECTIONS } from "./agent-config";
import { parseRecommendedConnections } from "./agent-profile";

const ok = { vendorId: null, label: "Linear", reason: "file tickets" };

describe("validateConfigPatch - recommendedConnections", () => {
  it("accepts a one-click entry and a paste-a-URL entry side by side", () => {
    // The whole point of the field: the model marks which of the two paths
    // each vendor takes, and both shapes are legal in one proposal.
    expect(
      validateConfigPatch({
        profile: {
          recommendedConnections: [
            { vendorId: "linear", label: "Linear", reason: "file tickets" },
            { vendorId: null, label: "Acme CRM", reason: "read deal stages" },
          ],
        },
      }),
    ).toEqual({ ok: true });
  });

  it("accepts an empty array - a job that needs no vendor at all", () => {
    expect(validateConfigPatch({ profile: { recommendedConnections: [] } })).toEqual({ ok: true });
  });

  it("leaves the field alone when the patch omits it", () => {
    // An instructions-only edit from the agent form must not read as
    // "clear every recommendation".
    expect(validateConfigPatch({ profile: { instructions: "watch errors" } })).toEqual({ ok: true });
  });

  it("rejects a missing label - a card with no name is unactionable", () => {
    const result = validateConfigPatch({
      profile: { recommendedConnections: [{ vendorId: null, label: "  ", reason: "x" }] },
    });
    expect(result.ok).toBe(false);
  });

  it("rejects a vendorId that is neither a string nor explicitly null", () => {
    // null is meaningful here - it is the "not on the one-click list" signal,
    // not a missing value - so undefined must not quietly pass as null.
    const result = validateConfigPatch({
      profile: {
        recommendedConnections: [{ label: "Acme", reason: "x" } as unknown as typeof ok],
      },
    });
    expect(result.ok).toBe(false);
  });

  it("bounds the list", () => {
    const many = Array.from({ length: MAX_RECOMMENDED_CONNECTIONS + 1 }, (_, i) => ({
      vendorId: null,
      label: `V${i}`,
      reason: "x",
    }));
    const result = validateConfigPatch({ profile: { recommendedConnections: many } });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain(String(MAX_RECOMMENDED_CONNECTIONS));
  });

  it("still rejects an unknown bucket-A tool id beside a valid connection", () => {
    // The two fields are validated independently; adding one must not have
    // opened a hole in the other.
    const result = validateConfigPatch({
      profile: { tools: ["bash"], recommendedConnections: [ok] },
    });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain("bash");
  });
});

describe("parseRecommendedConnections", () => {
  it("round-trips what the write path stores", () => {
    expect(parseRecommendedConnections(JSON.stringify([ok]))).toEqual([ok]);
  });

  it("degrades to no recommendations rather than throwing", () => {
    // A bad row must cost a cold vendor card, never a failed config read.
    for (const bad of [null, undefined, "", "not json", "{}", '"a string"', "[1,2,3]"]) {
      expect(parseRecommendedConnections(bad)).toEqual([]);
    }
  });

  it("drops malformed entries but keeps the good ones beside them", () => {
    const mixed = JSON.stringify([ok, { label: 42 }, { vendorId: 1, label: "x", reason: "y" }]);
    expect(parseRecommendedConnections(mixed)).toEqual([ok]);
  });
});
