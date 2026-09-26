// WHY A BYOK FAILURE USED TO ARRIVE WITH NOTHING IN IT (18 Sep 2026).
//
// Caught live in production: a builder saved a Gemini key as a "custom"
// provider, the key validated, and every turn then died with this in the
// logs and an EMPTY error in the chat -
//
//   at server.js:43529:14
//   at async postToApi (server.js:43216:28)
//   at async _OpenAIChatLanguageModel.doStream (...)
//
// A stack with no message line, because the Error's message really was the
// empty string. That is not a mystery once you read the SDK:
// `createJsonErrorResponseHandler` (@ai-sdk/provider-utils) builds the
// error for any non-2xx, and when the body is empty - or does not PARSE
// against OpenAI's `{error:{message}}` schema - it falls back to
// `message: response.statusText`. **`statusText` is always "" over HTTP/2**,
// which is every serious provider. So the refusal arrives carrying no
// sentence at all, and `onChatResponse`'s `result.error ?? fallback` keeps
// it, because "" is not nullish.
//
// AND GEMINI HITS THAT PARSE BRANCH EVERY SINGLE TIME. Probed live rather
// than assumed - POST to
// generativelanguage.googleapis.com/v1beta/openai/chat/completions with a
// bad key answers HTTP 400 with:
//
//   [{ "error": { "code": 400, "message": "Please pass a valid API key",
//                 "status": "INVALID_ARGUMENT" } }]
//
// A JSON **ARRAY**. OpenAI's schema is `z.object(...)`, an array is not an
// object, the parse throws, and the message is discarded - so on Google's
// OpenAI-compatible endpoint the AI SDK loses the text of EVERY error it
// will ever receive. Groq and OpenRouter answer with a bare object and are
// unaffected, which is exactly why a key that worked there looked like a
// Gemini-only bug. Nothing is wrong with the key handling; the explanation
// was being thrown away one layer below us.
//
// The facts were never missing - APICallError carries `statusCode`, `url`
// and `responseBody`, and the SDK throws all three away only in the one
// field anybody reads. This file puts them back.
//
// WRAPPED AT THE MODEL, NOT AT THE CALL SITES. `resolveBYOK` has two
// callers already (beforeTurn and the compaction closure) and a third that
// forgot would be silently back to blank errors - the same reasoning that
// put `providerOptions` next to the model rather than in beforeTurn.

/** How much of a provider's error body is worth keeping. Long enough for a
 *  Google/OpenAI error envelope, short enough that a provider answering
 *  with an HTML error page cannot flood a log line. */
export const PROVIDER_ERROR_BODY_LIMIT = 500;

/**
 * A URL safe to log and to show a builder.
 *
 * THE QUERY STRING HAS TO GO, and this is not hypothetical tidiness: a
 * "custom" baseURL is typed by hand, Google's own native REST examples
 * authenticate with `?key=API_KEY`, and a builder who pastes one of those
 * would otherwise have their key copied into our logs and broadcast into
 * their own chat window. Credentials in this product live in the vault and
 * nowhere else; a diagnostic is not a reason to make a second copy.
 */
export function redactUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  try {
    const url = new URL(raw);
    url.search = "";
    url.username = "";
    url.password = "";
    return url.toString();
  } catch {
    // Not parseable as a URL, so we cannot tell a path from a secret.
    // Say nothing rather than guess.
    return null;
  }
}

/** The subset of the AI SDK's APICallError this file needs. Read by duck
 *  typing rather than `instanceof`: the error crosses a bundle boundary and
 *  may be constructed by a different copy of @ai-sdk/provider than the one
 *  this module would import, which is exactly the case `instanceof` gets
 *  wrong. */
export interface ProviderErrorFacts {
  statusCode?: number;
  url?: string;
  responseBody?: string;
  message?: string;
}

function factsOf(error: unknown): ProviderErrorFacts | null {
  if (typeof error !== "object" || error === null) return null;
  const candidate = error as Record<string, unknown>;
  const statusCode = typeof candidate.statusCode === "number" ? candidate.statusCode : undefined;
  const url = typeof candidate.url === "string" ? candidate.url : undefined;
  const responseBody =
    typeof candidate.responseBody === "string" ? candidate.responseBody : undefined;
  const message = typeof candidate.message === "string" ? candidate.message : undefined;
  // An ordinary Error has a message and nothing else. Only something
  // carrying at least one HTTP fact is a provider call failure we can say
  // anything extra about.
  if (statusCode === undefined && url === undefined && responseBody === undefined) return null;
  return { statusCode, url, responseBody, message };
}

/** What to log when a provider call fails. Deliberately does NOT include the
 *  request body: that is the customer's turn text, and the rule that keeps it
 *  out of `activity_log` is about the text, not about one table. */
export function providerErrorLog(
  error: unknown,
  context: { provider: string; modelId: string },
): Record<string, unknown> | null {
  const facts = factsOf(error);
  if (!facts) return null;
  return {
    provider: context.provider,
    model: context.modelId,
    status: facts.statusCode ?? null,
    url: redactUrl(facts.url),
    // The provider's own words about its own refusal - not ours, and not the
    // customer's.
    body: facts.responseBody ? facts.responseBody.slice(0, PROVIDER_ERROR_BODY_LIMIT) : null,
    message: facts.message && facts.message.trim() !== "" ? facts.message : null,
  };
}

