import { describe, expect, it } from "vitest";
import { shouldRebuildPrompt } from "./session-instructions";

describe("shouldRebuildPrompt", () => {
  const resolved = { definitionResolved: true };

  it("does nothing when the cached prompt already says the current text", () => {
    // The steady-state turn. Must stay free: a rebuild here would invalidate
    // the customer's prompt-cache prefix on every single message.
    expect(shouldRebuildPrompt({ ...resolved, builtFrom: "be terse", current: "be terse" })).toBe(
      false,
    );
  });

  it("rebuilds when the instructions actually changed", () => {
    expect(shouldRebuildPrompt({ ...resolved, builtFrom: "be terse", current: "be warm" })).toBe(
      true,
    );
  });

  it("rebuilds when the cached prompt's provenance is unknown", () => {
    // THE REGRESSION TEST FOR THE ORIGINAL BUG. The old code treated "I don't
    // know what this prompt was built from" as "so it must be fine", which is
    // the state every Durable Object is in on every wake after its first -
    // because `withCachedPrompt()` persists the rendered prompt and
    // `freezeSystemPrompt()` then returns it without re-running the providers
    // that record the answer. Skipping here is what froze a builder's chat on
    // an edit two changes old, permanently.
    expect(shouldRebuildPrompt({ ...resolved, builtFrom: null, current: "be terse" })).toBe(true);
  });

  it("rebuilds from unknown provenance even when the current text is empty", () => {
    // A deliberately blank but configured agent still has to overwrite a
    // prompt nobody can vouch for.
    expect(shouldRebuildPrompt({ ...resolved, builtFrom: null, current: "" })).toBe(true);
  });

  it("never rebuilds when the definition could not be read", () => {
    // An end-user instance that could not reach the owner DO. Its `current`
    // is "" because the fetch failed, not because the builder cleared the
    // field - and the prompt cache is durable, so believing it would outlive
    // the failure that caused it.
    expect(
      shouldRebuildPrompt({ builtFrom: "be terse", current: "", definitionResolved: false }),
    ).toBe(false);
  });

  it("holds the previous prompt rather than rendering an empty one from unknown provenance", () => {
    // The two failure signals arriving together: rule 1 must win, or the
    // unknown-provenance rebuild would bake the empty text in.
    expect(shouldRebuildPrompt({ builtFrom: null, current: "", definitionResolved: false })).toBe(
      false,
    );
  });

  it("treats whitespace-only edits as real changes", () => {
    // The comparison is what the prompt was literally rendered from; there is
    // no normalisation anywhere else in this path, so there must be none here
    // or the two sides would disagree about what "unchanged" means.
    expect(shouldRebuildPrompt({ ...resolved, builtFrom: "hi", current: "hi " })).toBe(true);
  });
});
