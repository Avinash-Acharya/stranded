import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

// A card was `border border-border bg-card`, and in dark mode that border
// was the *only* thing separating it from the page - which is why a page of
// six cards read as one flat field.
//
// It is still a bordered rectangle. What it now has is a surface that is
// genuinely a step off the page (--card vs --page-bg, see globals.css) and a
// 1px lift under it. No gradient and no colour.
//
// THE OFFSET SLAB LEFT THE APP on 19 Sep 2026 and stayed on the landing page
// (globals.css's header note). A 3px black bar down two edges is a signature
// at hero scale and a smudge at the scale a settings page stacks six cards,
// and it was the only elevation the app had - so `raised` now means the soft
// pop, and `hover` lifts from one step to the next instead of sliding the
// card three pixels sideways.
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
        "rounded-lg border border-border bg-card text-card-foreground shadow-raise",
        raised && !hover && "shadow-pop",
        hover && "card-hover-effect",
        className,
      )}
      {...props}
    />
  );
}
