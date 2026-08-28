import { tool, type ToolSet } from "ai";
import { z } from "zod";
import {
  createFollowupTask,
  pauseTaskById,
  resumeTaskById,
  rescheduleTaskById,
  type ConfigWriteDeps,
} from "../agent-config";

// "A schedule should be able to do whatever a normal thinking agent can do"
// (closed Aug 2026, loosened from the original pause-only cut) - see
// agent-config.ts's own header comment on this section for the full
// reasoning and the one boundary that stays closed (instructions/tools/
// vendor connections, propose_config's territory, never this one's).
//
// Mirrors propose-config.ts's tool/gate split, but the opposite gate:
// propose_config is excluded on an unattended run (withProposeConfigIfLive),
// these are excluded everywhere *except* one - see
// withTaskManagementIfRunningATask below.

const targetSchema = z
  .string()
  .optional()
  .describe(
    "Which of this agent's OWN tasks to target, by id - omit to target the task currently " +
      "running. Only ever affects this same agent's own tasks; there is nothing else it could " +
      "reach even if given a bogus id.",
  );

export const pauseTaskInputSchema = z.object({
  taskId: targetSchema,
  reason: z.string().optional().describe("Why this task is pausing - shown on the activity log"),
});
export type PauseTaskInput = z.infer<typeof pauseTaskInputSchema>;

export const resumeTaskInputSchema = z.object({
  taskId: targetSchema,
  reason: z.string().optional().describe("Why this task is resuming - shown on the activity log"),
});
export type ResumeTaskInput = z.infer<typeof resumeTaskInputSchema>;

export const rescheduleTaskInputSchema = z.object({
  taskId: targetSchema,
  schedule: z
    .string()
    .describe(
      "Think's scheduling DSL - one of: 'every N minutes', 'every N hours', " +
        "'every day at HH:mm', 'every weekday at HH:mm', or " +
        "'every week on <day[,day...]> at HH:mm'",
    ),
  timezone: z.string().optional().describe("IANA timezone - omit to keep the task's current one"),
});
export type RescheduleTaskInput = z.infer<typeof rescheduleTaskInputSchema>;

export const createFollowupTaskInputSchema = z.object({
  name: z.string().describe("Short label for the new task"),
  schedule: z
    .string()
    .describe(
      "Think's scheduling DSL - one of: 'every N minutes', 'every N hours', " +
        "'every day at HH:mm', 'every weekday at HH:mm', or " +
        "'every week on <day[,day...]> at HH:mm'",
    ),
  timezone: z.string().optional().describe("IANA timezone, defaults to UTC"),
  prompt: z.string().describe("The exact instruction the new task runs on its own, unattended"),
  enabled: z.boolean().optional().describe("Defaults to true"),
});
export type CreateFollowupTaskInput = z.infer<typeof createFollowupTaskInputSchema>;

type TaskDeps = ConfigWriteDeps;

// `currentTaskId` is bound at construction time (server.ts's getTools()) -
// every tool below defaults its own `taskId` input to it, so the common
// case ("manage myself") never requires the model to know or guess its own
// row id.
export function buildTaskManagementTools(deps: TaskDeps, currentTaskId: string): ToolSet {
  return {
    pause_task: tool({
      description:
        "Turn OFF a task's own schedule so it stops firing, effective immediately. Use this " +
        "when your instructions say to stop after some condition is met (e.g. \"alert once, " +
        "then stop until asked again\") - once you've done whatever that condition triggers, " +
        "call this instead of just remembering not to act next time. Targets the task " +
        "currently running unless you pass a different taskId (e.g. one this agent's own " +
        "create_followup_task returned earlier).",
      inputSchema: pauseTaskInputSchema,
      execute: async ({ taskId, reason }: PauseTaskInput) => {
        const result = await pauseTaskById(deps, taskId ?? currentTaskId);
        return { ...result, reason: reason ?? null };
      },
    }),
    resume_task: tool({
      description:
        "Turn a task's schedule back ON. Typically used by a follow-up task (see " +
        "create_followup_task) to re-enable a task it, or something else, previously paused - " +
        "pass that task's id. Targets the task currently running if taskId is omitted, which " +
        "is rarely useful on its own since a running task is already enabled by definition.",
      inputSchema: resumeTaskInputSchema,
      execute: async ({ taskId, reason }: ResumeTaskInput) => {
        const result = await resumeTaskById(deps, taskId ?? currentTaskId);
        return { ...result, reason: reason ?? null };
      },
    }),
    reschedule_task: tool({
      description:
        "Change a task's own schedule/timezone - e.g. check more often after something " +
        "interesting happens, or back off after a quiet period. Targets the task currently " +
        "running unless you pass a different taskId. Does not touch this agent's " +
        "instructions or tools - only when and how often this one task runs.",
      inputSchema: rescheduleTaskInputSchema,
      execute: async ({ taskId, schedule, timezone }: RescheduleTaskInput) =>
        rescheduleTaskById(deps, taskId ?? currentTaskId, schedule, timezone),
    }),
    create_followup_task: tool({
      description:
        "Create a brand-new scheduled task for THIS agent - e.g. a one-off \"check back in an " +
        "hour\" or a new recurring watch this run decided is needed. The new task always " +
        "inherits this agent's existing tools/connections unchanged (it cannot be given a " +
        "different tool set) - only what it does and when it runs is yours to set. Returns " +
        "the new task's id, which you can reference from its own prompt text (e.g. tell it to " +
        "call resume_task on the task that created it).",
      inputSchema: createFollowupTaskInputSchema,
      execute: async (input: CreateFollowupTaskInput) => createFollowupTask(deps, input),
    }),
  };
}

// `currentTaskId` is `this.currentTaskId` - set only while a scheduled or
// manually-triggered ("Run now") task run is in progress (server.ts's
// getScheduledTasks()'s `submit` and runTaskNow()), `undefined` for plain
// chat. There is no "this task" to manage outside a task run, so these
// tools simply aren't offered there rather than existing but always
// erroring.
export function withTaskManagementIfRunningATask(
  baseTools: ToolSet,
  deps: TaskDeps,
  currentTaskId: string | undefined,
): ToolSet {
  if (!currentTaskId) return baseTools;
  return { ...baseTools, ...buildTaskManagementTools(deps, currentTaskId) };
}
