import { describe, expect, it } from "vitest";
import {
  effortProviderOptions,
  isReasoningEffort,
  parseModelList,
  REASONING_EFFORTS,
  type ModelEntry,
} from "./llm-effort";

// The fixtures below are trimmed copies of real responses, not invented
// shapes - the Anthropic one from their published /v1/models example, the
// OpenRouter ones from a live fetch of https://openrouter.ai/api/v1/models
// (Sep 2026). If a provider changes shape these are the tests that should
// fail first, so keep them faithful rather than tidy.

const anthropicBody = {
  data: [
    {
      type: "model",
      id: "claude-opus-5",
      display_name: "Claude Opus 5",
      capabilities: {
        batch: { supported: true },
        effort: {
          high: { supported: true },
          low: { supported: true },
          max: { supported: true },
          medium: { supported: true },
          supported: true,
          xhigh: { supported: true },
        },
        thinking: { supported: true, types: { adaptive: { supported: true }, enabled: { supported: true } } },
      },
    },
    {
      type: "model",
      id: "claude-3-haiku-20240307",
      display_name: "Claude 3 Haiku",
      // A model with no extended thinking: `effort` is absent entirely.
      capabilities: { batch: { supported: true }, structured_outputs: { supported: false } },
    },
    {
      type: "model",
      id: "claude-legacy-null-capabilities",
      display_name: "Legacy",
      // `capabilities` is nullable in their schema.
      capabilities: null,
    },
  ],
};

const openrouterBody = {
  data: [
    {
      id: "openai/gpt-6-astra",
      supported_parameters: ["include_reasoning", "max_tokens", "reasoning", "reasoning_effort", "tools"],
      reasoning: {
        mandatory: true,
        supported_efforts: ["max", "xhigh", "high", "medium", "low"],
        default_effort: "medium",
      },
    },
    {
      id: "anthropic/claude-opus-5",
      reasoning: {
        mandatory: false,
        default_enabled: true,
        supported_efforts: ["max", "xhigh", "high", "medium", "low"],
        default_effort: "high",
      },
    },
    {
      // The second live shape: reasons on a token budget, no effort scale.
      id: "some/budget-reasoner",
      reasoning: { mandatory: false, default_enabled: true, supports_max_tokens: true },
    },
    {
      // No reasoning at all.
      id: "mistralai/mistral-7b-instruct",
      supported_parameters: ["max_tokens", "temperature", "top_p"],
    },
  ],
};

// OpenAI's real /v1/models row - four fields, none of them about capability.
const openaiBody = {
  object: "list",
  data: [
    { id: "gpt-5.6-terra", object: "model", created: 1_770_000_000, owned_by: "system" },
    { id: "gpt-4o", object: "model", created: 1_715_000_000, owned_by: "system" },
  ],
};

function byId(entries: ModelEntry[], id: string): ModelEntry {
  const found = entries.find((e) => e.id === id);
  if (!found) throw new Error(`no entry for ${id}`);
  return found;
}

describe("parseModelList - anthropic advertises effort per model", () => {
  const entries = parseModelList("anthropic", anthropicBody);

  it("reads the supported levels off capabilities.effort", () => {
    expect(byId(entries, "claude-opus-5").efforts).toEqual(["low", "medium", "high", "xhigh", "max"]);
  });

  it("orders levels by our own scale, not the provider's key order", () => {
    // The fixture lists them high, low, max, medium, xhigh.
    const efforts = byId(entries, "claude-opus-5").efforts ?? [];
    expect(efforts).toEqual(REASONING_EFFORTS.filter((l) => efforts.includes(l)));
  });

  it("distinguishes 'no effort control' from 'we were not told'", () => {
    // [] not null: anthropic DID answer, and the answer is that this model
    // has none. The UI must offer nothing here rather than a fallback list.
    expect(byId(entries, "claude-3-haiku-20240307").efforts).toEqual([]);
    expect(byId(entries, "claude-legacy-null-capabilities").efforts).toEqual([]);
  });

  it("publishes no default effort, because anthropic does not", () => {
    expect(byId(entries, "claude-opus-5").defaultEffort).toBeNull();
    expect(byId(entries, "claude-opus-5").effortMandatory).toBe(false);
  });
});

describe("parseModelList - openrouter advertises effort per model", () => {
  const entries = parseModelList("openrouter", openrouterBody);

  it("reads supported_efforts, default_effort and mandatory", () => {
    expect(byId(entries, "openai/gpt-6-astra")).toEqual({
      id: "openai/gpt-6-astra",
      efforts: ["low", "medium", "high", "xhigh", "max"],
      defaultEffort: "medium",
      effortMandatory: true,
    });
  });

  it("carries mandatory: false through as its own fact", () => {
    expect(byId(entries, "anthropic/claude-opus-5").effortMandatory).toBe(false);
    expect(byId(entries, "anthropic/claude-opus-5").defaultEffort).toBe("high");
  });

  it("gives a budget-reasoning model no effort levels", () => {
    // `reasoning` is present but carries supports_max_tokens instead of an
    // effort scale - treating `reasoning` as a boolean would wrongly offer
    // a level control here.
    expect(byId(entries, "some/budget-reasoner").efforts).toEqual([]);
  });

  it("gives a non-reasoning model no effort levels", () => {
    expect(byId(entries, "mistralai/mistral-7b-instruct").efforts).toEqual([]);
  });
});

