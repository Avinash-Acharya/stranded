import { describe, expect, it } from "vitest";
import { CRITICAL_KINDS, safeHref } from "./notifications";

describe("notifications", () => {
  it("emails only what stops work or parks money", () => {
    expect([...CRITICAL_KINDS].sort()).toEqual(["out_of_credit", "unmatched_payment"]);
  });
  it("keeps links on this site", () => {
    expect(safeHref("/agents/triage/customers")).toBe("/agents/triage/customers");
    expect(safeHref("https://evil.example")).toBeNull();
    expect(safeHref("//evil.example")).toBeNull();
  });
});
