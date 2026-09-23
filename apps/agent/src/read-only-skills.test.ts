import { describe, expect, it } from "vitest";
import { readOnlySkills } from "./read-only-skills";

describe("readOnlySkills", () => {
  it("exposes no set(), so the SDK never offers set_context for skills", () => {
    const inner = { get: async () => "x", load: async () => "y", set: async () => {} };
    const wrapped = readOnlySkills(inner) as unknown as Record<string, unknown>;
    expect("set" in wrapped).toBe(false);
    expect(typeof wrapped.load).toBe("function");
  });
});
