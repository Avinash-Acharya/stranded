"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// The `?` affordance (Sep 2026).
//
// Asked for directly: "if too much text or want to provide more info than the
// crucial ones for proceeding add a '?' so that the users can hover and see
// more details." That is a real editing rule, not a widget request — the point
// is that the visible copy shrinks to *only* what someone needs to take the
// next step, and everything that is merely useful moves in here.
//
// So the test before writing one: if a person cannot proceed without this
// sentence, it is not a hint, it belongs on the page. If they can, it goes in
// here and the page gets shorter.
//
// Hover is not the only way in, deliberately. It opens on focus and on click
// too, because hover does not exist on a touchscreen and is not reachable from
// a keyboard — a `?` that only answers a mouse is decoration for everyone else.
export function InfoHint({
  children,
  label = "More information",
  align = "start",
  className,
}: {
  children: ReactNode;
  /** Screen-reader name. Say what it explains, not "help". */
  label?: string;
  align?: "start" | "end";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrapRef = useRef<HTMLSpanElement>(null);

  // Click-outside and Escape. A hint that can only be closed by finding the
  // trigger again is worse than no hint on a small screen, where the panel can
  // easily cover what it is describing.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span
      ref={wrapRef}
      className={cn("relative inline-flex align-middle", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className={cn(
          "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
          "border-border-strong text-[10px] font-bold leading-none text-muted-foreground",
          "transition-colors hover:border-accent hover:text-accent",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        )}
      >
        ?
      </button>

      {open && (
        <span
          id={id}
          role="tooltip"
          className={cn(
            "absolute bottom-full z-50 mb-2 w-64 rounded-lg border border-border-strong",
            "bg-elevated p-3 text-[13px] font-normal leading-relaxed text-foreground shadow-hard",
            // normal-case/tracking-normal: these sit inside mono uppercase
            // letterspaced labels constantly, and inheriting that turns a
            // sentence of explanation into an unreadable ransom note.
            "normal-case tracking-normal",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          {children}
        </span>
      )}
    </span>
  );
}
