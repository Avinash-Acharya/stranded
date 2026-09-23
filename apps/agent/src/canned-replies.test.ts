import { describe, expect, it } from "vitest";
import { dropCannedReplies } from "./canned-replies";

const PAUSED = "This agent is paused.";
const canned = new Set([PAUSED]);

describe("dropCannedReplies", () => {
  it("drops a refusal in either content shape and keeps everything else", () => {
    const messages = [
      { role: "user", content: "hi" },
      { role: "assistant", content: PAUSED },
      { role: "user", content: "heyy" },
      { role: "assistant", content: [{ type: "text", text: PAUSED }] },
      { role: "assistant", content: "Hello!" },
      { role: "user", content: PAUSED },
    ];
    expect(dropCannedReplies(messages, canned).map((m) => m.content)).toEqual([
      "hi",
      "heyy",
      "Hello!",
      PAUSED,
    ]);
  });

  it("returns the same array when there is nothing to drop", () => {
    const messages = [{ role: "assistant", content: "Hello!" }];
    expect(dropCannedReplies(messages, canned)).toBe(messages);
  });
});
