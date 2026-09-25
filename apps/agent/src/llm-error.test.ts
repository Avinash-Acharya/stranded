import { describe, expect, it } from "vitest";
import {
  PROVIDER_ERROR_BODY_LIMIT,
  describeProviderError,
  extractProviderMessage,
  isToolCallRejection,
  providerErrorLog,
  redactUrl,
  turnErrorText,
  withReadableMessage,
} from "./llm-error";

/** The exact shape the AI SDK throws for the case that was caught in
 *  production: a non-2xx whose body was empty, so `createJsonErrorResponse
 *  Handler` fell back to `response.statusText`, which is "" over HTTP/2. */
function blankApiCallError(overrides: Record<string, unknown> = {}) {
  return Object.assign(new Error(""), {
    name: "AI_APICallError",
    statusCode: 404,
    url: "https://generativelanguage.googleapis.com/v1beta/chat/completions",
    responseBody: "",
    ...overrides,
  });
}

describe("redactUrl", () => {
  it("drops the query string, because a hand-typed base URL can carry a key", () => {
    // Google's own native REST examples authenticate with ?key=..., so a
    // builder pasting one into the custom-provider box is a normal mistake,
    // not an exotic one. Logging it would put their key in two more places.
    expect(redactUrl("https://example.com/v1/chat/completions?key=sk-secret-123")).toBe(
      "https://example.com/v1/chat/completions",
    );
  });

  it("drops credentials in the authority too", () => {
    expect(redactUrl("https://user:pw@example.com/v1")).toBe("https://example.com/v1");
  });

  it("says nothing rather than guess at an unparseable string", () => {
    expect(redactUrl("not a url")).toBeNull();
    expect(redactUrl(undefined)).toBeNull();
    expect(redactUrl("")).toBeNull();
  });
});

describe("describeProviderError", () => {
  it("gives the blank error the words it never had", () => {
    const described = describeProviderError(blankApiCallError());
    expect(described).toContain("404");
    expect(described).toContain("generativelanguage.googleapis.com");
  });

  it("leaves a provider that explained itself alone", () => {
    // "You exceeded your current quota" is the actionable sentence and we
    // have nothing to add to it. Rewriting it would be strictly worse.
    expect(
      describeProviderError(
        blankApiCallError({ message: "You exceeded your current quota.", statusCode: 429 }),
      ),
    ).toBeNull();
  });

  it("treats a whitespace-only message as no message", () => {
    expect(describeProviderError(blankApiCallError({ message: "   " }))).not.toBeNull();
  });

  it("ignores an ordinary Error, which is not a provider refusal", () => {
    expect(describeProviderError(new Error("something else broke"))).toBeNull();
    expect(describeProviderError(null)).toBeNull();
    expect(describeProviderError("a string")).toBeNull();
  });

  it("names the likely cause for the statuses a builder can act on", () => {
    expect(describeProviderError(blankApiCallError({ statusCode: 401 }))).toContain("key");
    expect(describeProviderError(blankApiCallError({ statusCode: 404 }))).toContain("base URL");
    expect(describeProviderError(blankApiCallError({ statusCode: 429 }))).toContain("quota");
  });

  it("quotes a non-empty body and caps it", () => {
    const long = "Z".repeat(PROVIDER_ERROR_BODY_LIMIT + 200);
    const described = describeProviderError(blankApiCallError({ responseBody: long })) ?? "";
    expect(described).toContain("It replied:");
    // The prose around it is fixed-length, so count the body itself rather
    // than the whole sentence.
    expect((described.match(/Z/g) ?? []).length).toBe(PROVIDER_ERROR_BODY_LIMIT);
  });

  it("still says something useful when there is no status at all", () => {
    const described = describeProviderError({ url: "https://example.com/v1", message: "" });
    expect(described).toContain("refused the request");
  });
});

describe("extractProviderMessage", () => {
  /** Verbatim from a live probe of Gemini's OpenAI-compatible endpoint. The
   *  outer ARRAY is the whole bug: OpenAI's error schema is an object, so
   *  this never parses and the message is discarded. */
  const gemini = JSON.stringify([
    { error: { code: 400, message: "Please pass a valid API key", status: "INVALID_ARGUMENT" } },
  ]);

  it("unwraps Google's array envelope", () => {
    expect(extractProviderMessage(gemini)).toBe("Please pass a valid API key");
  });

  it("reads a plain OpenAI-shaped body too", () => {
    expect(extractProviderMessage('{"error":{"message":"insufficient quota"}}')).toBe(
      "insufficient quota",
    );
  });

  it("reads a bare message and a string error", () => {
    expect(extractProviderMessage('{"message":"nope"}')).toBe("nope");
    expect(extractProviderMessage('{"error":"nope"}')).toBe("nope");
  });

  it("returns null rather than guessing at html or an unknown shape", () => {
    expect(extractProviderMessage("<html>502 Bad Gateway</html>")).toBeNull();
    expect(extractProviderMessage('{"detail":"nope"}')).toBeNull();
    expect(extractProviderMessage("[]")).toBeNull();
    expect(extractProviderMessage("")).toBeNull();
    expect(extractProviderMessage(undefined)).toBeNull();
  });
});

