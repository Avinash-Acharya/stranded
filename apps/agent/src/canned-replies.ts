/**
 * Keep the platform's own refusals out of what the model reads (23 Sep 2026).
 *
 * "This agent is paused: ... out of Stranded credit" is written by a mock
 * model, but Think persists it like any other reply. On the next admitted
 * turn a small model (gpt-oss-20b, reported) read three of them in its
 * history and answered "hmmm" with a fourth - word for word, on a team that
 * had $45. The transcript still shows them; the model just never sees them.
 */
type LooseMessage = { role: string; content: unknown };

function textOf(content: unknown): string | null {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return null;
  const parts = content as Array<{ type?: unknown; text?: unknown }>;
  if (!parts.every((p) => p?.type === "text" && typeof p.text === "string")) return null;
  return parts.map((p) => p.text).join("");
}

/** The same array (by reference) when nothing was dropped. */
export function dropCannedReplies<T extends LooseMessage>(
  messages: readonly T[],
  canned: ReadonlySet<string>,
): readonly T[] {
  const kept = messages.filter((m) => {
    if (m.role !== "assistant") return true;
    const text = textOf(m.content);
    return text === null || !canned.has(text.trim());
  });
  return kept.length === messages.length ? messages : kept;
}
