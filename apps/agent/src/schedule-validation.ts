// Task 6 of the onboarding redesign (see .superpowers/sdd/onboarding-redesign-tasks):
// validates a stored `agent_tasks.schedule` string against Think's own
// scheduling DSL grammar (Global Constraint 5) *before* it is ever written -
// the PATCH route in server.ts must reject the whole request rather than
// write a row Think itself would fail to reconcile later.
//
// This is not a guess at the grammar: the five regexes and the
// singular/plural + day-name rules below are copied from (and verified
// against) the real parser Think ships -
// `node_modules/@cloudflare/think/dist/think.js`'s
// `parseDeclaredTaskScheduleUnchecked` (search that file for
// "declaredScheduleDayNumbers" / "Unsupported schedule DSL") - so a string
// this validator accepts is guaranteed to be one Think's own reconciler also
// accepts, and vice versa. Deliberately reimplemented rather than imported:
// that function isn't part of the SDK's public exports (`internal_*` /
// private on the DO class), and this needs to run with no Durable Object /
// Workers runtime at all, in both this route and Task 7's tool.
//
// Only the bare schedule string is validated here - never the
// `${schedule} in ${timezone}` inline-timezone form Think also accepts,
// because `agent_tasks` already carries `timezone` as its own column
// (agent-profile.ts's AgentTaskRow) - see buildScheduledTasks, which always
// passes `schedule` and `timezone` as two separate ThinkScheduledTask
// fields, never concatenated. A schedule string with an inline " in tz"
// suffix would just be a second, redundant place to say the timezone (and a
// values-can-disagree bug waiting to happen) - rejected here as unsupported.

export type ScheduleValidationResult = { ok: true } | { ok: false; error: string };

/**
 * The floor on how often a schedule may fire. This one is *ours*, not
 * Think's — Think's grammar happily accepts "every 1 minute" — so it lives
 * apart from the copied-parser rules below and must not be folded into
 * INTERVAL_RE.
 *
 * Lowered from 15 to 10 minutes on 9 Sep 2026, at the owner's request, with
 * the arithmetic redone rather than waved through:
 *
 *   15 min -> 2,880 runs/month, ~$0.14 per schedule, ~$0.69 for the full five
 *   10 min -> 4,320 runs/month, ~$0.21 per schedule, ~$1.04 for the full five
 *
 * Both fit the $2.25/team budget, but the headroom left for webhooks and chat
 * on top drops from ~$1.56 to ~$1.21 - a fifth of the budget handed to
 * schedules. That is the real cost of this change and it is affordable, not
 * free.
 *
 * The assumption underneath both rows is unchanged and is the thing to check
 * before going lower: a ~30-second average turn. At a 60s average every
 * number here doubles, which puts the full five at ~$2.08 and leaves almost
 * nothing for anything else - so 10 minutes is only safe while turns stay
 * short. Verify against real production runs before anyone proposes 5.
 *
 * Enforced on the write path only (`validateSchedule`), never on read or
 * reconciliation: rows written before the floor existed keep running at
 * whatever they say, and only fail when someone next edits them. Raising a
 * floor is not a reason to silently stop a customer's job.
 */
export const MIN_SCHEDULE_INTERVAL_MINUTES = 10;

// Bug found via live verification against a real `wrangler dev` Durable
// Object (this repo has no @cloudflare/vitest-pool-workers, so no unit test
// could have caught this): Think's real parser
// (`parseDeclaredTaskScheduleUnchecked`, think.js:592-613) takes the
// declared `timezone` as a THIRD, separate argument from the schedule
// string, and for an interval schedule specifically — `every N
// minute(s)`/`hour(s)` — it throws "Interval schedules cannot specify a
// timezone" if that argument is truthy at all, even "UTC". Only the
// wall-clock forms (`every day at HH:mm`, `every weekday at HH:mm`, `every
// week on <days> at HH:mm`) accept/require one. `agent_tasks.timezone` is a
// NOT NULL column (defaults to 'UTC'), so `buildScheduledTasks`
// (agent-profile.ts) was unconditionally attaching it to every
// `ThinkScheduledTask` regardless of schedule kind — meaning any interval
// schedule, the moment it reached real reconciliation, crashed the request
// that triggered it (a 500 on the PATCH route, or a failed alarm
// reconciliation on DO startup) even though `validateSchedule` above had
// already accepted the string as valid. This function is the single place
// that decides whether a schedule accepts a timezone at all, so
// `buildScheduledTasks` can omit it for interval schedules without
// duplicating `INTERVAL_RE`.
export function scheduleAcceptsTimezone(schedule: string): boolean {
  const normalized = schedule.trim().replace(/\s+/g, " ").toLowerCase();
  return !INTERVAL_RE.test(normalized);
}

