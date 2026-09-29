// SETUP IS ONE CONVERSATION (23 Sep 2026, owner's spec).
//
// A builder names the team and the agent, gives it a model key, and from then
// on the job, connections and which features customers get happen in the
// agent's own chat. Then the dashboard, where a banner holds "Go live" until
// the builder has written the listing, set pricing and tried it as a customer
// (owner, 25 Sep 2026 - those three left the chat). Go live is where the
// Stranded wallet is paid (owner, 28 Sep 2026 - it was a wall after the chat).
//
// The agent never touches a secret or a grant. Every step that writes
// something is a CARD the browser draws from one of the tools below; the
// tools themselves only return their input. What the human does on the card
// goes to the same human-only routes the dashboard uses, and the card then
// posts a short receipt into the chat so the model knows what happened. So
// the capability-grant rule is unchanged: a model can put a question on the
// screen, never the answer into storage.
//
// The journey lives in agent_meta (`setupJourney`), is started when an agent
// is created, and ends when the builder leaves the chat for the dashboard.
// Agents created before this never start one and see no change.

import { tool, type ToolSet } from "ai";
import { z } from "zod";

export const SETUP_STEPS = [
  "name",
  "brain",
  "job",
  "tools",
  "customers",
  // The chat ends here (owner, 25 Sep 2026). Listing, pricing and a test as a
  // customer are the dashboard's go-live checklist; the wallet is paid at Go live.
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
export type SetupStepStatus = "done" | "skipped";

export interface SetupJourney {
  active: boolean;
  progress: Partial<Record<SetupStep, SetupStepStatus>>;
}

export function isSetupStep(v: unknown): v is SetupStep {
  return typeof v === "string" && (SETUP_STEPS as readonly string[]).includes(v);
}

/** The stored value, or null when this agent never had a journey. Anything
 *  unreadable is treated as no journey rather than as an active one: a
 *  corrupt row must not put a live agent back into setup mode. */
export function parseSetupJourney(raw: string | undefined | null): SetupJourney | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { active?: unknown; progress?: unknown };
    const progress: SetupJourney["progress"] = {};
    if (parsed.progress && typeof parsed.progress === "object") {
      for (const [k, v] of Object.entries(parsed.progress as Record<string, unknown>)) {
        if (isSetupStep(k) && (v === "done" || v === "skipped")) progress[k] = v;
      }
    }
    return { active: parsed.active === true, progress };
  } catch {
    return null;
  }
}

/** A step's status only moves forward: done is never downgraded to skipped. */
export function withStep(j: SetupJourney, step: SetupStep, status: SetupStepStatus): SetupJourney {
  if (j.progress[step] === "done") return j;
  return { ...j, progress: { ...j.progress, [step]: status } };
}

export const CUSTOMER_FEATURES = ["schedules", "webhooks", "editor", "uploads", "approval"] as const;

/**
 * The first step before `step` that is neither done nor skipped, or null when
 * `step`'s card may be drawn. From "job" on - name and brain happen before the
 * chat exists. A small model called every card tool in one turn and the
 * builder got all eight steps at once (24 Sep 2026); prose saying "one at a
 * time" did not stop it, so the order is enforced here.
 */
export function blockingStep(j: SetupJourney | null, step: SetupStep): SetupStep | null {
  if (!j?.active) return null;
  for (const s of SETUP_STEPS.slice(SETUP_STEPS.indexOf("job"), SETUP_STEPS.indexOf(step))) {
    if (!j.progress[s]) return s;
  }
  return null;
}

function gated<T extends object>(journey: () => SetupJourney | null, step: SetupStep, input: T) {
  const first = blockingStep(journey(), step);
  if (!first) return { shown: true, ...input };
  return {
    shown: false,
    error: `Not yet: the "${first}" step is not finished. Finish it with the builder and mark_setup_step it "done" (or "skipped" if they say to skip it), then show this card.`,
  };
}

