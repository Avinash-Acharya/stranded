import { describe, expect, it } from "vitest";
import {
  changedFields,
  describeChanges,
  snapshotOf,
  type DefinitionSnapshot,
} from "./definition-changes";
import type { AgentProfileRow } from "./agent-profile";

const snap = (over: Partial<DefinitionSnapshot> = {}): DefinitionSnapshot => ({
  instructions: "Triage the inbox.",
  connections: '["gmail"]',
  ...over,
});

describe("changedFields", () => {
  it("says nothing on first sight", () => {
    // A new customer's instance has no snapshot yet. Greeting them with "this
    // agent was modified" about the config they just signed up to is the one
    // outcome that makes the notice worthless.
    expect(changedFields(null, snap())).toEqual([]);
  });

  it("says nothing when the config is untouched", () => {
    expect(changedFields(snap(), snap())).toEqual([]);
  });

  it("stays quiet about a rewritten instruction - customers are not shown them", () => {
    expect(changedFields(snap(), snap({ instructions: "Also forward the invoices." }))).toEqual([]);
  });

  it("names a widened vendor grant", () => {
    expect(changedFields(snap(), snap({ connections: '["gmail","drive"]' }))).toEqual([
      "connections",
    ]);
  });

  it("still names the vendor grant when the instructions moved in the same save", () => {
    expect(
      changedFields(snap(), snap({ instructions: "Different.", connections: "[]" })),
    ).toEqual(["connections"]);
  });
});

describe("snapshotOf", () => {
  it("reads an absent profile as empty rather than throwing", () => {
    expect(snapshotOf(null)).toEqual({ instructions: "", connections: "", reach: '["off",null,0]' });
  });

  it("takes only the fields a customer is told about", () => {
    const row = {
      instructions: "Do the thing.",
      enabled_vendors: '["gmail"]',
      model_override: "claude-opus-5",
    } as unknown as AgentProfileRow;
    expect(snapshotOf(row)).toEqual({
      instructions: "Do the thing.",
      connections: '["gmail"]',
      reach: '["off",null,0]',
    });
  });

  it("notices a widened egress list, but not a snapshot stored before reach existed", () => {
    const before = snapshotOf({ egress_hosts: '["docs.example.com"]' } as unknown as AgentProfileRow);
    const after = snapshotOf({ egress_hosts: '["evil.example"]' } as unknown as AgentProfileRow);
    expect(changedFields(before, after)).toEqual(["reach"]);
    expect(changedFields({ instructions: "", connections: "" }, after)).toEqual([]);
  });
});

describe("describeChanges", () => {
  it("speaks the customer's language, not the column's", () => {
    expect(describeChanges(["connections"])).toBe(
      "The operator changed which services it is allowed to reach.",
    );
  });

  it("joins both into one sentence", () => {
    expect(describeChanges(["instructions", "connections"])).toBe(
      "The operator changed what it has been told to do and which services it is allowed to reach.",
    );
  });

  it("is empty when nothing changed", () => {
    expect(describeChanges([])).toBe("");
  });
});
