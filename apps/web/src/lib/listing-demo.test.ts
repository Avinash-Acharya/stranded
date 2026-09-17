import { describe, expect, it } from "vitest";
import { MAX_DEMO_TURNS, parseDemo, selectDemoTurns, type TranscriptTurn } from "./listing-demo";

function turn(id: string, role: "user" | "assistant", text = `text ${id}`): TranscriptTurn {
  return { id, role, text, createdAt: null };
}

const TRANSCRIPT: TranscriptTurn[] = [
  turn("1", "user"),
  turn("2", "assistant"),
  turn("3", "user"),
  turn("4", "assistant"),
];

describe("selectDemoTurns", () => {
  it("returns the picked turns in TRANSCRIPT order, not the order they arrived in", () => {
    // THE WHOLE POINT. A conversation reordered by whoever built the request
    // body would be a fabricated one assembled entirely out of real sentences,
    // which is exactly the hole the ids-not-text rule exists to close.
    const result = selectDemoTurns(TRANSCRIPT, ["4", "1", "3", "2"]);
    expect(result.ok && result.turns.map((t) => t.id)).toEqual(["1", "2", "3", "4"]);
  });

  it("refuses ids that are not in the transcript", () => {
    const result = selectDemoTurns(TRANSCRIPT, ["nope", "also-nope"]);
    expect(result.ok).toBe(false);
  });

  it("ignores unknown ids mixed in with real ones rather than inventing turns", () => {
    const result = selectDemoTurns(TRANSCRIPT, ["1", "2", "made-up"]);
    expect(result.ok && result.turns.map((t) => t.id)).toEqual(["1", "2"]);
  });

  it("needs at least a question and an answer", () => {
    expect(selectDemoTurns(TRANSCRIPT, ["1"]).ok).toBe(false);
  });

  it("refuses a demo that opens on an answer", () => {
    // Opening on an answer reads as a fragment somebody cropped, which is the
    // impression a demo can least afford to give.
    const result = selectDemoTurns(TRANSCRIPT, ["2", "3"]);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/asked/);
  });

  it("refuses a demo with no answer in it", () => {
    const allUser = [turn("1", "user"), turn("2", "user")];
    const result = selectDemoTurns(allUser, ["1", "2"]);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/answers/);
  });

  it("caps the length", () => {
    const long: TranscriptTurn[] = Array.from({ length: MAX_DEMO_TURNS + 2 }, (_, i) =>
      turn(String(i), i % 2 === 0 ? "user" : "assistant"),
    );
    const result = selectDemoTurns(long, long.map((t) => t.id));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(String(MAX_DEMO_TURNS));
  });

  it("accepts exactly the cap", () => {
    const long: TranscriptTurn[] = Array.from({ length: MAX_DEMO_TURNS }, (_, i) =>
      turn(String(i), i % 2 === 0 ? "user" : "assistant"),
    );
    expect(selectDemoTurns(long, long.map((t) => t.id)).ok).toBe(true);
  });
});

describe("parseDemo", () => {
  it("round-trips what selectDemoTurns produced", () => {
    const picked = selectDemoTurns(TRANSCRIPT, ["1", "2"]);
    const json = JSON.stringify(picked.ok ? picked.turns : []);
    expect(parseDemo(json).map((t) => t.id)).toEqual(["1", "2"]);
  });

  it("is empty rather than throwing on anything it cannot read", () => {
    // The column outlives any one shape of this type, and a listing page must
    // never be the thing that 500s over a demo it cannot parse.
    expect(parseDemo(null)).toEqual([]);
    expect(parseDemo("not json")).toEqual([]);
    expect(parseDemo('{"not":"an array"}')).toEqual([]);
  });

  it("drops rows that are not turns, keeping the ones that are", () => {
    const json = JSON.stringify([
      { id: "1", role: "user", text: "hi", createdAt: null },
      { id: "2", role: "narrator", text: "hi" },
      { id: 3, role: "user", text: "hi" },
      null,
    ]);
    expect(parseDemo(json).map((t) => t.id)).toEqual(["1"]);
  });
});
