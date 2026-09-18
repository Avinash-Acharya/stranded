import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

// A pill since 19 Sep 2026, and no longer shouted. It was an outlined
// mono-uppercase rectangle, which at 11px with 0.1em of tracking took twice
// the width of the word it carried and read as a stamp rather than as a
// status. The tone tokens below are unchanged - this is type and shape only.
//
// Earlier, and still true: the literal Tailwind colour pairs (`text-green-700
// dark:text-green-400`) are gone in favour of the status tokens, so a tone
// means the same thing everywhere and dark mode is tuned in one place; and
// the tone now carries a faint fill behind it, which is what makes a badge
// register as a status at a glance rather than as a tiny button.
type Tone = "ok" | "wait" | "err" | "info" | "neutral";

const tones: Record<Tone, string> = {
  ok: "border-ok-line bg-ok-soft text-ok",
  wait: "border-warn-line bg-warn-soft text-warn",
  err: "border-err-line bg-err-soft text-err",
  info: "border-accent-line bg-accent-soft text-accent",
  neutral: "border-border-strong bg-muted text-foreground",
};

export function Badge({
  tone = "neutral",
  // A dot, in the tone's own colour, for the badges that report live state
  // (running / live / failed) as opposed to labelling a thing (Primary,
  // Archived). Off by default so nothing changes where it was not wanted.
  dot = false,
  className,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: Tone; dot?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5",
        "text-[11px] font-semibold",
        tones[tone],
        className,
      )}
      {...props}
    >
      {dot && <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />}
      {children}
    </span>
  );
}
