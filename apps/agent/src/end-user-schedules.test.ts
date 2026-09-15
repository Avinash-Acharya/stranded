import { describe, expect, it } from "vitest";
import {
  MAX_END_USER_TASKS,
  MAX_END_USER_TASK_PROMPT,
  checkEndUserSchedules,
  endUserMayScheduleCheck,
  endUserTaskCountCheck,
  validateEndUserTask,
  type EndUserTaskInput,
} from "./end-user-schedules";

function task(overrides: Partial<EndUserTaskInput> = {}): EndUserTaskInput {
  return {
    name: "Morning digest",
    schedule: "every day at 09:00",
    timezone: "UTC",
    prompt: "Summarise anything new in my inbox.",
    enabled: true,
    ...overrides,
  };
}

describe("endUserMayScheduleCheck", () => {
  it("refuses with 403 when the builder has not granted the capability", () => {
    const result = endUserMayScheduleCheck(false);
    expect(result).toEqual({
      ok: false,
      status: 403,
      error: "This agent's operator hasn't enabled customer schedules.",
    });
  });

  it("allows once the builder has granted it", () => {
    expect(endUserMayScheduleCheck(true)).toEqual({ ok: true });
  });
});

describe("endUserTaskCountCheck", () => {
  it("allows exactly the cap", () => {
    expect(endUserTaskCountCheck(new Array(MAX_END_USER_TASKS).fill(null))).toEqual({ ok: true });
  });

  it("refuses one over, with a reason the customer can act on", () => {
    const result = endUserTaskCountCheck(new Array(MAX_END_USER_TASKS + 1).fill(null));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(409);
      expect(result.error).toContain(String(MAX_END_USER_TASKS));
    }
  });

  it("allows an empty set - deleting every schedule is a valid write", () => {
    expect(endUserTaskCountCheck([])).toEqual({ ok: true });
  });
});

describe("validateEndUserTask", () => {
  it("accepts an ordinary daily schedule", () => {
    expect(validateEndUserTask(task())).toEqual({ ok: true });
  });

  it("rejects an empty name and an empty prompt separately", () => {
    expect(validateEndUserTask(task({ name: "   " }))).toMatchObject({ ok: false, status: 400 });
    expect(validateEndUserTask(task({ prompt: "  " }))).toMatchObject({ ok: false, status: 400 });
  });

  it("bounds the prompt, because it is the one free-text field that recurs forever", () => {
    const result = validateEndUserTask(task({ prompt: "x".repeat(MAX_END_USER_TASK_PROMPT + 1) }));
    expect(result.ok).toBe(false);
  });

  it("accepts a prompt exactly at the bound", () => {
    expect(validateEndUserTask(task({ prompt: "x".repeat(MAX_END_USER_TASK_PROMPT) }))).toEqual({
      ok: true,
    });
  });

  it("rejects a schedule the Think DSL cannot parse", () => {
    // Delegated to the SAME validator the builder's own config write uses - a
    // schedule the two disagreed about would be written and then never fire,
    // with nothing to report it.
    const result = validateEndUserTask(task({ schedule: "whenever I feel like it" }));
    expect(result.ok).toBe(false);
  });

  it("rejects a schedule that fires more often than the platform minimum", () => {
    const result = validateEndUserTask(task({ schedule: "every 1 minutes" }));
    expect(result.ok).toBe(false);
  });

  it("requires a timezone", () => {
    expect(validateEndUserTask(task({ timezone: "" }))).toMatchObject({ ok: false, status: 400 });
  });
});

describe("checkEndUserSchedules", () => {
  it("refuses on permission before it ever looks at the rows", () => {
    // The order matters: a customer of an agent that has not granted this
    // should be told whose decision it is, not handed a validation error
    // about a schedule they were never allowed to write.
    const result = checkEndUserSchedules(false, [task({ name: "", schedule: "nonsense" })]);
    expect(result).toMatchObject({ status: 403 });
  });

  it("refuses on the cap before validating individual rows", () => {
    const rows = new Array(MAX_END_USER_TASKS + 1).fill(null).map(() => task());
    expect(checkEndUserSchedules(true, rows)).toMatchObject({ status: 409 });
  });

  it("names the first invalid row's problem", () => {
    const result = checkEndUserSchedules(true, [task(), task({ schedule: "sometimes" })]);
    expect(result.ok).toBe(false);
  });

  it("passes a whole valid set", () => {
    expect(checkEndUserSchedules(true, [task(), task({ name: "Friday roundup" })])).toEqual({
      ok: true,
    });
  });

  it("passes an empty set, so a customer can delete their last schedule", () => {
    expect(checkEndUserSchedules(true, [])).toEqual({ ok: true });
  });
});
