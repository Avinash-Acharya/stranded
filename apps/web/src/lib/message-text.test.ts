import { describe, expect, it } from "vitest";
import { joinTextParts } from "./message-text";

describe("joinTextParts", () => {
  it("puts a paragraph break between steps and skips empty ones", () => {
    expect(joinTextParts(["Let me check that.", "", undefined, "Here is what I found."])).toBe(
      "Let me check that.\n\nHere is what I found.",
    );
  });

  it("leaves a single part exactly as it was", () => {
    expect(joinTextParts(["  indented\ncode"])).toBe("  indented\ncode");
  });
});
