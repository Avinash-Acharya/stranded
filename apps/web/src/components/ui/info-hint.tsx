"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

// The `?` affordance (Sep 2026).
//
// Asked for directly: "if too much text or want to provide more info than the
// crucial ones for proceeding add a '?' so that the users can hover and see
// more details." That is an editing rule, not a widget request — the visible
// copy shrinks to only what someone needs to take the next step, and
// everything merely useful moves in here.
//
// The test before writing one: if a person cannot proceed without this
// sentence, it is not a hint and it belongs on the page. If they can, it goes
// in here and the page gets shorter.
//
// Hover is not the only way in, deliberately. It opens on focus and on click
// too, because hover does not exist on a touchscreen and is not reachable from
// a keyboard — a `?` that only answers a mouse is decoration for everyone else.

const PANEL_WIDTH = 272;
const GAP = 8;
const EDGE = 8;

export function InfoHint({
  children,
  label = "More information",
  className,
}: {
  children: ReactNode;
  /** Screen-reader name. Say what it explains, not "help". */
  label?: string;
  className?: string;
  /**
   * @deprecated Alignment is computed from where the trigger actually sits now.
   *   Kept so existing call sites keep compiling; it is ignored.
   */
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);

  useEffect(() => setMounted(true), []);

  // The panel is portalled to <body> and positioned from the trigger's own
  // rect. It used to be an absolutely-positioned child, which meant any
  // ancestor with `overflow-hidden` cropped it — reported against the
  // "three ways to connect" card, whose rounded corners need exactly that.
  // Clipping is not a property of this component's markup, it is a property of
  // wherever somebody drops it, so the fix has to be to leave the subtree
  // rather than to police every ancestor.
  const place = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const r = trigger.getBoundingClientRect();
    const height = panelRef.current?.offsetHeight ?? 0;

    // Above by default; below when there isn't room, which is what happens to
    // a hint near the top of a dialog or the first row of a card.
    const above = r.top - GAP - height;
    const top = above >= EDGE ? above : r.bottom + GAP;

    // Centred on the trigger, then clamped so a `?` in the last column of a
    // grid doesn't push the panel off the right edge.
    const centred = r.left + r.width / 2 - PANEL_WIDTH / 2;
    const left = Math.min(
      Math.max(centred, EDGE),
      Math.max(EDGE, window.innerWidth - PANEL_WIDTH - EDGE),
    );

    setPos({ top, left });
  }, []);

  // Layout effect so the first paint is already in the right place — a
  // measure-then-move in a plain effect shows one frame in the wrong spot.
  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!triggerRef.current?.contains(t) && !panelRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    // Fixed positioning is measured once, so anything that moves the trigger
    // invalidates it. Re-place rather than close: closing on scroll makes a
    // hint unreadable on a touch device, where reading and scrolling are the
    // same gesture. Capture, so it fires for scrollable ancestors too.
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  return (
    <span
      className={cn("relative inline-flex align-middle", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        ref={triggerRef}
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

      {mounted &&
        open &&
        createPortal(
          <span
            ref={panelRef}
            id={id}
            role="tooltip"
            // Kept mouse-interactive so a long hint can be read without the
            // pointer crossing a dead gap and dismissing it.
            onMouseEnter={() => setOpen(true)}
            onMouseLeave={() => setOpen(false)}
            style={{
              top: pos?.top ?? -9999,
              left: pos?.left ?? -9999,
              width: PANEL_WIDTH,
              // Hidden until measured, so it never flashes at the fallback
              // offscreen coordinates above.
              visibility: pos ? "visible" : "hidden",
            }}
            className={cn(
              "fixed z-[100] rounded-lg border border-border-strong bg-elevated p-3",
              "text-[13px] font-normal leading-relaxed text-foreground shadow-hard",
              // These sit inside mono uppercase letterspaced labels constantly,
              // and inheriting that turns a sentence into a ransom note.
              "normal-case tracking-normal",
            )}
          >
            {children}
          </span>,
          document.body,
        )}
    </span>
  );
}
