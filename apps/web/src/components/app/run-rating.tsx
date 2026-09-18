"use client";

import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { rateMyRun } from "@/lib/my-agents-client";
import { cn } from "@/lib/utils";

// WAS IT ANY GOOD? (18 Sep 2026)
//
// The one thing in this product nobody can be made to produce, and the one
// pivot doc §13 calls the asset that compounds: "which agents succeed, at
// what cost, for which requests. Listings are copyable; a year of knowing
// agent A beats agent B on contract review is not."
//
// Everything else already recorded about a run says what HAPPENED - it
// finished, it took four seconds, it cost nine hundred tokens. A confidently
// wrong answer records identically to a perfect one. This is the only column
// that can tell them apart, and only the person who asked can fill it in.
//
// TWO BUTTONS, NOT FIVE STARS. A crude signal people actually give beats a
// precise one they skip; §13 asks for exactly this ("even crudely"). Pressing
// the same thumb again clears it, so a misclick is undoable - an opinion
// somebody cannot retract is one they hesitate to give, and hesitation is
// fatal to a signal that is already voluntary.
//
// NO COMMENT BOX, EVER. Free text here would put a customer's own words into
// a team-scoped table - the exact thing `activity_log` had to be surgically
// emptied of (15 Sep 2026), breaking the same /privacy promise the same way.
// If a reason is ever wanted it has to be a fixed list of categories.
//
// OPTIMISTIC, AND REVERTED ON FAILURE. A thumb that stays lit while the
// server rejected it is a lie about a record the marketplace will later be
// ranked on.

export function RunRating({
  team,
  runId,
  rating,
  className,
}: {
  team: string;
  runId: string;
  rating: number | null;
  className?: string;
}) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState<number | null>(rating);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function press(next: 1 | -1) {
    // Pressing the lit thumb again is "actually, never mind".
    const target = value === next ? null : next;
    const previous = value;
    setValue(target);
    setSaving(true);
    setFailed(false);
    try {
      await rateMyRun(team, runId, target);
      // Only the lists that show ratings need re-reading, and only after a
      // confirmed write - an invalidate on failure would flicker the row
      // back through the wrong value on its way to the right one.
      void queryClient.invalidateQueries({ queryKey: ["my-runs"] });
    } catch {
      setValue(previous);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <button
        type="button"
        onClick={() => press(1)}
        disabled={saving}
        aria-pressed={value === 1}
        aria-label={value === 1 ? "Rated good — press to clear" : "This was useful"}
        title="This was useful"
        className={cn(
          "rounded-xs p-1 transition-colors hover:bg-muted disabled:opacity-50",
          value === 1 ? "text-ok" : "text-muted-foreground",
        )}
      >
        <ThumbsUp className="h-3.5 w-3.5" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => press(-1)}
        disabled={saving}
        aria-pressed={value === -1}
        aria-label={value === -1 ? "Rated poor — press to clear" : "This was not useful"}
        title="This was not useful"
        className={cn(
          "rounded-xs p-1 transition-colors hover:bg-muted disabled:opacity-50",
          value === -1 ? "text-err" : "text-muted-foreground",
        )}
      >
        <ThumbsDown className="h-3.5 w-3.5" aria-hidden />
      </button>
      {/* Said in words rather than only by the thumb springing back, which
          on its own reads as the control being broken. */}
      {failed && (
        <span role="alert" className="font-mono text-[10px] text-err">
          not saved
        </span>
      )}
    </span>
  );
}
