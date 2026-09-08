import { tool, type ToolSet } from "ai";
import { z } from "zod";

// Task 7 of the onboarding redesign (see .superpowers/sdd/onboarding-redesign-tasks):
// a client-facing tool, not a bucket-A vendor tool (contrast with
// `BucketATool` in ./registry.ts, which fetches a team credential and calls
// a vendor's HTTP API). `propose_config` is shaped 1:1 with Task 6's
// `ConfigPatchBody`/`AgentTaskInput` (agent-config.ts).
//
// It has no `name` field, and that absence is load-bearing (9 Sep 2026).
// There used to be an optional one meaning "create a brand-new agent called
// this", and the confirm-card acted on it by POSTing a new agent before the
// PATCH. But every surface that can host this conversation (onboarding, the
// "+ New agent" wizard, /chat) creates and names the agent *before* opening
// the chat, so a `name` here could only ever mean the model had been talked
// into proposing a second, orphaned agent. The builder-mode prompt said
// "never include a name" and that held most of the time - which is the
// problem with enforcing a hard invariant in prose. On a team at its plan
// ceiling the failure surfaced as "This team's plan allows up to 5
// agent(s)" on Confirm, and the card's own self-fix loop then asked the
// model to correct a proposal that was never the thing at fault.
// A field the model cannot emit needs no prompt line and no client-side
// guard; both went with it.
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

// Which vendors the job needs. Separate from `tools` on purpose and the
// separation is load-bearing: `tools` is bucket-A pasted-credential tool ids
// that become real capabilities the moment a human confirms, and is
// validated against the closed catalog for exactly that reason. This array
// is a note for the human doing the connect step - it grants nothing,
// connects nothing, and no code path reads it to decide what an agent may
// call (see `recommended_connections` on AgentProfileRow). A model that
// invents a vendor here produces a wrong card, not a widened permission.
export const proposeConfigConnectionSchema = z.object({
  vendorId: z
    .string()
    .nullable()
    .describe(
      "The exact one-click catalog id, when the vendor is on the one-click list in your " +
        "instructions. null for every vendor that is not on that list - that is what tells " +
        "the next screen to ask for an MCP server URL instead of showing a Connect button.",
    ),
  label: z.string().describe("The vendor's human name, e.g. 'Linear'"),
  reason: z
    .string()
    .describe("One short line on what this agent will use it for - shown on the connect card"),
});

export const proposeConfigInputSchema = z.object({
  // No `name` field - see this module's header. The agent being configured
  // always exists already and is always already named by a human.
  //
  // These three are the actual proposal and are semantically required - but
  // marked optional here (each provider's tool JSON schema is generated
  // straight off this Zod shape, `required` array and all) so a model that
  // jumps to propose_config before it has anything real to say gets a
  // normal tool result it can react to, not a hard rejection. When these
  // were `z.string()`/`z.array()` with no `.optional()`, a provider that
  // validates tool-call arguments against the schema before ever handing
  // control back to us (observed in production, 8 Sep 2026: a bare "hello???"
  // led the model to call propose_config with nothing filled in, and the
  // provider 400'd with "did not match schema: errors: [missing properties:
  // 'instructions', 'tools', 'tasks']") rejects the whole turn outright -
  // that raw provider text then became the visible "assistant" reply
  // (onChatResponse's verbatim-error policy, correct for a real quota/rate
  // error, wrong for a recoverable premature call). `execute` below is what
  // now catches the empty case, instead of a provider we don't control.
  instructions: z.string().optional().describe("This agent's own operating instructions"),
  tools: z
    .array(z.string())
    .optional()
    .describe("Tool catalog ids this agent can call, e.g. ['sentry']"),
  tasks: z
    .array(proposeConfigTaskSchema)
    .optional()
    .describe("This agent's full scheduled task list"),
  connections: z
    .array(proposeConfigConnectionSchema)
    .optional()
    .describe(
      "Every vendor this agent needs to reach, one entry each. Omit or use [] when the job " +
        "needs no vendor at all. Check the one-click list in your instructions before " +
        "filling this in - a vendor that is on it must carry its exact id as vendorId.",
    ),
});

export type ProposeConfigInput = z.infer<typeof proposeConfigInputSchema>;

// Distinct output shape for the "called with nothing real to propose" case -
// propose-config-card.tsx's callers check for `incomplete` and skip
// rendering the confirm-card when they see it, instead of showing a blank
// "No operating instructions. Tools: none. No scheduled tasks." card. A
// model that gets this back mid-conversation reads it as an ordinary tool
// result and naturally asks another question next turn.
export type ProposeConfigIncomplete = { incomplete: true; reason: string };

export const proposeConfigTool = tool({
  description:
    "Propose a new or changed configuration (instructions, tools, scheduled tasks) for this " +
    "agent. This does NOT save anything by itself - it only returns the proposal for the " +
    "user to review and confirm in the UI. Call it once you and the user have agreed on what " +
    "the agent should do; do not call it speculatively before discussing it with the user.",
  inputSchema: proposeConfigInputSchema,
  execute: async (input: ProposeConfigInput): Promise<ProposeConfigInput | ProposeConfigIncomplete> => {
    const instructions = input.instructions ?? "";
    const tools = input.tools ?? [];
    const tasks = input.tasks ?? [];
    if (!instructions.trim() && tools.length === 0 && tasks.length === 0) {
      return {
        incomplete: true,
        reason:
          "Nothing to propose yet - keep asking questions until you have real operating " +
          "instructions, at least one tool decision, or a task schedule to suggest, then call " +
          "propose_config again.",
      };
    }
    return { ...input, instructions, tools, tasks };
  },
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
  // "webhook" joins "scheduled" here: an inbound webhook is an unattended run
  // with nobody in the chair to answer a config proposal, and offering the
  // tool anyway is what makes such a run fail outright (see isUnattendedRun's
  // comment in server.ts). Compared against undefined rather than each
  // literal so a third unattended kind cannot be added without this changing.
  scheduledRunKind: "scheduled" | "webhook" | "email" | "slack" | undefined,
  approvedRunKind: "approved" | undefined,
): ToolSet {
  if (scheduledRunKind !== undefined || approvedRunKind === "approved") return baseTools;
  return { ...baseTools, propose_config: proposeConfigTool };
}
