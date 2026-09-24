// Reasoning effort - the fourth thing a team chooses about its model, after
// provider, key and model id. Pure logic in its own module for the same
// reason schedule-validation.ts / agent-webhook.ts are: nothing here touches
// a Durable Object, so all of it is reachable from vitest, while the routes
// that call it are not.
//
// READ THIS BEFORE ADDING A HARDCODED LEVEL LIST. The obvious build is a
// fixed ["low","medium","high"] in a <select>. It would be wrong for every
// provider here, in both directions - it hides `max`/`xhigh` from models that
// take them, and offers them to models that answer 400. Checked against the
// real endpoints (Sep 2026):
//
// | provider    | does its model list advertise effort levels?                 |
// |-------------|--------------------------------------------------------------|
// | anthropic   | YES - `capabilities.effort.<level>.supported`, per model      |
// | openrouter  | YES - `reasoning.supported_efforts` + `.default_effort`       |
// | openai      | NO  - `{ id, object, created, owned_by }` and nothing more    |
// | groq/custom | NO  - OpenAI-compatible /models, same bare shape              |
//
// Both "YES" rows come off the *same response the model picker already
// fetches* (LLM_PROVIDERS[provider].modelsUrl in server.ts), so reading them
// costs no extra request. FALLBACK_EFFORTS below is therefore a fallback and
// not the source of truth - it is only ever offered for the providers that
// publish nothing, and the UI says so out loud rather than implying the list
// is a fact about that model.

/** Every level any provider here accepts. The per-model lists parsed below
 *  are always subsets of this; anything outside it is dropped rather than
 *  passed through, so a provider inventing a new name can never reach the
 *  wire unreviewed. */
export const REASONING_EFFORTS = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;

export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

/** What a provider that publishes nothing gets offered. Taken from
 *  @ai-sdk/openai's own `reasoningEffort` enum (the wider of the two wire
 *  vocabularies), not invented here. */
export const FALLBACK_EFFORTS: readonly ReasoningEffort[] = REASONING_EFFORTS;

export function isReasoningEffort(value: unknown): value is ReasoningEffort {
  return typeof value === "string" && (REASONING_EFFORTS as readonly string[]).includes(value);
}

/** One row of the model picker. `efforts: null` and `efforts: []` are
 *  deliberately different answers: null means "this provider tells us
 *  nothing" (offer FALLBACK_EFFORTS behind a warning), [] means "this
 *  provider told us, and this model has no effort control" (offer nothing). */
export interface ModelEntry {
  id: string;
  efforts: ReasoningEffort[] | null;
  /** What the provider says it does when the field is omitted. Display only -
   *  we never send it, because sending a provider's own default back to it is
   *  not the same as leaving the choice to the provider. */
  defaultEffort: ReasoningEffort | null;
  /** OpenRouter's `reasoning.mandatory`: the model always reasons, so
   *  "Provider default" here does not mean "off". Display only. */
  effortMandatory: boolean;
}

type ModelEffortInfo = Omit<ModelEntry, "id">;

const NO_INFO: ModelEffortInfo = { efforts: null, defaultEffort: null, effortMandatory: false };
const NO_EFFORT_CONTROL: ModelEffortInfo = { efforts: [], defaultEffort: null, effortMandatory: false };

function keepKnown(values: unknown): ReasoningEffort[] {
  if (!Array.isArray(values)) return [];
  const kept = new Set(values.filter(isReasoningEffort));
  // Ordered by our own scale, not the provider's, so the control always reads
  // none -> max instead of OpenRouter's descending order in one place and
  // Anthropic's object-key order in another.
  return REASONING_EFFORTS.filter((level) => kept.has(level));
}

/** Anthropic: `capabilities.effort` is an object of per-level
 *  `{ supported: boolean }` alongside its own `supported` flag.
 *  `capabilities` itself is nullable in their published schema, and a model
 *  without extended thinking omits `effort` entirely - all three cases mean
 *  "no effort control on this model". */
function parseAnthropicEntry(model: Record<string, unknown>): ModelEffortInfo {
  const capabilities = model.capabilities as Record<string, unknown> | null | undefined;
  const effort = capabilities?.effort as Record<string, unknown> | undefined;
  if (!effort || effort.supported !== true) return { ...NO_EFFORT_CONTROL };
  const efforts = REASONING_EFFORTS.filter(
    (level) => (effort[level] as { supported?: boolean } | undefined)?.supported === true,
  );
  // Anthropic publishes which levels exist but no default for them.
  return { efforts, defaultEffort: null, effortMandatory: false };
}

/** OpenRouter: a top-level `reasoning` object. Two distinct shapes appear in
 *  their live data - `{ mandatory, default_enabled, supported_efforts,
 *  default_effort }` for models with an effort scale, and `{ mandatory,
 *  default_enabled, supports_max_tokens }` for models that reason on a token
 *  budget instead. The second gets no effort control, which is why
 *  `supported_efforts` is read rather than `reasoning` being treated as a
 *  boolean. */