/**
 * The provider's own sentence, dug out of an error body the AI SDK could
 * not parse.
 *
 * Handles the two envelopes seen in the wild beyond OpenAI's own: Google's
 * single-element ARRAY wrapper (see the header comment - this is the whole
 * reason Gemini errors arrive blank), and a bare `{message}` with no
 * `error` nesting. Anything else returns null and the raw body is shown
 * instead, because a truncated JSON dump a builder can read beats a
 * confident guess at a shape we have never seen.
 */
export function extractProviderMessage(body: unknown): string | null {
  if (typeof body !== "string" || body.trim() === "") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  if (typeof first !== "object" || first === null) return null;
  const record = first as Record<string, unknown>;
  const nested = record.error;
  if (typeof nested === "object" && nested !== null) {
    const message = (nested as Record<string, unknown>).message;
    if (typeof message === "string" && message.trim() !== "") return message;
  }
  if (typeof nested === "string" && nested.trim() !== "") return nested;
  if (typeof record.message === "string" && record.message.trim() !== "") return record.message;
  return null;
}

/**
 * A sentence for the builder, or null when the error already speaks for
 * itself and should be left alone.
 *
 * A PROVIDER'S OWN MESSAGE WINS. "You exceeded your current quota" is the
 * actionable thing and we have nothing to add to it. This only steps in for
 * the blank case, where the alternative is an error bubble with no words in
 * it.
 */
export function describeProviderError(error: unknown): string | null {
  const facts = factsOf(error);
  if (!facts) return null;
  if (facts.message && facts.message.trim() !== "") return null;

  const status = facts.statusCode;
  const where = redactUrl(facts.url);
  const parts: string[] = [];

  // The provider almost always DID explain itself - the explanation just
  // did not survive the SDK's schema. Prefer it over our own prose.
  const recovered = extractProviderMessage(facts.responseBody);
  if (recovered) {
    parts.push(
      status === undefined
        ? `Your model provider refused the request: ${recovered}`
        : `Your model provider refused the request (HTTP ${status}): ${recovered}`,
    );
  } else {
    parts.push(
      status === undefined
        ? "Your model provider refused the request and sent no explanation."
        : `Your model provider refused the request with HTTP ${status} and sent no explanation.`,
    );
  }

  // The two statuses a builder can act on immediately, and the two most
  // likely to arrive with an empty body from an OpenAI-compatible endpoint
  // that is not actually OpenAI.
  if (status === 401 || status === 403) {
    parts.push("That usually means the API key is wrong, revoked, or not allowed to use this model.");
  } else if (status === 404) {
    parts.push(
      "That usually means the base URL or the model name is wrong for this provider - check the exact path your provider documents for OpenAI-compatible requests.",
    );
  } else if (status === 429) {
    parts.push("That usually means you are out of quota or being rate limited.");
  }

  if (where) parts.push(`Called ${where}.`);

  const body = facts.responseBody?.trim();
  if (!recovered && body) parts.push(`It replied: ${body.slice(0, PROVIDER_ERROR_BODY_LIMIT)}`);

  return parts.join(" ");
}

/**
 * The provider refused the MODEL'S OWN tool call: it named a tool it was
 * never given. Groq validates tool calls server-side and answers 400
 * `tool_use_failed` (25 Sep 2026: openai/gpt-oss-20b inventing
 * `ask_question` in a setup chat). The request was fine, so sending it again
 * usually works - sampling takes a different path.
 */
export function isToolCallRejection(error: unknown): boolean {
  const facts = factsOf(error);
  if (!facts || facts.statusCode !== 400) return false;
  return /tool_use_failed|tool call validation failed/i.test(`${facts.message ?? ""} ${facts.responseBody ?? ""}`);
}

/** What the builder reads when the retry did not help either. */
export function toolCallRejectionText(modelId: string): string {
  return (
    `Your model (${modelId}) tried to use a tool this agent does not have, so the provider ` +
    "refused its reply. Smaller models do this now and then. Send your message again, or pick " +
    "a stronger model for this agent."
  );
}

/** An error that keeps every field the SDK put on the original (so anything
 *  downstream reading `statusCode` still can) while carrying a message a
 *  person can read. */
export function withReadableMessage(error: unknown, message: string): unknown {
  if (typeof error !== "object" || error === null) return new Error(message);
  try {
    Object.defineProperty(error, "message", { value: message, writable: true, configurable: true });
    return error;
  } catch {
    return new Error(message);
  }
}

/**
 * What to put on screen when a turn failed.
 *
 * `result.error ?? fallback` is not enough and that is the whole point of
 * this function: the blank-provider-error case produces the EMPTY STRING,
 * which is not nullish, so the fallback never fired and the error bubble
 * rendered with nothing in it - indistinguishable from the silent failure
 * the bubble was added to fix in the first place.
 */
export function turnErrorText(raw: unknown): string {
  if (typeof raw === "string" && raw.trim() !== "") return raw;
  return "The agent could not complete that turn.";
}

/**
 * What a CUSTOMER sees when a turn failed. Never the provider's own text: it
 * is the operator's account talking to the operator - on preview it named
 * their Groq org id and offered a link to upgrade their plan, in a
 * stranger's chat (25 Sep 2026). The operator still sees the real error.
 * No "in a minute": the commonest cause is the operator's daily quota, which
 * a minute does not fix.
 */
export const CUSTOMER_TURN_ERROR =
  "This agent could not answer just now. Try again later — the message was not counted.";
