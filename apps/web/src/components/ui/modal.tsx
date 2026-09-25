"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A plain overlay dialog in the app's own idiom - a hairline card on the
 * `shadow-pop` lift, sentence-case title, no animation library. It wore the
 * landing page's hard border, offset slab and uppercase title until
 * 25 Sep 2026, six days after the rest of the app took them off.
 *
 * Deliberately not a `<dialog>` element and not a headless-ui dependency:
 * this app has no dialog anywhere else, and the two things a dialog has to
 * get right - Escape closes it, and the page behind it does not scroll - are
 * six lines each. `<dialog showModal()>` would bring the top layer and its
 * own backdrop pseudo-element, which the mix-blend and fixed-position chrome
 * elsewhere in this app do not need to start interacting with.
 *
 * What this intentionally does NOT do is trap focus. Doing that properly
 * (sentinels, restoring focus, inert-ing the rest of the page) is more than
 * one call site justifies; what it does instead is move focus onto the panel
 * when it opens and return it to the trigger when it closes, so keyboard
 * users land in the right place even though they can tab past the end.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const returnFocusTo = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    returnFocusTo.current = document.activeElement;
    panelRef.current?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);

    // Restored to whatever it was, not hardcoded back to "" - the app shell
    // is fixed-position and something else may legitimately own this.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      const target = returnFocusTo.current;
      if (target instanceof HTMLElement) target.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:p-8"
      // Only a click that both starts and ends on the backdrop closes it -
      // otherwise a text selection begun inside the panel and released
      // outside it would dismiss the dialog mid-drag.
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          "relative my-auto w-full max-w-2xl rounded-lg border border-border bg-card shadow-pop outline-none",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 px-5 pb-1 pt-5">
          <div>
            <h2 className="text-[18px] font-semibold tracking-tight">{title}</h2>
            {description && (
              <p className="mt-1.5 text-[14px] leading-relaxed text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1.5 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-5">{children}</div>
      </div>
    </div>
  );
}