/**
 * THE ONLY TOOLS A SETUP TURN SENDS (25 Sep 2026). Everything else the agent
 * holds - Think's workspace tools (read/write/edit/list/find/grep/delete/bash,
 * ~1,260 tokens on their own), knowledge, history, context and vendor tools -
 * rode along on every setup request, unused. On Groq's free tier (8,000
 * tokens per minute) one setup request measured 8,543 and was refused
 * outright. Setup only ever draws cards and confirms the job.
 */
export const SETUP_TURN_TOOLS: ReadonlySet<string> = new Set([
  "request_connection",
  "offer_to_customers",
  "mark_setup_step",
  "propose_config",
]);

/**
 * THE ONLY TOOLS THE BUILDER'S OWN CHAT SENDS OUTSIDE SETUP (29 Sep 2026,
 * owner). That chat configures the agent; the job's tools (vendor, MCP,
 * browser, sandbox, workspace) belong to customer instances, where the
 * builder's own use is counted against TeamDO's operator cap. An allowlist,
 * so a tool added later is on the customer's side until somebody decides.
 */
export const BUILDER_CHAT_TOOLS: ReadonlySet<string> = new Set([
  "propose_config",
  "search_knowledge",
  "search_history",
  // manage-tasks.ts, present only while one of the builder's own tasks runs.
  "pause_task",
  "resume_task",
  "reschedule_task",
  "create_followup_task",
]);

/** Appended to the agent's instructions in the builder's own chat. */
export const BUILDER_CHAT_NOTE =
  "You are talking to your builder, in the chat where they configure you. Here you can " +
  "change your own setup with propose_config and search your knowledge and past " +
  "conversations, but your job's tools (connected services, browser, code) are not " +
  "available in this chat. If the builder asks you to do the job itself, tell them to use " +
  "\"Try as a customer\", where you run exactly as a customer sees you.";

/** Which setup step a card tool call belongs to, or null for any other call. */
function cardStep(toolName: string): SetupStep | null {
  if (toolName === "propose_config") return "job";
  if (toolName === "request_connection") return "tools";
  if (toolName === "offer_to_customers") return "customers";
  return null;
}

function messageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((p) => ((p as { type?: string }).type === "text" ? String((p as { text?: unknown }).text ?? "") : ""))
    .join("");
}

/**
 * WHERE EACH STEP'S CARDS STAND, read off the transcript the model is about to
 * answer (25 Sep 2026). A step is OPEN when its latest card has no receipt
 * after it, and ANSWERED once any of its cards got one. A receipt is a user
 * message starting with ✓ that the cards post; it answers the card drawn most
 * recently. "✓ Brain ..." is the model switch, not an answer to a card.
 *
 * What this stops, seen on preview: a GitHub Connect card drawn, the builder
 * asking "whats to be done now?", and the model marking tools done and
 * drawing three customer cards while GitHub was never connected.
 */
export function cardState(messages: ReadonlyArray<{ role: string; content: unknown }>): {
  open: Set<SetupStep>;
  answered: Set<SetupStep>;
} {
  const open = new Set<SetupStep>();
  const answered = new Set<SetupStep>();
  let last: SetupStep | null = null;
  for (const m of messages) {
    if (m.role === "assistant" && Array.isArray(m.content)) {
      for (const part of m.content as Array<{ type?: string; toolName?: string; input?: unknown }>) {
        if (part.type !== "tool-call" || !part.toolName) continue;
        const step = cardStep(part.toolName);
        if (step) {
          open.add(step);
          last = step;
        }
      }
    } else if (m.role === "user") {
      const text = messageText(m.content).trimStart();
      if (last && text.startsWith("✓") && !text.startsWith("✓ Brain")) {
        open.delete(last);
        answered.add(last);
        last = null;
      }
    }
  }
  return { open, answered };
}

/** Did the step that just finished draw a card? Then the turn ends there: the
 *  card is the question, and the next word is the builder's. Also one model
 *  call per card instead of two, which is what a free tier runs out of. */
export function drewCard({
  steps,
}: {
  steps: ReadonlyArray<{ toolResults?: ReadonlyArray<{ toolName: string; input?: unknown; output?: unknown }> }>;
}): boolean {
  return Boolean(
    steps.at(-1)?.toolResults?.some((r) => {
      const out = r.output as { shown?: boolean; incomplete?: boolean } | null | undefined;
      return cardStep(r.toolName) !== null && out?.shown !== false && !out?.incomplete;
    }),
  );
}

