import { tool, type ToolSet } from "ai";
import { z } from "zod";

// Task 7 of the onboarding redesign (see .superpowers/sdd/onboarding-redesign-tasks):
// a client-facing tool, not a bucket-A vendor tool (contrast with
// `BucketATool` in ./registry.ts, which fetches a team credential and calls
// a vendor's HTTP API). `propose_config` is shaped 1:1 with Task 6's
// `ConfigPatchBody`/`AgentTaskInput` (agent-config.ts) plus one addition -
// an optional `name`, used only when the model is proposing a brand-new,
// not-yet-created agent (no registry row/DO exists for it yet; see
// server.ts's `registerAndTouchAgent` and the web confirm-card's "create
// first, then PATCH" branch).
//
// `execute` never writes anything - KB §9a.6's "never let the model write
// freely" (there, about team memory) applies just as much here: the only
// write path is a human clicking Confirm on the UI's confirm-card, which
// PATCHes apps/agent's own /api/team/agent/:name/config route (Task 6),
// going through `validateConfigPatch` (schedule-validation.ts) exactly the
// same as a hand-edited form submission would - not a second model
// round-trip. This tool's `execute` is purely an echo of what was proposed
// back to the model (a normal tool result confirming what it just said) and
// to the client (apps/web renders the same payload as a confirm-card).
//
// Kept in its own module, importable without pulling in the Durable Object
// runtime, so `withProposeConfigIfLive` below - the actual
// currentRunKind-gating decision server.ts's getTools() defers to - is
// unit-testable on its own (this repo's vitest setup has no
// @cloudflare/vitest-pool-workers, so nothing that constructs a real
// StrandedAgent instance is reachable from a test).

export const proposeConfigTaskSchema = z.object({
  id: z
    .string()
    .optional()
    .describe("Existing task id to update in place; omit (or use a new value) for a new task"),
  name: z.string().describe("Short label for this task"),
  schedule: z
    .string()
    .describe(
      "Think's scheduling DSL - one of: 'every N minutes', 'every N hours', " +
        "'every day at HH:mm', 'every weekday at HH:mm', or " +
        "'every week on <day[,day...]> at HH:mm'",
    ),
  timezone: z.string().describe("IANA timezone, e.g. UTC"),
  prompt: z.string().describe("The exact instruction this task runs on its own, unattended"),
  tools: z
    .array(z.string())
    .nullable()
    .optional()
    .describe(
      "Tool ids this task uses; omit to inherit the agent's own tools, or set an explicit " +
        "array (possibly empty) to override them for this task only",
    ),
  enabled: z.boolean(),
});

export const proposeConfigInputSchema = z.object({
  name: z
    .string()
    .optional()
    .describe(
      "A display name for a brand-new, not-yet-created agent. Omit when proposing changes " +
        "to the agent already being talked to - it already has a name.",
    ),
  instructions: z.string().describe("This agent's own operating instructions"),
  tools: z.array(z.string()).describe("Tool catalog ids this agent can call, e.g. ['sentry']"),
  tasks: z.array(proposeConfigTaskSchema).describe("This agent's full scheduled task list"),
});

export type ProposeConfigInput = z.infer<typeof proposeConfigInputSchema>;

export const proposeConfigTool = tool({
  description:
    "Propose a new or changed configuration (instructions, tools, scheduled tasks) for this " +
    "agent. This does NOT save anything by itself - it only returns the proposal for the " +
    "user to review and confirm in the UI. Call it once you and the user have agreed on what " +
    "the agent should do; do not call it speculatively before discussing it with the user.",
  inputSchema: proposeConfigInputSchema,
  execute: async (input: ProposeConfigInput) => input,
});

// Task 7's security gate (KB §16, "Global Constraint" list intro - prompt
// injection via fetched content is a real, observed threat, not a
// nice-to-have): a scheduled run's own prompt is fixed/agent-authored, but
// any tool call it makes along the way (e.g. sentry_list_issues) pulls
// attacker-adjacent external text into context, and that text must never be
// able to talk the model into proposing - for a human to later rubber-stamp
// without reading closely - new instructions/tools/schedule for itself.
// Isolated as its own pure function (rather than inlined in server.ts's
// getTools()) specifically so the include/exclude decision is directly
// testable without a Durable Object runtime.
//
// Final whole-branch review finding 2: the same threat model applies to
// `runApprovedTurn` (server.ts) - an owner/admin's `run_agent` MCP call that
// runs immediately, or a member's request once it clears approval. Its
// `text` argument can originate from any MCP client holding team
// credentials, which is plausibly just as untrusted a vector as the
// scheduled-digest case this gate was originally built for. server.ts
// tracks that run-kind separately (a `this.sql`-backed pair, since an
// approved turn can run for minutes across tool calls, unlike the plain
// `currentRunKind` field the scheduled case uses) - so this now takes both
// and excludes `propose_config` if *either* says the turn is unattended.
export function withProposeConfigIfLive(
  baseTools: ToolSet,
  scheduledRunKind: "scheduled" | undefined,
  approvedRunKind: "approved" | undefined,
): ToolSet {
  if (scheduledRunKind === "scheduled" || approvedRunKind === "approved") return baseTools;
  return { ...baseTools, propose_config: proposeConfigTool };
}
