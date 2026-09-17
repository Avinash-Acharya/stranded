// THE SELECTION HALF OF A PUBLISHED DEMO (17 Sep 2026) - see apps/agent's
// `listing-demo.ts` for why a demo is a recording rather than something a
// builder types.
//
// THE BROWSER SENDS IDS, NEVER TEXT. That is the whole design. The publish
// route reads the transcript itself, from the builder's own end-user instance
// of their own agent, and then asks this module which of those turns were
// picked. A demo's words can therefore only ever be words the agent really
// said - no validation of submitted prose could give that guarantee, because
// prose that looks real and prose that is real are indistinguishable once it
// has arrived.

export type TranscriptTurn = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string | null;
};

/** A listing is a taste, not an archive. Past about this many turns a reader
 *  stops reading, and a long demo starts to substitute for trying the thing. */
export const MAX_DEMO_TURNS = 12;

/** One question and one answer is the smallest thing that shows anything. */
export const MIN_DEMO_TURNS = 2;

export type DemoSelection =
  | { ok: true; turns: TranscriptTurn[] }
  | { ok: false; error: string };

/**
 * The picked turns, in transcript order, or why the pick is not publishable.
 *
 * Order comes from the TRANSCRIPT, never from the order ids arrived in: a
 * conversation reordered by whoever built the request body would be a
 * fabricated one assembled entirely out of real sentences, which is the exact
 * hole the ids-not-text rule exists to close.
 */
export function selectDemoTurns(
  transcript: readonly TranscriptTurn[],
  ids: readonly string[],
): DemoSelection {
  const wanted = new Set(ids);
  const picked = transcript.filter((turn) => wanted.has(turn.id));

  if (picked.length === 0) {
    return {
      ok: false,
      error:
        "None of those messages are in this agent's conversation any more. Reload and pick again.",
    };
  }
  if (picked.length < MIN_DEMO_TURNS) {
    return { ok: false, error: "Pick at least one question and the answer it got." };
  }
  if (picked.length > MAX_DEMO_TURNS) {
    return { ok: false, error: `A demo can show at most ${MAX_DEMO_TURNS} messages.` };
  }
  // Opening on an answer reads as a fragment somebody cropped, which is the
  // impression a demo can least afford to give.
  if (picked[0]!.role !== "user") {
    return { ok: false, error: "Start the demo with something you asked it." };
  }
  if (!picked.some((turn) => turn.role === "assistant")) {
    return { ok: false, error: "A demo has to include at least one of the agent's answers." };
  }
  return { ok: true, turns: picked };
}

/** Stored as JSON in one column; parsed back defensively, because the column
 *  outlives any one shape of this type and a listing page must never be the
 *  thing that 500s over a demo it cannot read. */
export function parseDemo(json: string | null): TranscriptTurn[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (turn): turn is TranscriptTurn =>
        typeof turn === "object" &&
        turn !== null &&
        typeof (turn as TranscriptTurn).id === "string" &&
        typeof (turn as TranscriptTurn).text === "string" &&
        ((turn as TranscriptTurn).role === "user" || (turn as TranscriptTurn).role === "assistant"),
    );
  } catch {
    return [];
  }
}
