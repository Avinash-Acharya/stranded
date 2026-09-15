import { validateSchedule } from "./schedule-validation";

/**
 * What a CUSTOMER is allowed to schedule on their own instance of an agent.
 *
 * THE ASYMMETRY THIS ENCODES is the same one `end-user-connections.ts`
 * already encodes one floor down, and it is the shape of the product: the
 * BUILDER decides whether this agent's customers may schedule anything at all
 * (`end_user_schedules`, a capability grant written only by a human on the
 * builder's own Schedule tab); the CUSTOMER then decides what and when,
 * within bounds the builder does not have to think about.
 *
 * WHY THE BOUNDS ARE NOT COSMETIC. A customer's schedule is the only thing in
 * this product where somebody who is not the account holder can commit the
 * account holder to recurring spend: every fire is a turn on the builder's
 * model key, unattended, forever, and the builder never sees the prompt. The
 * per-team hourly trigger budget (`recordTriggerFire`) and the per-instance
 * run ceiling are the real ceilings, as always - these are the bounds that
 * stop one customer walking up to those ceilings on their own and shutting
 * every other customer out.
 *
 * Pure and DI-free for the usual reason in this repo (no
 * @cloudflare/vitest-pool-workers), and because "may this person schedule
 * this" is precisely the decision worth being able to test directly.
 */

/**
 * How many schedules one customer may have on one agent.
 *
 * Five, matching the shape of the per-agent plan limit rather than any
 * measured number: enough for "morning digest, Friday roundup, month end"
 * plus room to experiment, few enough that a hundred customers of one agent
 * cannot arm five hundred recurring turns against a builder who granted the
 * capability once and forgot.
 */
export const MAX_END_USER_TASKS = 5;

/** Bounds on the one free-text field. Long enough for a real standing
 *  instruction, short enough that it cannot be used as storage. */
export const MAX_END_USER_TASK_PROMPT = 2000;
export const MAX_END_USER_TASK_NAME = 80;

export type EndUserTaskInput = {
  id?: string;
  name: string;
  schedule: string;
  timezone: string;
  prompt: string;
  enabled: boolean;
};

export type EndUserScheduleCheck = { ok: true } | { ok: false; status: number; error: string };

/**
 * Whether this customer may write schedules on this agent at all.
 *
 * Separate from `validateEndUserTask` because the two failures are different
 * things to a caller: this one is 403 and means "the person who built this
 * agent has not switched this on", which is not something the customer can
 * fix by editing their input.
 */
export function endUserMayScheduleCheck(granted: boolean): EndUserScheduleCheck {
  if (granted) return { ok: true };
  return {
    ok: false,
    status: 403,
    // Says whose decision it is, and does not imply asking will change it -
    // the same honesty the connections page uses for a builder-owned vendor.
    error: "This agent's operator hasn't enabled customer schedules.",
  };
}

/**
 * Validate one customer-authored schedule.
 *
 * `validateSchedule` is the SAME grammar check the builder's own config write
 * runs, deliberately reused rather than reimplemented: a schedule string that
 * two validators disagree about is one that can be written and then never
 * fire, which is the single worst outcome for a scheduling feature because
 * nothing reports it.
 */
export function validateEndUserTask(input: EndUserTaskInput): EndUserScheduleCheck {
  const name = input.name?.trim() ?? "";
  if (!name) return { ok: false, status: 400, error: "Give this schedule a name." };
  if (name.length > MAX_END_USER_TASK_NAME) {
    return {
      ok: false,
      status: 400,
      error: `Name is too long (max ${MAX_END_USER_TASK_NAME} characters).`,
    };
  }
  const prompt = input.prompt?.trim() ?? "";
  if (!prompt) {
    return { ok: false, status: 400, error: "Say what this schedule should ask the agent to do." };
  }
  if (prompt.length > MAX_END_USER_TASK_PROMPT) {
    return {
      ok: false,
      status: 400,
      error: `That's too long (max ${MAX_END_USER_TASK_PROMPT} characters).`,
    };
  }
  if (typeof input.timezone !== "string" || !input.timezone.trim()) {
    return { ok: false, status: 400, error: "Pick a timezone." };
  }
  const schedule = validateSchedule(input.schedule);
  if (!schedule.ok) return { ok: false, status: 400, error: schedule.error };
  return { ok: true };
}

/**
 * Whether writing this set of rows would put the customer over their cap.
 *
 * Takes the REPLACEMENT SET, not a delta, because the write path replaces a
 * customer's tasks wholesale (the same shape the builder's config PATCH
 * uses). Counting the incoming rows is therefore the whole check - there is
 * no "existing plus new" to get wrong.
 */
export function endUserTaskCountCheck(rows: readonly unknown[]): EndUserScheduleCheck {
  if (rows.length <= MAX_END_USER_TASKS) return { ok: true };
  return {
    ok: false,
    status: 409,
    error: `You can have up to ${MAX_END_USER_TASKS} schedules on this agent.`,
  };
}

/**
 * The whole decision, in the order a caller wants it: permission first
 * (nothing else matters if it is refused), then the cap (cheap, and a reason
 * the customer can act on), then each row.
 *
 * Returns the FIRST failure rather than collecting them, matching
 * `validateConfigPatch`'s existing behaviour and for the same reason: the
 * form is small enough that naming one problem at a time is clearer than a
 * list.
 */
export function checkEndUserSchedules(
  granted: boolean,
  rows: readonly EndUserTaskInput[],
): EndUserScheduleCheck {
  const permitted = endUserMayScheduleCheck(granted);
  if (!permitted.ok) return permitted;
  const counted = endUserTaskCountCheck(rows);
  if (!counted.ok) return counted;
  for (const row of rows) {
    const valid = validateEndUserTask(row);
    if (!valid.ok) return valid;
  }
  return { ok: true };
}
