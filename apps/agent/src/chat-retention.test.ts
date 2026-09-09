import { describe, expect, it } from "vitest";
import {
  CHAT_RETENTION_DAYS,
  parseSqliteTimestampMs,
  retentionCutoffMs,
  selectExpiredMessageIds,
  type RetentionMessageRow,
} from "./chat-retention";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-08-31T12:00:00Z");

function row(id: string, role: string, daysAgo: number): RetentionMessageRow {
  return { id, role, createdAtMs: NOW - daysAgo * DAY };
}

describe("selectExpiredMessageIds", () => {
  const cutoff = retentionCutoffMs(NOW, 7);

  it("returns nothing for an empty transcript", () => {
    expect(selectExpiredMessageIds([], cutoff)).toEqual([]);
  });

  it("returns nothing when every message is inside the window", () => {
    const rows = [row("a", "user", 3), row("b", "assistant", 3), row("c", "user", 1)];
    expect(selectExpiredMessageIds(rows, cutoff)).toEqual([]);
  });

  it("deletes the whole transcript when every message has aged out", () => {
    const rows = [row("a", "user", 30), row("b", "assistant", 30)];
    expect(selectExpiredMessageIds(rows, cutoff)).toEqual(["a", "b"]);
  });

  it("deletes only the oldest prefix, keeping messages inside the window", () => {
    const rows = [
      row("a", "user", 20),
      row("b", "assistant", 20),
      row("c", "user", 2),
      row("d", "assistant", 2),
    ];
    expect(selectExpiredMessageIds(rows, cutoff)).toEqual(["a", "b"]);
  });

  it("advances past an expired turn's reply so history never starts mid-turn", () => {
    // The assistant reply is inside the window only because it took a while
    // to generate; its prompt has expired, so it goes with it rather than
    // being left as an answer to a question nobody can see.
    const rows = [row("a", "user", 8), row("b", "assistant", 6), row("c", "user", 1)];
    expect(selectExpiredMessageIds(rows, cutoff)).toEqual(["a", "b"]);
  });

  it("stops at the first surviving message rather than filtering the whole list", () => {
    // "d" is older than the cutoff but sits *after* a surviving message.
    // Deleting it would sever the parent_id walk and silently take "c" and
    // "e" with it - see the module's own tree note.
    const rows = [
      row("a", "user", 20),
      row("b", "assistant", 20),
      row("c", "user", 1),
      row("d", "assistant", 30),
      row("e", "user", 1),
    ];
    expect(selectExpiredMessageIds(rows, cutoff)).toEqual(["a", "b"]);
  });

  it("keeps a message exactly on the cutoff", () => {
    const rows = [{ id: "a", role: "user", createdAtMs: cutoff }];
    expect(selectExpiredMessageIds(rows, cutoff)).toEqual([]);
  });
});

describe("CHAT_RETENTION_DAYS", () => {
  // The window stopped being configurable on 9 Sep 2026. This asserts the
  // number itself because three other things quote it - the agent page's
  // copy, the privacy policy, and the sweep's own activity row - and a
  // silent change here would leave all three lying.
  it("is a fixed week", () => {
    expect(CHAT_RETENTION_DAYS).toBe(7);
  });

  // Guards the direction of the change, not just the value: 0 used to mean
  // "keep forever" and was the default, so a regression to a falsy window
  // would restore the unbounded case rather than fail loudly.
  it("is never off", () => {
    expect(CHAT_RETENTION_DAYS).toBeGreaterThan(0);
    expect(retentionCutoffMs(NOW, CHAT_RETENTION_DAYS)).toBeLessThan(NOW);
  });
});

describe("parseSqliteTimestampMs", () => {
  it("reads SQLite's own CURRENT_TIMESTAMP format as UTC, not local time", () => {
    // The bug this exists to prevent: `new Date("2026-08-31 12:00:00")` is
    // parsed in the runtime's local zone, so on any non-UTC host the row
    // would be judged hours older or younger than it is.
    expect(parseSqliteTimestampMs("2026-08-31 12:00:00")).toBe(
      Date.parse("2026-08-31T12:00:00Z"),
    );
  });

  it("accepts an ISO-8601 string and an epoch number unchanged", () => {
    expect(parseSqliteTimestampMs("2026-08-31T12:00:00Z")).toBe(NOW);
    expect(parseSqliteTimestampMs(NOW)).toBe(NOW);
  });

  it("returns null for anything unparseable, so the row is treated as not expired", () => {
    expect(parseSqliteTimestampMs("")).toBeNull();
    expect(parseSqliteTimestampMs("not a date")).toBeNull();
    expect(parseSqliteTimestampMs(null)).toBeNull();
    expect(parseSqliteTimestampMs(undefined)).toBeNull();
  });
});