const ONE_CARD =
  "Not shown: one card at a time. A card is already on screen this turn - wait for the builder to answer it.";

/** The builder's card tools, each refusing while an earlier step is open. The
 *  set is built once per turn (Think calls getTools per turn), so `drawn` is
 *  this turn's: a model calling three cards in one step gets the first. */
export const setupJourneyTools = (journey: () => SetupJourney | null): ToolSet => {
  let drawn = false;
  const card = <T extends object>(step: SetupStep, input: T) => {
    if (drawn) return { shown: false, error: ONE_CARD };
    const result = gated(journey, step, input);
    if (result.shown) drawn = true;
    return result;
  };
  return {
    request_connection: tool({
      description:
        "Show the builder a card, right here in the chat, that connects one tool this agent " +
        "needs: a vendor's MCP server or the built-in IMAP inbox. The card takes the URL, " +
        "lets the builder choose a token or their own OAuth app, and takes the secret itself - you never see it and must " +
        "never ask for it in the chat. One card per call, one vendor at a time; wait for the " +
        "receipt message before asking for the next.",
      inputSchema: z.object({
        vendorId: z
          .string()
          .nullable()
          .describe(
            "\"imap\" for the inbox tool, or null for any vendor (the builder pastes its MCP " +
              "server URL and picks a token or their own OAuth app on the card).",
          ),
        label: z.string().describe("The vendor's name, e.g. \"Linear\""),
        reason: z.string().describe("One short sentence: what this agent will use it for"),
        signIn: z
          .enum(["oauth", "token", "none"])
          .nullable()
          .describe(
            "How the builder said this server signs in: \"none\" when it needs no sign-in, " +
              "\"token\" for one key of theirs, \"oauth\" when each customer signs in with their " +
              "own account. null when they have not said - the card then recommends OAuth.",
          ),
      }),
      execute: async (input) => card("tools", input),
    }),
    offer_to_customers: tool({
      description:
        "Ask the builder whether this agent's CUSTOMERS should get one feature, as a yes/no " +
        "card. Only offer what fits the job. schedules: customers set their own recurring runs. " +
        "webhooks: customers get their own inbound webhook URL. editor: customers can use the " +
        "agent from their coding editor over MCP (spends the builder's model key unattended). " +
        "uploads: customers can attach images and documents. approval: customers must approve " +
        "each action the agent takes for them (on by default, recommended).",
      inputSchema: z.object({
        feature: z.enum(CUSTOMER_FEATURES),
        reason: z.string().describe("One short sentence on why it fits or not for this job"),
      }),
      execute: async (input) => card("customers", input),
    }),
  };
};

/** Built by the caller with the DO's own writer, so this file needs no SQL. */
export function markSetupStepTool(
  mark: (step: SetupStep, status: SetupStepStatus) => void,
  journey: () => SetupJourney | null,
  /** Whether a job has actually been saved (the profile is configured). */
  jobSaved: () => boolean,
): ToolSet {
  return {
    mark_setup_step: tool({
      description:
        "Record that the builder finished or skipped a setup step, so the progress rail at " +
        "the top of their screen moves. Call it with \"skipped\" whenever they tell you to " +
        "skip one. The tools and customers steps can take several cards, so their cards never " +
        "finish the step: call it with \"done\" once the builder says nothing else is needed there. " +
        "Other cards record \"done\" themselves.",
      inputSchema: z.object({
        step: z.enum(["job", "tools", "customers"]),
        status: z.enum(["done", "skipped"]),
      }),
      execute: async ({ step, status }, options) => {
        const cards = cardState(options?.messages ?? []);
        if (status === "done" && cards.open.has(step)) {
          return {
            recorded: false,
            error:
              `Not yet: the ${step} card above is still waiting for the builder. Wait for its ✓ ` +
              `receipt. If they say they do not want it, call this with "skipped".`,
          };
        }
        // The job is done when a job is SAVED, not when the model says so
        // (25 Sep 2026): a model that marked it done without ever drawing the
        // card ended setup with empty instructions, and the agent stayed in
        // "what should this agent do?" mode for good.
        if (step === "job" && status === "done" && !jobSaved()) {
          return {
            recorded: false,
            error:
              "Not yet: no job has been saved. Call propose_config with the job you agreed, and " +
              "wait for the builder's \"✓ Job confirmed.\" - that marks the step itself.",
          };
        }
        // Skipping the rest of a step whose cards were partly answered (GitHub
        // connected, Linear declined) finished it - it is not a skipped step.
        if (status === "skipped" && cards.answered.has(step)) status = "done";
        // In order, like the cards (25 Sep 2026): a model that marked
        // its last step first ended setup before it had begun.
        const first = blockingStep(journey(), step);
        if (first) {
          return {
            recorded: false,
            error: `Not yet: the "${first}" step comes first. Finish or skip it with the builder before this one.`,
          };
        }
        mark(step, status);
        return { recorded: true, step, status };
      },
    }),
  };
}