describe("the Gemini case end to end", () => {
  it("turns the blank error into the sentence Google actually sent", () => {
    const described = describeProviderError(
      blankApiCallError({
        statusCode: 400,
        message: "",
        responseBody: JSON.stringify([
          { error: { code: 400, message: "Please pass a valid API key", status: "INVALID_ARGUMENT" } },
        ]),
      }),
    );
    expect(described).toContain("Please pass a valid API key");
    expect(described).toContain("400");
    // The raw JSON is not dumped on top of the sentence it was recovered
    // from - one or the other, never both.
    expect(described).not.toContain("INVALID_ARGUMENT");
  });
});

describe("providerErrorLog", () => {
  it("carries the three facts the stack trace did not", () => {
    const log = providerErrorLog(blankApiCallError(), {
      provider: "custom",
      modelId: "gemini-2.5-flash",
    });
    expect(log).toMatchObject({
      provider: "custom",
      model: "gemini-2.5-flash",
      status: 404,
      url: "https://generativelanguage.googleapis.com/v1beta/chat/completions",
    });
  });

  it("never carries the request body", () => {
    // The customer's turn text is in `requestBodyValues`. The rule that keeps
    // it out of activity_log is about the text, not about one table - a log
    // line is not a loophole.
    const log = providerErrorLog(
      blankApiCallError({ requestBodyValues: { messages: [{ role: "user", content: "my salary is" }] } }),
      { provider: "custom", modelId: "m" },
    );
    expect(JSON.stringify(log)).not.toContain("salary");
  });

  it("returns null for an error that is not a provider call failure", () => {
    expect(providerErrorLog(new Error("nope"), { provider: "openai", modelId: "m" })).toBeNull();
  });
});

describe("withReadableMessage", () => {
  it("keeps the SDK's own fields so nothing downstream loses them", () => {
    const original = blankApiCallError();
    const rewritten = withReadableMessage(original, "readable") as Record<string, unknown>;
    expect(rewritten.message).toBe("readable");
    expect(rewritten.statusCode).toBe(404);
    expect(rewritten).toBe(original);
  });

  it("falls back to a plain Error for a thrown non-object", () => {
    const rewritten = withReadableMessage("a string", "readable") as Error;
    expect(rewritten).toBeInstanceOf(Error);
    expect(rewritten.message).toBe("readable");
  });
});

describe("turnErrorText", () => {
  it("does not let an empty string through as an error message", () => {
    // The bug that put a blank bubble on screen: "" is not nullish, so
    // `result.error ?? fallback` kept it.
    expect(turnErrorText("")).toContain("could not complete");
    expect(turnErrorText("   ")).toContain("could not complete");
    expect(turnErrorText(undefined)).toContain("could not complete");
  });

  it("passes a real message through untouched", () => {
    expect(turnErrorText("You exceeded your current quota.")).toBe(
      "You exceeded your current quota.",
    );
  });
});

describe("isToolCallRejection", () => {
  it("matches Groq refusing a tool the model invented, and nothing else", () => {
    // The exact message logged on preview, 25 Sep 2026.
    const groq = blankApiCallError({
      statusCode: 400,
      message:
        "Tool call validation failed: tool call validation failed: attempted to call tool 'ask_question' which was not in request.tools",
    });
    expect(isToolCallRejection(groq)).toBe(true);
    expect(isToolCallRejection(blankApiCallError({ statusCode: 400, responseBody: '{"error":{"code":"tool_use_failed"}}' }))).toBe(true);
    // A bad request for any other reason is not retried.
    expect(isToolCallRejection(blankApiCallError({ statusCode: 400, message: "context length exceeded" }))).toBe(false);
    expect(isToolCallRejection(blankApiCallError({ statusCode: 429, message: "tool call validation failed" }))).toBe(false);
    expect(isToolCallRejection(new Error("tool call validation failed"))).toBe(false);
  });
});
