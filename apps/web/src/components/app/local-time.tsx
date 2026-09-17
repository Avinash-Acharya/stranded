"use client";

import { useEffect, useState } from "react";
import { formatLocal, formatUtc, parseTimestamp, relativeTime, viewerTimeZone } from "@/lib/time";
import type { TimeStyle } from "@/lib/time";

// A TIMESTAMP, IN THE ZONE OF WHOEVER IS LOOKING AT IT (18 Sep 2026).
//
// WHY THIS IS A COMPONENT AND NOT A FUNCTION CALL. Every page that shows a
// time in this app is a `"use client"` component - and a client component is
// still rendered once on the Worker before it hydrates in the browser. The
// Worker's zone is UTC and its locale is not the reader's, so calling
// `toLocaleString()` during render produces one string on the server and a
// different one in the browser: a hydration mismatch that is invisible to
// anybody developing in UTC and breaks for every real user. `free-pro.ts`
// documents the same trap from the other direction and solves it by never
// computing a date at render time at all, which is available to a constant
// and not to a log.
//
// So the first render is deliberately NOT local. It prints the instant in UTC
// with "UTC" written on it, and swaps to the reader's own zone in a mount
// effect. The one frame in between is honest rather than merely quick: an
// unlabelled time that is five and a half hours out is the exact failure this
// component exists to stop, and it would be no better for lasting 16ms.
//
// `<time dateTime=...>` carries the machine-readable instant either way, so
// the markup says the right thing even in the frame where the text does not,
// and `suppressHydrationWarning` covers the swap itself.
//
// THE TITLE IS ALWAYS THE LONG FORM WITH THE ZONE NAMED. A table has room for
// "17 Sep, 13:53" and not for "GMT+5:30", but somebody comparing a run
// against a log from another system needs the offset, and a hover is where
// that belongs.

export function LocalTime({
  value,
  style = "datetime",
  /** Show "2h ago" instead of a clock, keeping the exact local time on hover.
   *  The right default for a feed - relative reads faster and needs no zone -
   *  and the reason the absolute form has to be one hover away rather than
   *  absent, which is what the customer's activity tables used to be. */
  relative = false,
  className,
}: {
  value: string | number | null | undefined;
  style?: TimeStyle;
  relative?: boolean;
  className?: string;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const ms = parseTimestamp(value);
  if (ms === null) {
    return <span className={className}>{relative ? "never" : "—"}</span>;
  }

  const iso = new Date(ms).toISOString();
  // Relative text is zone-free, so it is correct in the server frame too -
  // the only thing it needs is `Date.now()`, which is why it still waits for
  // the mount rather than rendering a distance measured on the Worker.
  const text = mounted
    ? relative
      ? relativeTime(ms)
      : (formatLocal(ms, style) ?? iso)
    : (formatUtc(ms) ?? iso);

  return (
    <time
      dateTime={iso}
      title={mounted ? `${formatLocal(ms, "full")} · ${viewerTimeZone()}` : iso}
      suppressHydrationWarning
      className={className}
    >
      {text}
    </time>
  );
}
