"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type TocItem = { id: string; label: string };

// A jump-to nav for pages with more sections than fit on one screen (an
// agent's own edit page runs to eight cards - settings, tasks, three
// triggers, vendor connections, prompt footprint). Sticks under the mobile
// top bar (49px - see AppShell's own fixed header) or the true top on
// desktop, where there is no such bar inside <main>. Section order here has
// to match the `id`s the page itself renders (scroll-mt-* on each one so a
// jump doesn't land a heading directly under this strip).
export function PageToc({ items }: { items: TocItem[] }) {
  const [activeId, setActiveId] = useState(items[0]?.id ?? "");
  const idsKey = items.map((i) => i.id).join(",");

  useEffect(() => {
    const targets = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el !== null);
    if (targets.length === 0) return;
    // Counts a section "current" once it's within the top 30% of the
    // viewport, rather than waiting for it to be fully in view - the same
    // "trigger a bit early" idea activity/page.tsx's own sentinel uses,
    // applied to picking the active tab instead of loading more rows.
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible.length > 0) {
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: "-96px 0px -70% 0px", threshold: 0 },
    );
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  if (items.length < 2) return null;

  return (
    <nav
      aria-label="Section navigation"
      className="sticky top-[49px] z-10 -mx-1 mb-6 flex gap-1 overflow-x-auto border-b border-border bg-[var(--page-bg)]/95 px-1 py-2 backdrop-blur md:top-0"
    >
      {items.map((item) => (
        <a
          key={item.id}
          href={`#${item.id}`}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-xs px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-widest transition-colors",
            activeId === item.id
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}
