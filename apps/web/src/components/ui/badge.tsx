import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

// Still the outlined mono-uppercase rectangle it always was - not a pill.
// Two changes: the literal Tailwind colour pairs (`text-green-700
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
        "inline-flex items-center gap-1.5 rounded-xs border px-2 py-0.5",
        "font-mono text-[11px] font-bold uppercase tracking-widest",
        tones[tone],
        className,
      )}
      {...props}
    >
      {dot && <span aria-hidden className="h-1.5 w-1.5 shrink-0 bg-current" />}
      {children}
    </span>
  );
}
