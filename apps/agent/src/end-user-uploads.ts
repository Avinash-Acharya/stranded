// THE UPLOAD GRANT'S ENFORCEMENT (18 Sep 2026), as a pure function.
//
// `end_user_uploads` is the builder's answer to "may my customers attach an
// image". The composer only draws a paperclip when the grant is on - which is
// the nav rule this product follows everywhere: never a control leading to
// "your operator does not offer this". That is the UX half, and it is not a
// permission. A WebSocket frame is a thing anybody can hand-write, and
// `cf_agent_use_chat_request` carries whatever parts the client puts in it.
//
// So this is the real gate, and it runs in `beforeTurn` - the one chokepoint
// every turn passes through, re-reading the grant each time, so revoking
// stops the NEXT turn on a conversation that already has images in it rather
// than only stopping new uploads.
//
// WHY STRIP RATHER THAN REFUSE. An out-of-runs turn gets a refusal model
// because there is nothing useful the agent can do without the run. An
// unwanted image is different: the person also typed a question, and
// answering the question without looking at the picture is both possible and
// what they would want. The alternative - erroring the whole turn - punishes
// somebody for a control they were never shown, since the only way to reach
// this state is a hand-written frame or a grant revoked mid-conversation.
//
// WHY IT MATTERS THAT THIS RUNS AT ALL, when the paperclip is already hidden:
// an image is tokens on the BUILDER's model key, on every turn it stays in
// context and not just the one it arrived on, and the model their key points
// at may not be able to see one - a text-only model handed an image answers
// with a provider error rather than a refusal. Neither is a cost a stranger
// gets to impose on somebody else's account.
//
// Pure and synchronous, in its own module rather than inline in server.ts,
// so it is unit-testable without a Workers runtime - server.ts imports
// `cloudflare:sockets` at the top, which no test file in this repo can
// resolve under plain Node vitest. Same reasoning agent-stage.ts,
// agent-profile.ts and team-agents.ts already document.

/** The shape this cares about: a message whose content is either a string or
 *  a list of parts with a `type`. Deliberately structural rather than the AI
 *  SDK's `ModelMessage`, so a provider adding a part kind cannot break the
 *  strip - anything that is not text is removed by default, which is the
 *  safe direction. */
type LooseMessage = {
  role: string;
  content: unknown;
};

/** Part kinds that survive when the grant is off. Everything else in a USER
 *  message is treated as media and dropped.
 *
 *  AN ALLOWLIST, NOT A DENYLIST, and that is the whole design. A denylist of
 *  ("image", "file") is one provider release away from being wrong: the day
 *  the SDK names a part "audio" or "video" or "document", a denylist silently
 *  lets it through to a model the builder never agreed to pay for. */
const KEPT_USER_PART_TYPES = new Set(["text"]);

export type StripResult = {
  /** The messages to use for this turn. The SAME ARRAY REFERENCE when nothing
   *  was removed, so the caller can pass `undefined` to Think and leave its
   *  own assembly untouched on the overwhelming majority of turns. */
  messages: LooseMessage[];
  /** How many parts were dropped. Zero means the array above is the input. */
  removed: number;
};

/**
 * Remove non-text content from USER messages.
 *
 * ONLY USER MESSAGES. An assistant message's parts are the agent's own
 * output, and a tool result's are its tools' - neither is something a
 * customer uploaded, and rewriting them would corrupt a transcript over a
 * permission that has nothing to say about them. The grant is about what a
 * PERSON may put in.
 *
 * A user message whose content is a plain string is already text and is
 * returned untouched. A user message left with no parts at all keeps a single
 * empty text part rather than an empty array, because a content-less message
 * is not something every provider accepts.
 */
export function stripEndUserMedia(messages: readonly LooseMessage[]): StripResult {
  let removed = 0;
  const out = messages.map((message) => {
    if (message.role !== "user") return message;
    if (!Array.isArray(message.content)) return message;
    const parts = message.content as Array<{ type?: unknown }>;
    const kept = parts.filter(
      (part) => typeof part?.type === "string" && KEPT_USER_PART_TYPES.has(part.type),
    );
    if (kept.length === parts.length) return message;
    removed += parts.length - kept.length;
    return {
      ...message,
      content: kept.length > 0 ? kept : [{ type: "text", text: "" }],
    };
  });
  return removed === 0 ? { messages: messages as LooseMessage[], removed } : { messages: out, removed };
}

