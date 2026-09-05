import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

// A card was `border border-border bg-card`, and in dark mode that border
// was the *only* thing separating it from the page - which is why a page of
// six cards read as one flat field.
//
// It is still a bordered rectangle. What it now has is a surface that is
// genuinely a step off the page (--card vs --page-bg, see globals.css) and,
// optionally, the hard offset shadow. No radius beyond the global 6px, no
// gradient, no colour.
export function Card({
  hover = false,
  // A card that should read as sitting *on* the page rather than in it,
  // without waiting for a hover to say so. The same signature shadow, just
  // not conditional on a pointer - which is the only way it ever showed up
  // on touch.
  raised = false,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & { hover?: boolean; raised?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-lg border border-border bg-card text-card-foreground",
        raised && !hover && "border-border-strong shadow-hard",
        hover && "card-hover-effect",
        className,
      )}
      {...props}
    />
  );
}
