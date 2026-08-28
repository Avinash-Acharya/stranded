import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { pauseTaskById, type ConfigWriteDeps } from "../agent-config";

// "Let it turn its own schedule off" (closed Aug 2026, per the user's own
// framing: "I want it to be a brain of itself and work like a harness" -
// checking a memory flag every single fire and no-op'ing was a workaround
// for the *absence* of this, not the actual thing being asked for). Mirrors
// propose-config.ts's tool/gate split, but the opposite gate: propose_config
// is excluded on an unattended run (withProposeConfigIfLive), this is
// excluded everywhere *except* one - see withPauseTaskIfRunningATask below.

export const pauseTaskInputSchema = z.object({
  reason: z
    .string()
    .optional()
    .describe("Why this task is pausing itself now - shown on the activity log"),
});
export type PauseTaskInput = z.infer<typeof pauseTaskInputSchema>;

// `taskId` is bound at construction time (server.ts's getTools(), from
// `this.currentTaskId`), never part of the tool's own input schema - see
// pauseTaskById's doc comment in agent-config.ts for why that matters.
export function buildPauseTaskTool(
  deps: Pick<ConfigWriteDeps, "sql" | "reconcile" | "now">,
  taskId: string,
) {
  return tool({
    description:
      "Turn OFF this task's own schedule so it stops firing, effective immediately. Use this " +
      "when your own instructions for this task say to stop after some condition is met (e.g. " +
      "\"alert once, then stop until asked again\") - once you've done whatever that condition " +
      "triggers, call this instead of just remembering not to act next time. A human has to " +
      "turn it back on later from this agent's settings; you cannot re-enable it yourself.",
    inputSchema: pauseTaskInputSchema,
    execute: async ({ reason }: PauseTaskInput) => {
      const result = await pauseTaskById(deps, taskId);
      return { ...result, reason: reason ?? null };
    },
  });
}

// `taskId` is `this.currentTaskId` - set only while a scheduled or manually-
// triggered ("Run now") task run is in progress (server.ts's
// getScheduledTasks()'s `submit` and runTaskNow(), same two sites that set
// `currentTaskName`), `undefined` for plain chat. There is no "this task" to
// pause outside a task run, so the tool simply isn't offered there rather
// than existing but always erroring.
export function withPauseTaskIfRunningATask(
  baseTools: ToolSet,
  deps: Pick<ConfigWriteDeps, "sql" | "reconcile" | "now">,
  taskId: string | undefined,
): ToolSet {
  if (!taskId) return baseTools;
  return { ...baseTools, pause_task: buildPauseTaskTool(deps, taskId) };
}