function parseOpenRouterEntry(model: Record<string, unknown>): ModelEffortInfo {
  const reasoning = model.reasoning as Record<string, unknown> | null | undefined;
  if (!reasoning) return { ...NO_EFFORT_CONTROL };
  const rawDefault = reasoning.default_effort;
  return {
    efforts: keepKnown(reasoning.supported_efforts),
    defaultEffort: isReasoningEffort(rawDefault) ? rawDefault : null,
    effortMandatory: reasoning.mandatory === true,
  };
}

/**
 * Turns a provider's raw `/models` body into the rows the picker renders.
 * One function rather than a branch at each of the two call sites (GET
 * /api/team/models for a not-yet-stored key, GET
 * /api/team/llm-configs/:id/models for a stored one) so the two can never
 * disagree about what a model supports - the same "one code path" reasoning
 * validateLlmCredential already exists for.
 *
 * A malformed or unexpected body degrades to an empty list rather than
 * throwing: this parses a third party's response, and a provider that
 * changes shape should cost a team its effort *control*, not its ability to
 * pick a model at all.
 */
// Groq and OpenAI list every model on the account - speech, embeddings,
// images and safety classifiers too - with nothing saying which can chat.
// A builder picked openai/gpt-oss-safeguard-20b as a brain and the first
// tool call came back "Failed to parse tool call arguments as JSON"
// (24 Sep 2026). ponytail: a name list, will miss a new family until added.
const NOT_A_CHAT_MODEL = /whisper|tts|transcribe|guard|embed|moderation|dall-e|image|orpheus|playai|babbage|davinci/i;

export function parseModelList(provider: string, body: unknown): ModelEntry[] {
  if (provider === "google") return parseGoogleModelList(body);
  const data = (body as { data?: unknown } | null | undefined)?.data;
  if (!Array.isArray(data)) return [];
  const out: ModelEntry[] = [];
  for (const raw of data) {
    if (!raw || typeof raw !== "object") continue;
    const model = raw as Record<string, unknown>;
    if (typeof model.id !== "string" || !model.id) continue;
    if (NOT_A_CHAT_MODEL.test(model.id)) continue;
    const rest =
      provider === "anthropic"
        ? parseAnthropicEntry(model)
        : provider === "openrouter"
          ? parseOpenRouterEntry(model)
          : // openai, groq, and any custom OpenAI-compatible base: the list
            // carries no capability information at all, so null ("we are not
            // told") rather than [] ("we are told there is none").
            { ...NO_INFO };
    out.push({ id: model.id, ...rest });
  }
  return out;
}

/** Gemini's native list: `{ models: [{ name: "models/<id>", supportedGenerationMethods }] }`.
 *  ponytail: no effort control offered - Gemini 2.5 takes a token budget and
 *  Gemini 3 a level, and the list says neither; add a thinkingConfig mapping
 *  when a builder asks for it. */
function parseGoogleModelList(body: unknown): ModelEntry[] {
  const models = (body as { models?: unknown } | null | undefined)?.models;
  if (!Array.isArray(models)) return [];
  const out: ModelEntry[] = [];
  for (const raw of models) {
    const model = raw as { name?: unknown; supportedGenerationMethods?: unknown } | null;
    if (typeof model?.name !== "string") continue;
    const id = model.name.replace(/^models\//, "");
    if (!id || NOT_A_CHAT_MODEL.test(id)) continue;
    const methods = model.supportedGenerationMethods;
    if (!Array.isArray(methods) || !methods.includes("generateContent")) continue;
    out.push({ id, ...NO_EFFORT_CONTROL });
  }
  return out;
}

/**
 * The one place an effort string becomes an AI SDK `providerOptions` object.
 *
 * Two wire names, and they are not interchangeable. @ai-sdk/anthropic reads
 * `providerOptions.anthropic.effort`. Everything else in this codebase is
 * built by `createOpenAI(...)` - openai, openrouter, groq and custom alike
 * (see resolveBYOK in server.ts) - and @ai-sdk/openai's chat model calls
 * `parseProviderOptions({ provider: "openai", ... })` with that string
 * **hardcoded**, regardless of the baseURL or provider name it was
 * constructed with. So the namespace is `openai` even for an OpenRouter
 * config, and the field is `reasoningEffort`, sent on the wire as
 * `reasoning_effort` - which is in OpenRouter's own published
 * `supported_parameters` vocabulary.
 *
 * Returns undefined for "no choice made", and that must stay distinct from
 * sending a level: @ai-sdk/openai writes `reasoning_effort` into the request
 * body unconditionally once set - it does *not* drop it for a non-reasoning
 * model - so a stored level on a model with no effort control is a 400 from
 * the provider, not a silently ignored field. That is the whole reason the
 * default is "send nothing" and the reason the picker only offers levels a
 * provider actually advertised, wherever it advertises any.
 */
/** Narrow enough to satisfy the AI SDK's own `SharedV4ProviderOptions`
 *  (a `Record<string, JSONObject>`), which `generateText` takes directly -
 *  a bare `Record<string, unknown>` does not assign to it. */
export type EffortProviderOptions = Record<string, Record<string, ReasoningEffort>>;

export function effortProviderOptions(
  provider: string,
  effort: unknown,
): EffortProviderOptions | undefined {
  if (!isReasoningEffort(effort) || provider === "google") return undefined;
  return provider === "anthropic"
    ? { anthropic: { effort } }
    : { openai: { reasoningEffort: effort } };
}