// ------------------------------------------------------------------
// WHAT THE COMPOSER IS ALLOWED TO SEND, stated here so both Workers can
// quote one number.
// ------------------------------------------------------------------
//
// The browser downscales before it encodes (see `agent-chat.tsx`), so these
// are not "the biggest photo a phone takes" - they are what is left after a
// resize every vision model would have done anyway, and a phone photo lands
// comfortably inside them.
//
// THE HARD CEILING IS THE TRANSPORT, not taste. An image travels inline as a
// data URL inside the `cf_agent_use_chat_request` frame, and a Durable Object
// WebSocket message is capped at 1 MiB. Base64 costs a third on top of the
// bytes, so the raw budget is what is left of that after the JSON around it.
// A frame over the cap does not fail politely: the socket closes.

/** Longest edge, in pixels, the browser resizes an image down to before
 *  encoding. Above this is detail no vision model keeps - they downscale on
 *  their own side - so sending more is the builder paying for pixels that get
 *  thrown away. */
export const UPLOAD_MAX_EDGE_PX = 1568;

/** The biggest encoded image accepted, in bytes, measured on the base64 the
 *  data URL actually carries. Well under the 1 MiB frame cap, with room for
 *  the message text and the JSON envelope around it. */
export const UPLOAD_MAX_ENCODED_BYTES = 700 * 1024;

/** How many images may ride on one message. A cap rather than "as many as you
 *  like" because they all travel in a single frame, and because every one of
 *  them is re-sent to the model on every later turn until Think's media
 *  eviction moves it out of the hydration path. */
export const UPLOAD_MAX_PER_MESSAGE = 4;

/** What the composer offers AS AN INLINE FILE PART. Images only, and that
 *  is still true after documents shipped (21 Sep 2026) - a document never
 *  becomes a file part at all. It is converted to markdown by
 *  `document-upload.ts` before the turn and arrives as text, which is why the
 *  strip below can ignore it and why it works on a model with no vision.
 *
 *  The original reasoning, kept because it is still right about what it was
 *  about - the builder's own reference material: a PDF or a spreadsheet is a
 *  KNOWLEDGE problem, not a chat one - it belongs in the builder's ingest
 *  path (`knowledge-source.ts`), chunked and retrievable, rather than pasted
 *  whole into one turn's context and lost from the next. GIF is out for a
 *  smaller reason: the browser re-encodes through a canvas, which keeps one
 *  frame, so accepting one would silently send a still of an animation. */
export const UPLOAD_ACCEPT_MEDIA_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export function isAllowedUploadMediaType(mediaType: string): boolean {
  return (UPLOAD_ACCEPT_MEDIA_TYPES as readonly string[]).includes(mediaType);
}

/** The first bytes of each accepted type. A part's `mediaType` is whatever
 *  the sender typed, so the bytes are what say it is really that image. */
const MAGIC: Record<(typeof UPLOAD_ACCEPT_MEDIA_TYPES)[number], (b: number[]) => boolean> = {
  "image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": (b) =>
    String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP",
};

/**
 * Whether a file part from a browser is an image our composer could have
 * produced (26 Sep 2026): an accepted type, inline as a base64 data URL of
 * that same type, within the size cap, and starting with that type's bytes.
 *
 * The limits above were only ever enforced by the composer, and a raw
 * WebSocket client does not run the composer. Without this, a client could
 * put any file part into a transcript: a remote URL the model provider would
 * fetch, a PDF or HTML page labelled as an image, or as many as fit in the
 * frame - all of it sent to the builder's model on their key.
 */
export function isAcceptableImagePart(part: { mediaType?: unknown; url?: unknown }): boolean {
  const { mediaType, url } = part;
  if (typeof mediaType !== "string" || typeof url !== "string") return false;
  if (!isAllowedUploadMediaType(mediaType)) return false;
  const prefix = `data:${mediaType};base64,`;
  if (!url.startsWith(prefix)) return false;
  const b64 = url.slice(prefix.length);
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  if (Math.floor((b64.length * 3) / 4) - padding > UPLOAD_MAX_ENCODED_BYTES) return false;
  let head: number[];
  try {
    head = [...atob(b64.slice(0, 16))].map((c) => c.charCodeAt(0));
  } catch {
    return false;
  }
  return MAGIC[mediaType as keyof typeof MAGIC](head);
}
