import { describe, expect, it } from "vitest";
import { CRITICAL_KINDS, safeHref } from "./notifications";

describe("notifications", () => {
  it("emails only what stops work, parks money or deletes work", () => {
    // agent_expiring: two days before we delete somebody's work.
    expect([...CRITICAL_KINDS].sort()).toEqual(["agent_expiring", "out_of_credit", "unmatched_payment"]);
  });
  it("keeps links on this site", () => {
    expect(safeHref("/agents/triage/customers")).toBe("/agents/triage/customers");
    expect(safeHref("https://evil.example")).toBeNull();
    expect(safeHref("//evil.example")).toBeNull();
  });
});
