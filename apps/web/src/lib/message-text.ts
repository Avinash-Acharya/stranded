/**
 * One message's words, from its text parts.
 *
 * A PARAGRAPH BREAK BETWEEN PARTS, never nothing (30 Sep 2026). The AI SDK
 * opens a new text part at every `text-start`, and a turn that talks, calls a
 * tool and talks again has one per step. Joined with "" they ran together -
 * "Let me check that.Here is what I found" - which read as the first step
 * being cut off or the second being glued to it. Empty parts are skipped so a
 * step that said nothing adds no gap.
 */
export function joinTextParts(texts: readonly (string | undefined)[]): string {
  return texts.filter((t): t is string => Boolean(t && t.trim())).join("\n\n");
}
