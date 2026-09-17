// A PUBLISHED DEMO IS A RECORDING, NOT A SCREENSHOT (17 Sep 2026).
//
// A listing page has to answer "what does it actually say back" before anybody
// will try an agent, and the cheapest way to answer it would be a textarea:
// let the builder write both halves of a conversation and render it in speech
// bubbles. That is the version this deliberately does not build. A written
// demo is a mockup of a product, and the whole argument of a marketplace of
// agents is that these things WORK - so the only transcript that may be
// published is one this agent really produced, in the shape a customer really
// meets it: from the builder's own END-USER instance of their own agent, with
// whatever accounts they ask their customers to connect actually connected.
//
// Which means the builder cannot ship a listing without having walked their
// own customer onboarding at least once. That is the point, not a side effect.
//
// This module is the agent-side half: turning the Session's stored messages
// into the flat, text-only turns a listing can hold. The selection half lives
// in apps/web (`lib/listing-demo.ts`), next to the route that writes the row -
// and the SERVER does the slicing from ids, never the browser, so a demo's
// text can only ever be text this agent wrote.

/** One published turn. Text only: no tool calls, no reasoning, no attachments
 *  - a listing shows what was said, and everything else on a message is either
 *  operational detail a stranger cannot read or a way to leak how the agent is
 *  built. */
export type TranscriptTurn = {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** ISO, or null where the Session stored no timestamp. */
  createdAt: string | null;
};

/** How far back the picker may look. Bounded because this crosses a service
 *  binding as JSON, and because a picker over a thousand turns is not a picker. */
export const MAX_TRANSCRIPT_TURNS = 40;

/** Per-turn cap. A demo is an illustration; a 40KB wall of output is a reason
 *  to leave the page. Truncation is visible (see the ellipsis) rather than
 *  silent, so nobody publishes half an answer thinking it was the whole one. */
export const MAX_TURN_CHARS = 2_000;

type MessageLike = {
  id?: string;
  role?: string;
  parts?: readonly { type?: string; text?: string }[];
  createdAt?: Date | string | number | null;
};

/**
 * The last `limit` user/assistant turns of a stored conversation, flattened.
 *
 * Everything that is not a plain text part is dropped rather than summarized.
 * A tool call is not a sentence, and rendering "called search_knowledge" in a
 * listing tells a stranger nothing while telling a competitor how the agent is
 * wired.
 */
export function transcriptTurns(
  messages: readonly MessageLike[],
  limit: number = MAX_TRANSCRIPT_TURNS,
): TranscriptTurn[] {
  const turns: TranscriptTurn[] = [];
  for (const message of messages) {
    const role = message.role === "user" ? "user" : message.role === "assistant" ? "assistant" : null;
    if (!role || !message.id) continue;
    const text = (message.parts ?? [])
      .filter((part) => part?.type === "text" && typeof part.text === "string")
      .map((part) => part.text!.trim())
      .filter(Boolean)
      .join("\n\n")
      .trim();
    // An assistant message whose only parts were tool calls has nothing to
    // show. Kept out rather than rendered as an empty bubble, which would read
    // as the agent having said nothing when in fact it was working.
    if (!text) continue;
    turns.push({
      id: message.id,
      role,
      text: text.length > MAX_TURN_CHARS ? `${text.slice(0, MAX_TURN_CHARS).trimEnd()}…` : text,
      createdAt: toIso(message.createdAt),
    });
  }
  // The TAIL, not the head: the most recent conversation is the one a builder
  // just had on purpose to record a demo.
  return turns.slice(-Math.max(0, limit));
}

function toIso(value: Date | string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