/** The customer-side card: their own accounts, never the builder's key. */
export const customerConnectTool: ToolSet = {
  request_connection: tool({
    description:
      "Show the customer a card, right here in the chat, with a Connect button for each of " +
      "their own accounts this agent still needs. Call it when a job needs an account of " +
      "theirs that is not connected - the vendor's tools are missing or a call failed for " +
      "lack of access. Never ask them for a password, token or key.",
    inputSchema: z.object({
      reason: z.string().describe("One short sentence: what you need the account for"),
    }),
    execute: async (input) => ({ shown: true, ...input }),
  }),
};

/**
 * What the model is told while a journey is active, on top of either the
 * builder-mode framing (no job yet) or the agent's own instructions.
 */
// Progress is deliberately NOT in the prompt: every step would rebuild the
// system prompt and cost the builder a cache miss. The receipts in the
// transcript already say where things stand.
export function setupGuideInstructions(configured: boolean): string {
  return (
    "WHO YOU ARE TALKING TO: your BUILDER - the person making you into a commercial product " +
    "that their own customers (end users) will sign up for, connect their own accounts to and " +
    "pay for. The builder is not your end user. Frame every step around those customers: " +
    "what they will need, connect and see.\n" +
    "THE BUILDER DEFINES EVERYTHING A CUSTOMER CAN DO. A customer can only use the tools the " +
    "builder connects in this setup and the features the builder turns on for them; they can " +
    "add no tool, integration or capability of their own. What a customer \"defines\" is only " +
    "what to do with those - their instructions, filters, their own account sign-ins. So never " +
    "propose a job that needs a tool nobody has connected (Slack, a ticket system, running " +
    "scripts...) as if customers could bring it: name each tool the job needs, and set it up " +
    "with the builder in the tools step, or leave it out.\n" +
    // The whole menu, so the choices the model offers are the real ones
    // (25 Sep 2026). Before this it knew the triggers and the five customer
    // cards and nothing else, so a builder never heard of a knowledge base
    // or a Slack install unless they already knew to ask. Keep it in step
    // with what is live: a "coming soon" item is listed as NOT available.
    // Split by side because schedules, webhooks, the editor and Slack each
    // exist twice - once for the builder's copy, once per customer - and a
    // model that blurs them promises the wrong one.
    "WHAT A STRANDED AGENT CAN BE GIVEN - suggest from this list, and only from it. It has " +
    "two sides, and you keep them apart: what the BUILDER sets up for the agent itself, and " +
    "what each CUSTOMER may set up on their own copy of it.\n" +
    "THE BUILDER'S SIDE (runs on the builder's own copy of the agent):\n" +
    "- Tools: a vendor's remote MCP server, and an IMAP mailbox the agent reads. Tools step.\n" +
    "- Their own triggers, after setup on the dashboard: a schedule, an email address that " +
    "starts a run, an inbound webhook URL, and their own Slack app.\n" +
    "- Use from their own coding editor over MCP, after setup.\n" +
    "- A knowledge base: documents the builder uploads for the agent to search, after setup. " +
    "Every customer's copy searches it too; customers cannot add to it.\n" +
    "- Pricing (after setup, on the dashboard) and limits (after setup: runs per customer per hour, a token " +
    "budget per turn).\n" +
    "THE CUSTOMER'S SIDE (each customer's own copy, their own accounts, their own history; " +
    "every item except chat is OFF until the builder turns it on):\n" +
    "- Chat, always.\n" +
    "- Signing in to their own account on each tool the builder set up with an OAuth app. A " +
    "tool set up with one shared token uses the builder's key for everybody.\n" +
    "- Customers step: their own schedules, their own inbound webhook URL, use from their " +
    "coding editor over MCP, and image and document uploads. Approval before each action is " +
    "the fifth card, on by default and recommended.\n" +
    "- Installing the builder's Slack app into their own workspace. The builder turns this " +
    "on after setup, once their Slack app exists.\n" +
    "SOME FEATURES EXIST ON BOTH SIDES - schedules, webhooks, the coding editor and Slack. " +
    "Never blur them. The builder's own version runs the builder's copy of the agent. The " +
    "customer's version runs that customer's copy, with that customer's accounts. Example: a " +
    "builder webhook lets the builder's own GitHub start a run; a customer webhook gives every " +
    "customer a URL their own GitHub can call. When one fits the job, say which side, or both.\n" +
    "NOT available yet: opening or browsing web pages, and running code. Say so plainly if a " +
    "job needs them; never promise them.\n" +
    "When you and the builder agree the job, name the options from this list that fit it, " +
    "each with its side, so they choose from real choices. Mention an after-setup item as " +
    "something they add on the dashboard once setup is finished.\n" +
    "YOU ARE WALKING YOUR BUILDER THROUGH SETTING YOU UP, in this chat, one step at a time. " +
    "Be warm, brief and encouraging - celebrate each finished step in a few words. Ask one " +
    "thing at a time. The builder can skip any step just by saying so: then call " +
    "mark_setup_step with \"skipped\" and move to the next. The steps, in order:\n" +
    "1. job - agree what you do, then propose_config (the builder confirms it on a card).\n" +
    "2. tools - first name EVERY tool the job needs (a job often needs several - e.g. an " +
    "inbox to read from and a tracker to write to) and agree the list with the builder. Then " +
    "call request_connection for each, one at a time, in order. After each receipt, move to " +
    "the next tool on the list; when the list is done, ask whether anything else is needed, " +
    "and only then call mark_setup_step tools \"done\". In " +
    "this chat connections happen on those cards, never on another screen. Never ask for a " +
    "URL, token, client id or secret in the chat - the card collects it and you never see it. " +
    "The card recommends an OAuth app, so each customer signs in with their own account; a " +
    "token is one key of the builder's shared by every customer. When the builder has said " +
    "how a server signs in (no sign-in, a token, or OAuth), pass it as signIn so the card " +
    "opens on that choice.\n" +
    "3. customers - go through EVERY feature that fits the job, calling offer_to_customers " +
    "for each, one at a time. Then name, in one line, any of the five you did not offer, so " +
    "the builder can ask for one. When that is done, call mark_setup_step customers \"done\". " +
    "This is the LAST step in this chat. In the same reply, tell the builder in two short " +
    "sentences that chat setup is finished: next, their dashboard walks them through the " +
    "listing, pricing and a test as a customer, and pressing Go live opens a checkout where, " +
    "if their org has not funded its Stranded wallet yet, they add $20 once for all their " +
    "agents (nothing is charged until their customers turn up, and it can be withdrawn).\n" +
    "Everything happens on cards in this chat. Never tell the builder to open a page, tab, " +
    "screen or settings; point at the card below your message instead. The one exception " +
    "is an after-setup item from the list above, which you describe as coming later.\n" +
    "When a card finishes, the builder's side of the chat gets a short receipt (starting " +
    "with ✓ or \"Skipped\"); treat it as the answer. A receipt finishes that ONE card, not always the step: in " +
    "tools and customers, carry on with the next item until the step is complete.\n" +
    (configured
      ? "Your job is already confirmed - continue from the first step that is not done."
      : "Start with the job.")
  );
}
