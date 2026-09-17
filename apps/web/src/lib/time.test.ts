import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatUtc,
  localDayBoundsUtc,
  localDayInputValue,
  parseTimestamp,
  relativeTime,
} from "./time";

// The zone-dependent tests below are written against the RUNTIME's zone
// rather than a pinned one, because `new Date(y, m, d)` reads the process
// zone and vitest does not let a test swap it mid-run. What they assert is
// the INVARIANT - that a local midnight round-trips to the same instant -
// which holds in UTC (where CI runs and the assertions are degenerate) and in
// IST (where this was reported from) alike.

describe("parseTimestamp", () => {
  it("reads a SQLite datetime as UTC, not as local", () => {
    // THE BUG THIS FILE EXISTS FOR. `datetime('now')` has no zone marker, and
    // `new Date("2026-09-17 08:23:11")` reads a space-separated string as
    // LOCAL - so every activity row was out by the viewer's whole offset, in
    // the direction that makes an evening run look like a morning one.
    expect(parseTimestamp("2026-09-17 08:23:11")).toBe(Date.UTC(2026, 8, 17, 8, 23, 11));
  });

  it("reads the same instant written with a T and no zone", () => {
    expect(parseTimestamp("2026-09-17T08:23:11")).toBe(Date.UTC(2026, 8, 17, 8, 23, 11));
  });

  it("leaves an explicit Z alone", () => {
    expect(parseTimestamp("2026-09-17T08:23:11.000Z")).toBe(Date.UTC(2026, 8, 17, 8, 23, 11));
  });

  it("honours an explicit offset rather than overriding it", () => {
    // A naked string is assumed UTC; one that says otherwise is believed.
    expect(parseTimestamp("2026-09-17T13:53:11+05:30")).toBe(Date.UTC(2026, 8, 17, 8, 23, 11));
  });

  it("passes epoch milliseconds through", () => {
    expect(parseTimestamp(1_758_097_391_000)).toBe(1_758_097_391_000);
  });

  it("is null for nothing, and null rather than NaN for nonsense", () => {
    // A caller that forgets to check NaN renders "Invalid Date" into a table.
    expect(parseTimestamp(null)).toBeNull();
    expect(parseTimestamp(undefined)).toBeNull();
    expect(parseTimestamp("")).toBeNull();
    expect(parseTimestamp("whenever")).toBeNull();
    expect(parseTimestamp(Number.NaN)).toBeNull();
  });
});

describe("formatUtc", () => {
  it("labels the zone, because it is the one string shown before hydration", () => {
    // The pre-mount render cannot honestly be local. An unlabelled time that
    // is hours out is the exact failure `LocalTime` exists to stop, and it
    // would be no better for lasting one frame.
    expect(formatUtc("2026-09-17 08:23:11")).toBe("2026-09-17 08:23 UTC");
  });
});

describe("relativeTime", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-17T12:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("measures from the right instant for a SQLite string", () => {
    // The whole point of routing this through `parseTimestamp`: before the
    // move, only the customer dashboard's private copy knew this.
    expect(relativeTime("2026-09-17 10:00:00")).toBe("2h ago");
  });

  it("says never for nothing and unknown for nonsense", () => {
    expect(relativeTime(null)).toBe("never");
    expect(relativeTime("")).toBe("never");
    expect(relativeTime("whenever")).toBe("unknown");
  });

  it("never reads as being in the future for a clock a second ahead", () => {
    // Two machines' clocks disagree by a second constantly, and "in -1s" on
    // a run that just finished is the kind of detail that makes a log look
    // untrustworthy.
    expect(relativeTime("2026-09-17T12:00:05.000Z")).toBe("just now");
  });
});

describe("localDayBoundsUtc", () => {
  it("brackets the viewer's own midnight, not Greenwich's", () => {
    const bounds = localDayBoundsUtc("2026-09-17");
    expect(bounds).not.toBeNull();
    // Round-tripped through the parser: whatever the runtime's offset, the
    // start bound has to BE local midnight on that date.
    const start = new Date(parseTimestamp(bounds!.start)!);
    expect(start.getFullYear()).toBe(2026);
    expect(start.getMonth()).toBe(8);
    expect(start.getDate()).toBe(17);
    expect(start.getHours()).toBe(0);
    expect(start.getMinutes()).toBe(0);
  });

  it("ends the day at the last second the viewer still calls that day", () => {
    const end = new Date(parseTimestamp(localDayBoundsUtc("2026-09-17")!.end)!);
    expect(end.getDate()).toBe(17);
    expect(end.getHours()).toBe(23);
    expect(end.getMinutes()).toBe(59);
  });

  it("produces the shape the query compares against", () => {
    // `created_at >= ?` is a string comparison against
    // "YYYY-MM-DD HH:MM:SS". A "T" or a trailing "Z" would sort wrong.
    expect(localDayBoundsUtc("2026-09-17")!.start).toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/,
    );
  });

  it("covers a whole day and no more", () => {
    const { start, end } = localDayBoundsUtc("2026-09-17")!;
    const span = parseTimestamp(end)! - parseTimestamp(start)!;
    // 23:59:59 is one second short of the full day by construction - the
    // bound is inclusive, so the last second is included rather than the
    // first second of tomorrow.
    expect(span).toBe(24 * 60 * 60 * 1000 - 1000);
  });

  it("is null for anything that is not a bare day", () => {
    // A date input cannot produce these, but a hand-edited query string can,
    // and an unparseable bound must drop the filter rather than send junk.
    expect(localDayBoundsUtc("17/09/2026")).toBeNull();
    expect(localDayBoundsUtc("2026-09-17 08:00:00")).toBeNull();
    expect(localDayBoundsUtc("")).toBeNull();
  });
});

describe("localDayInputValue", () => {
  it("is the day the viewer is living in", () => {
    const d = new Date(2026, 8, 17, 23, 30, 0);
    expect(localDayInputValue(d)).toBe("2026-09-17");
  });

  it("pads a single-digit month and day", () => {
    expect(localDayInputValue(new Date(2026, 0, 5, 12, 0, 0))).toBe("2026-01-05");
  });

  it("does not drift to the UTC day late in the evening", () => {
    // `toISOString().slice(0, 10)` - what this replaces - returns the 18th
    // for 23:30 on the 17th anywhere east of Greenwich, so the date picker's
    // own maximum was a day somebody could not have run anything on yet.
    const lateLocal = new Date(2026, 8, 17, 23, 30, 0);
    expect(localDayInputValue(lateLocal)).toBe("2026-09-17");
  });
});
