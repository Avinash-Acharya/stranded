import { describe, expect, it } from "vitest";
import {
  MIN_SCHEDULE_INTERVAL_MINUTES,
  scheduleAcceptsTimezone,
  validateSchedule,
} from "./schedule-validation";

describe("validateSchedule (Global Constraint 5: Think's five-form DSL grammar)", () => {
  it.each([
    "every 10 minutes",
    "every 15 minutes",
    "every 30 minutes",
    "every 2 hours",
    "every 1 hour",
    "every day at 09:00",
    "every day at 00:00",
    "every day at 23:59",
    "every weekday at 17:30",
    "every week on monday at 08:00",
    "every week on mon,wed,fri at 08:00",
    "every week on sunday,saturday at 23:00",
  ])("accepts the valid form %s", (schedule) => {
    expect(validateSchedule(schedule)).toEqual({ ok: true });
  });

  it("is tolerant of surrounding whitespace and case", () => {
    expect(validateSchedule("  Every Day At 09:00  ")).toEqual({ ok: true });
  });

  it.each([
    ["", ""],
    ["tomorrow-ish", "unsupported"],
    ["every day at 9:00", "unsupported"], // missing leading zero
    ["every day at 24:00", "unsupported"], // out of range
    ["every day at 09:60", "unsupported"], // out of range minute
    ["every week on foo at 08:00", "invalid schedule day"],
    ["every week on monday,monday at 08:00", "duplicate schedule day"],
    ["every week on monday,mon at 08:00", "duplicate schedule day"], // same day, two spellings
    ["every 0 minutes", "unsupported"], // \d* with [1-9] leading excludes 0
  ])("rejects the malformed form %s", (schedule, expectedSubstring) => {
    const result = validateSchedule(schedule);
    expect(result.ok).toBe(false);
    if (!result.ok && expectedSubstring) {
      expect(result.error).toContain(expectedSubstring);
    }
  });

  it("rejects plural unit used with a count of 1", () => {
    const result = validateSchedule("every 1 minutes");
    expect(result).toEqual({ ok: false, error: expect.stringContaining("singular") });
  });

  it("rejects singular unit used with a count other than 1", () => {
    const result = validateSchedule("every 2 minute");
    expect(result).toEqual({ ok: false, error: expect.stringContaining("plural") });
  });

  it("rejects the inline ' in <timezone>' suffix form - agent_tasks carries timezone as its own column", () => {
    const result = validateSchedule("every day at 09:00 in America/New_York");
    expect(result.ok).toBe(false);
  });

  // The floor is ours, not Think's - Think's own grammar accepts
  // "every 1 minute" quite happily. See MIN_SCHEDULE_INTERVAL_MINUTES for the
  // cost arithmetic that set it (15 until 9 Sep 2026, 10 since).
  //
  // Written against the constant rather than a literal 10: the whole point of
  // this test is that the floor and the message a customer reads can never
  // disagree, and hardcoding the number here is how they start to.
  it.each(["every 1 minute", "every 5 minutes", "every 9 minutes"])(
    "rejects %j as below the floor",
    (schedule) => {
      const result = validateSchedule(schedule);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("too frequent");
        expect(result.error).toContain(`every ${MIN_SCHEDULE_INTERVAL_MINUTES} minutes`);
      }
    },
  );

  // 14 minutes was a rejection fixture until the floor moved. Kept as an
  // acceptance one so the change is visible in the tests rather than only in
  // a constant - this is the case that behaves differently now.
  it("accepts 14 minutes, which the 15-minute floor used to reject", () => {
    expect(validateSchedule("every 14 minutes")).toEqual({ ok: true });
  });

  it("accepts exactly the floor, and every hour form above it", () => {
    expect(validateSchedule(`every ${MIN_SCHEDULE_INTERVAL_MINUTES} minutes`)).toEqual({ ok: true });
    expect(validateSchedule("every 15 minutes")).toEqual({ ok: true });
    expect(validateSchedule("every 1 hour")).toEqual({ ok: true });
    expect(validateSchedule("every 3 hours")).toEqual({ ok: true });
  });

  it("names the exact malformed string back in the error", () => {
    const result = validateSchedule("every blue moon");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("every blue moon");
  });
});

// Found via live verification against a real wrangler-dev Durable Object:
// Think's actual parser throws "Interval schedules cannot specify a
// timezone" if an interval schedule ("every N minute(s)/hour(s)") is
// declared with a timezone at all - the wall-clock forms are the only ones
// that accept/require one. buildScheduledTasks (agent-profile.ts) uses this
// function as the single source of truth for which schedules that applies
// to, since agent_tasks.timezone is a NOT NULL column always present in
// storage regardless of schedule kind.
describe("scheduleAcceptsTimezone (Think rejects a timezone on interval schedules)", () => {
  // Sub-floor fixtures on purpose: this function runs against *stored* rows,
  // including ones written before the floor existed, and those must
  // still reconcile with the right timezone handling rather than crash.
  it.each(["every 1 minute", "every 5 minutes", "every 1 hour", "every 3 hours"])(
    "is false for interval schedule %j",
    (schedule) => {
      expect(scheduleAcceptsTimezone(schedule)).toBe(false);
    },
  );

  it.each([
    "every day at 09:00",
    "every weekday at 09:00",
    "every week on monday at 08:00",
  ])("is true for wall-clock schedule %j", (schedule) => {
    expect(scheduleAcceptsTimezone(schedule)).toBe(true);
  });

  it("is case/whitespace tolerant, matching validateSchedule's own normalization", () => {
    expect(scheduleAcceptsTimezone("  Every   5   Minutes  ")).toBe(false);
  });
});
