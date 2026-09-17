// EVERY TIME THIS PRODUCT SHOWS IS THE VIEWER'S OWN (18 Sep 2026).
//
// Reported as "please show the time in the users local time zone, one place
// is in the activity page", and the activity page was the worst case rather
// than the only one: the builder's feed printed `created_at` STRAIGHT OUT OF
// THE DATABASE. `activity_log.created_at` is SQLite's `datetime('now')`, so
// what a builder in Bengaluru read as "16:30" actually happened at 22:00
// their time, with nothing on the row saying so. A timestamp that is wrong by
// five and a half hours and looks right is worse than no timestamp: it is
// what somebody reaches for when they are working out whether a run happened
// before or after something else.
//
// TWO STRING SHAPES REACH THIS APP and only one of them is safe to hand to
// `Date`:
//
//   "2026-09-17 08:23:11"        SQLite datetime('now'). UTC, but with NO
//                                marker saying so - and `new Date()` reads a
//                                space-separated string as LOCAL, which is
//                                wrong by the viewer's whole offset in the
//                                opposite direction.
//   "2026-09-17T08:23:11.000Z"   `toISOString()`, from the trigger tables,
//                                the D1 rows and the entitlement ledger. Safe.
//
// So parsing is centralised here rather than left to each caller to remember,
// because the failing case is silent: both shapes produce a valid Date and
// only one of them produces the right one. The rule is that a timestamp with
// no zone marker is UTC, which is true of every producer in this codebase
// (`datetime('now')`, `toISOString()`, `Date.now()`) and is the assumption
// `relativeTime` was already making by hand in one file.
//
// FORMATTING IS DELIBERATELY NOT DONE AT RENDER TIME BY CALLERS.
// `toLocaleString` reads the runtime's locale and zone, and a client
// component still renders once on the Worker - in UTC - before it hydrates in
// the browser. Producing a local string during that first render is a
// hydration mismatch that only shows up for people outside the server's zone,
// which is everybody. See `components/app/local-time.tsx`, which does the
// swap after mount; this file is the arithmetic it uses, kept pure so it can
// be tested without a DOM.

/** A timestamp with no zone marker at all - "2026-09-17 08:23:11" or
 *  "2026-09-17T08:23:11". Everything in this codebase that produces one
 *  produces UTC. */
const NAKED = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?(\.\d+)?$/;

/**
 * Milliseconds since the epoch, from anything this product stores.
 *
 * Null for null, and null rather than NaN for something unparseable - a
 * caller that forgets to check NaN renders "Invalid Date" into a table,
 * where a caller that forgets to check null renders nothing.
 */
export function parseTimestamp(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  // The one transformation that matters: a naked datetime is spelled out as
  // UTC before `Date` gets a chance to guess local.
  const normalised = NAKED.test(value) ? `${value.replace(" ", "T")}Z` : value;
  const ms = new Date(normalised).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/** The zone the person reading this is in, for saying so out loud. Falls back
 *  to "UTC" on a runtime with no Intl data rather than throwing inside a
 *  render. */
export function viewerTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export type TimeStyle =
  /** "17 Sep 2026, 13:53" - a row in a table. */
  | "datetime"
  /** "17 Sep 2026" - a date with no clock, where the clock says nothing. */
  | "date"
  /** "13:53:11" - where only the clock is in question. */
  | "time"
  /** "17 September 2026 at 13:53:11 GMT+5:30" - a tooltip, the one place
   *  there is room to name the zone. */
  | "full";

const STYLES: Record<TimeStyle, Intl.DateTimeFormatOptions> = {
  datetime: { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" },
  date: { day: "numeric", month: "short", year: "numeric" },
  time: { hour: "2-digit", minute: "2-digit", second: "2-digit" },
  full: { dateStyle: "long", timeStyle: "long" },
};

/**
 * A timestamp in the viewer's own zone and locale.
 *
 * BROWSER-SIDE IN PRACTICE - see the header. Calling it on the server is not
 * an error, it just formats in the Worker's zone, which is UTC.
 */
export function formatLocal(
  value: string | number | null | undefined,
  style: TimeStyle = "datetime",
): string | null {
  const ms = parseTimestamp(value);
  if (ms === null) return null;
  try {
    return new Intl.DateTimeFormat(undefined, STYLES[style]).format(new Date(ms));
  } catch {
    // A runtime with no Intl data for this locale. An ISO string is ugly and
    // correct, which beats throwing inside somebody's activity table.
    return new Date(ms).toISOString();
  }
}

/** The same instant written the way the database writes it, and LABELLED so.
 *  Used for the pre-hydration render, where a local string cannot honestly be
 *  produced - the point of the suffix is that the one frame before hydration
 *  never shows an unmarked time that is wrong for the reader. */
export function formatUtc(value: string | number | null | undefined): string | null {
  const ms = parseTimestamp(value);
  if (ms === null) return null;
  return `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

/**
 * "2 days ago", from any of the shapes above.
 *
 * Moved here from `my-agents-client.ts`, which kept the UTC-spelling fix in
 * its own head. Relative time needs no zone - the distance between two
 * instants is the same everywhere - but it needs the instant to be right,
 * which is the half that was only correct in one file.
 */
export function relativeTime(value: string | number | null | undefined): string {
  const at = parseTimestamp(value);
  if (at === null) return value === null || value === undefined || value === "" ? "never" : "unknown";
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatLocal(at, "date") ?? "unknown";
}

// ------------------------------------------------------------------
// A CALENDAR DAY IS A LOCAL THING, AND A FILTER HAS TO AGREE WITH IT
// ------------------------------------------------------------------
//
// `<input type="date">` hands back "2026-09-17" meaning the day the person is
// living in. `activity_log.created_at` is UTC. Passing the bare day straight
// to the query - which is what the builder's Activity page did - filters a
// UTC day, so in Bengaluru "today" silently begins at 05:30 and carries five
// and a half hours of yesterday evening with it. Nobody would read that as a
// bug; they would notice a run they remember making missing from "today" and
// conclude the log had dropped it.
//
// Worse once the rows themselves show local times: the table would be
// printing a timestamp inside the range the filter says it excluded.
//
// So the day is expanded against the VIEWER's midnight and converted back to
// the shape the query compares against. The agent Worker accepts either: a
// bare day, which it still expands itself for anything that sends one, or a
// full datetime, which it uses verbatim.

function toSqliteUtc(date: Date): string {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

/**
 * The UTC bounds of a local calendar day, in `activity_log.created_at`'s own
 * format.
 *
 * `new Date(y, m, d, ...)` is the local-time constructor, which is exactly
 * what is wanted here and the one place in this file allowed to care where
 * the runtime is. Month is zero-based.
 */
export function localDayBoundsUtc(day: string): { start: string; end: string } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const start = new Date(y, m - 1, d, 0, 0, 0, 0);
  const end = new Date(y, m - 1, d, 23, 59, 59, 999);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return { start: toSqliteUtc(start), end: toSqliteUtc(end) };
}

/** Today, as the viewer's calendar has it, for an `<input type="date">`.
 *  `toISOString().slice(0, 10)` - which is what this replaces - is the UTC
 *  day, so it is off by one for anybody east of Greenwich in the small hours
 *  and west of it late in the evening. */
export function localDayInputValue(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, "0");
  const d = `${date.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${d}`;
}
