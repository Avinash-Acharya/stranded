import { describe, expect, it } from "vitest";
import { MAX_TURN_CHARS, transcriptTurns } from "./listing-demo";

describe("transcriptTurns", () => {
  it("flattens text parts and keeps the order they were said in", () => {
    expect(
      transcriptTurns([
        { id: "a", role: "user", parts: [{ type: "text", text: "what is overdue?" }] },
        { id: "b", role: "assistant", parts: [{ type: "text", text: "Three invoices." }] },
      ]),
    ).toEqual([
      { id: "a", role: "user", text: "what is overdue?", createdAt: null },
      { id: "b", role: "assistant", text: "Three invoices.", createdAt: null },
    ]);
  });

  it("joins several text parts of one message into one turn", () => {
    const [turn] = transcriptTurns([
      {
        id: "a",
        role: "assistant",
        parts: [
          { type: "text", text: "First." },
          { type: "text", text: "Second." },
        ],
      },
    ]);
    expect(turn?.text).toBe("First.\n\nSecond.");
  });

  it("drops everything that is not a text part", () => {
    // A tool call is not a sentence. Rendering "called search_knowledge" in a
    // listing tells a stranger nothing and tells a competitor how the agent is
    // wired - so a message with nothing but tool parts is not a turn at all.
    expect(
      transcriptTurns([
        {
          id: "a",
          role: "assistant",
          parts: [
            { type: "tool-search_knowledge", text: undefined },
            { type: "reasoning", text: "thinking out loud" },
          ],
        },
      ]),
    ).toEqual([]);
  });

  it("ignores system and tool roles, which have no place in a demo", () => {
    expect(
      transcriptTurns([
        { id: "s", role: "system", parts: [{ type: "text", text: "You are..." }] },
        { id: "t", role: "tool", parts: [{ type: "text", text: "{}" }] },
        { id: "u", role: "user", parts: [{ type: "text", text: "hi" }] },
      ]).map((t) => t.id),
    ).toEqual(["u"]);
  });

  it("truncates visibly rather than silently", () => {
    const [turn] = transcriptTurns([
      { id: "a", role: "assistant", parts: [{ type: "text", text: "x".repeat(MAX_TURN_CHARS + 500) }] },
    ]);
    expect(turn!.text.length).toBe(MAX_TURN_CHARS + 1);
    expect(turn!.text.endsWith("…")).toBe(true);
  });

  it("returns the TAIL, because a demo is recorded on purpose just now", () => {
    const messages = Array.from({ length: 10 }, (_, i) => ({
      id: `m${i}`,
      role: "user",
      parts: [{ type: "text", text: `msg ${i}` }],
    }));
    expect(transcriptTurns(messages, 3).map((t) => t.id)).toEqual(["m7", "m8", "m9"]);
  });

  it("carries a timestamp when the session stored one, and null when it did not", () => {
    const when = new Date("2026-09-17T10:00:00.000Z");
    const turns = transcriptTurns([
      { id: "a", role: "user", parts: [{ type: "text", text: "hi" }], createdAt: when },
      { id: "b", role: "user", parts: [{ type: "text", text: "hi" }], createdAt: "not a date" },
    ]);
    expect(turns[0]?.createdAt).toBe("2026-09-17T10:00:00.000Z");
    expect(turns[1]?.createdAt).toBeNull();
  });

  it("survives a message with no parts at all", () => {
    expect(transcriptTurns([{ id: "a", role: "user" }])).toEqual([]);
  });
});
