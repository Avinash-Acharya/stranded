import { cn } from "@/lib/utils";

// A placeholder block, not a spinner or a word of text - every list/card
// page below used to show a bare "Loading…" <p>, which is both slower to
// parse (you have to read it) and gives no sense of what's about to appear
// or how much of it. Matches the system's own tokens (bg-muted, the global
// 2-6px radius scale) rather than inventing a new grey.
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-xs bg-muted", className)} />;
}

// The shape most list pages actually load into: a stack of Card-sized rows,
// each with a short label bar and a longer content bar. Covers Approvals,
// Connections' provider lists, and the agents list without every page
// hand-rolling its own two-bar-in-a-box markup.
export function SkeletonList({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-4", className)} role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="rounded-lg border border-border bg-card p-6">
          <Skeleton className="mb-3 h-3 w-1/4" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}

// A handful of bare bars for spots that only ever held one line of "Loading…"
// text and have no card around them (a form field, a page's plain-text
// section).
export function SkeletonLines({ lines = 2, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn("space-y-2", className)} role="status" aria-label="Loading">
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className={cn("h-3", i === lines - 1 ? "w-1/2" : "w-full")} />
      ))}
    </div>
  );
}