// Digit-exact time: 00-23, then 00-59 - matches Think's own
// `/^([01]\d|2[0-3]):([0-5]\d)$/`. A single-digit hour ("9:00") is rejected,
// matching Think exactly - the row must store "09:00".
const TIME = "(?:[01]\\d|2[0-3]):[0-5]\\d";

const INTERVAL_RE = /^every ([1-9]\d*) (minute|minutes|hour|hours)$/;
const DAILY_RE = new RegExp(`^every day at (${TIME})$`);
const WEEKDAY_RE = new RegExp(`^every weekday at (${TIME})$`);
const WEEKLY_RE = new RegExp(`^every week on ([a-z,\\s]+) at (${TIME})$`);

// Copied verbatim from Think's `declaredScheduleDayNumbers` - short and long
// forms both accepted, and two names that resolve to the same number (e.g.
// "sun" and "sunday") count as a duplicate day, not two different ones.
const DAY_NUMBERS: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

/**
 * Validates one `agent_tasks.schedule` string against exactly the five forms
 * Think's DSL grammar supports:
 *
 *   1. `every N minute` / `every N minutes`
 *   2. `every N hour` / `every N hours`
 *   3. `every day at HH:mm`
 *   4. `every weekday at HH:mm`
 *   5. `every week on <day[,day...]> at HH:mm`
 *
 * Returns `{ ok: false, error }` with a plain, user-facing message rather
 * than throwing - the PATCH route's job is to name which task's schedule
 * was invalid, not to catch an exception.
 */
export function validateSchedule(raw: string): ScheduleValidationResult {
  if (typeof raw !== "string" || raw.trim() === "") {
    return { ok: false, error: `schedule is required` };
  }
  const schedule = raw.trim().replace(/\s+/g, " ").toLowerCase();

  const intervalMatch = INTERVAL_RE.exec(schedule);
  if (intervalMatch) {
    const count = Number(intervalMatch[1]);
    const unit = intervalMatch[2];
    if (count === 1 && unit.endsWith("s")) {
      return { ok: false, error: `use the singular unit for "${raw}" (e.g. "every 1 ${unit.slice(0, -1)}")` };
    }
    if (count !== 1 && !unit.endsWith("s")) {
      return { ok: false, error: `use the plural unit for "${raw}" (e.g. "every ${count} ${unit}s")` };
    }
    // Our floor, not Think's - see MIN_SCHEDULE_INTERVAL_MINUTES. Hours are
    // always above it, so only the minute forms are checked.
    if (unit.startsWith("minute") && count < MIN_SCHEDULE_INTERVAL_MINUTES) {
      return {
        ok: false,
        error:
          `"${raw}" is too frequent - schedules run at most every ` +
          `${MIN_SCHEDULE_INTERVAL_MINUTES} minutes (e.g. "every ${MIN_SCHEDULE_INTERVAL_MINUTES} minutes"). ` +
          `Use a webhook if you need the agent to react sooner than that.`,
      };
    }
    return { ok: true };
  }

  if (DAILY_RE.test(schedule) || WEEKDAY_RE.test(schedule)) {
    return { ok: true };
  }

  const weeklyMatch = WEEKLY_RE.exec(schedule);
  if (weeklyMatch) {
    const seen = new Set<number>();
    for (const rawDay of weeklyMatch[1].split(",")) {
      const day = rawDay.trim();
      const dayNumber = DAY_NUMBERS[day];
      if (dayNumber === undefined) {
        return { ok: false, error: `invalid schedule day "${day}" in "${raw}"` };
      }
      if (seen.has(dayNumber)) {
        return { ok: false, error: `duplicate schedule day "${day}" in "${raw}"` };
      }
      seen.add(dayNumber);
    }
    return { ok: true };
  }

  return {
    ok: false,
    error:
      `unsupported schedule "${raw}" - expected one of: "every N minutes", ` +
      `"every N hours", "every day at HH:mm", "every weekday at HH:mm", ` +
      `"every week on <day[,day...]> at HH:mm"`,
  };
}