describe("parseModelList - providers that advertise nothing", () => {
  it.each(["openai", "groq", "custom"])("returns null efforts for %s", (provider) => {
    const entries = parseModelList(provider, openaiBody);
    expect(entries.map((e) => e.id)).toEqual(["gpt-5.6-terra", "gpt-4o"]);
    // null, not [] - "we don't know" is what earns the fallback list plus a
    // warning; [] would silently hide the control on every OpenAI model.
    expect(entries.every((e) => e.efforts === null)).toBe(true);
  });
});

describe("parseModelList - a third party's response is untrusted input", () => {
  it.each([null, undefined, {}, { data: null }, { data: "nope" }, []])(
    "returns an empty list rather than throwing for %s",
    (body) => {
      expect(parseModelList("anthropic", body)).toEqual([]);
    },
  );

  it("skips rows with no usable id instead of dropping the whole list", () => {
    const entries = parseModelList("openai", {
      data: [{ id: "" }, null, "string-row", { notAnId: 1 }, { id: "gpt-5.6-terra" }],
    });
    expect(entries.map((e) => e.id)).toEqual(["gpt-5.6-terra"]);
  });

  it("drops effort levels outside the known vocabulary", () => {
    const entries = parseModelList("openrouter", {
      data: [{ id: "x/y", reasoning: { supported_efforts: ["low", "ludicrous", 7, null, "max"] } }],
    });
    expect(entries[0].efforts).toEqual(["low", "max"]);
  });

  it("ignores a default_effort the provider did not also list as supported", () => {
    // Not filtered against supported_efforts on purpose - it is display-only
    // and never sent - but it must still be a level we recognise.
    const entries = parseModelList("openrouter", {
      data: [{ id: "x/y", reasoning: { supported_efforts: ["low"], default_effort: "turbo" } }],
    });
    expect(entries[0].defaultEffort).toBeNull();
  });
});

describe("effortProviderOptions - the two wire names", () => {
  it("uses providerOptions.anthropic.effort for anthropic", () => {
    expect(effortProviderOptions("anthropic", "high")).toEqual({ anthropic: { effort: "high" } });
  });

  it.each(["openai", "openrouter", "groq", "custom"])(
    "uses providerOptions.openai.reasoningEffort for %s",
    (provider) => {
      // Not a copy-paste slip for openrouter/groq/custom: @ai-sdk/openai's
      // chat model hardcodes the string "openai" when reading
      // providerOptions, whatever baseURL it was built with.
      expect(effortProviderOptions(provider, "low")).toEqual({
        openai: { reasoningEffort: "low" },
      });
    },
  );

  it.each([undefined, null, "", "ludicrous", 5, {}])(
    "returns undefined (send nothing) for %s",
    (effort) => {
      expect(effortProviderOptions("openai", effort)).toBeUndefined();
    },
  );

  it("round-trips every level in the vocabulary", () => {
    for (const level of REASONING_EFFORTS) {
      expect(effortProviderOptions("anthropic", level)).toEqual({ anthropic: { effort: level } });
      expect(effortProviderOptions("openai", level)).toEqual({
        openai: { reasoningEffort: level },
      });
    }
  });
});

describe("isReasoningEffort", () => {
  it.each(REASONING_EFFORTS)("accepts %s", (level) => {
    expect(isReasoningEffort(level)).toBe(true);
  });

  it.each(["", "HIGH", "lowest", "default", null, undefined, 3, {}, ["high"]])(
    "rejects %s",
    (value) => {
      expect(isReasoningEffort(value)).toBe(false);
    },
  );
});

describe("parseModelList - drops models that cannot chat", () => {
  it("keeps chat models and hides speech, guard and embedding models", () => {
    const ids = parseModelList("groq", {
      data: [
        { id: "openai/gpt-oss-120b" },
        { id: "openai/gpt-oss-safeguard-20b" },
        { id: "meta-llama/llama-guard-4-12b" },
        { id: "whisper-large-v3" },
        { id: "text-embedding-3-small" },
        { id: "qwen/qwen3-32b" },
      ],
    }).map((m) => m.id);
    expect(ids).toEqual(["openai/gpt-oss-120b", "qwen/qwen3-32b"]);
  });
});

describe("parseModelList - google", () => {
  it("reads Gemini's native list and keeps only models that chat", () => {
    const body = {
      models: [
        { name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent", "countTokens"] },
        { name: "models/text-embedding-004", supportedGenerationMethods: ["embedContent"] },
        { name: "models/gemini-2.5-flash-preview-tts", supportedGenerationMethods: ["generateContent"] },
      ],
    };
    expect(parseModelList("google", body)).toEqual([
      { id: "gemini-2.5-flash", efforts: [], defaultEffort: null, effortMandatory: false },
    ]);
    expect(effortProviderOptions("google", "high")).toBeUndefined();
  });
});
