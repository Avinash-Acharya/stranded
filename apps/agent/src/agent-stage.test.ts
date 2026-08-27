import { describe, expect, it } from "vitest";
import { stageLabelForTool } from "./agent-stage";

describe("stageLabelForTool", () => {
  it("gives the framework's own writable-memory-block tool a memory-specific label", () => {
    expect(stageLabelForTool("set_context")).toBe("Updating memory…");
  });

  it("labels the other framework-provided context tools", () => {
    expect(stageLabelForTool("load_context")).toBe("Loading a skill…");
    expect(stageLabelForTool("search_context")).toBe("Searching team knowledge…");
  });

  it("labels the app's own propose_config tool", () => {
    expect(stageLabelForTool("propose_config")).toBe("Proposing a configuration change…");
  });

  it("falls back to a generic label for any other tool name", () => {
    expect(stageLabelForTool("sentry_list_issues")).toBe("Calling sentry_list_issues…");
  });
});
