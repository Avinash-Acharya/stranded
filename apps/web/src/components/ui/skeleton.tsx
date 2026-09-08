import { cn } from "@/lib/utils";

// A placeholder block, not a spinner or a word of text - every list/card
// page below used to show a bare "Loading…" <p>, which is both slower to
// parse (you have to read it) and gives no sense of what's about to appear
// or how much of it. Matches the system's own tokens (bg-muted, the global
// 2-6px radius scale) rather than inventing a new grey.
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-xs bg-muted", className)} />;
}

// A bordered, padded shell matching <Card className="p-6"> - the container
// almost every other skeleton below sits inside, so a page's loading state
// has the same card edges as its loaded one instead of a plain stack of
// grey bars floating with no border.
function SkeletonCard({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <div className={cn("rounded-lg border border-border bg-card p-6", className)}>{children}</div>;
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

// A grid of title+meta+badge cards - what /agents, Chat's agent picker, and
// any other "pick one of these cards" grid actually renders, so the loading
// state has the same columns instead of a single vertical list that
// reflows into a grid the instant data arrives.
export function SkeletonCardGrid({
  count = 3,
  columns = "sm:grid-cols-2 xl:grid-cols-3",
  className,
}: {
  count?: number;
  columns?: string;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-4", columns, className)} role="status" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i}>
          <Skeleton className="mb-2 h-5 w-2/3" />
          <Skeleton className="mb-3 h-3 w-1/3" />
          <Skeleton className="h-3 w-1/2" />
        </SkeletonCard>
      ))}
    </div>
  );
}

// One bordered card, divided into rows - Memory's fact list and Org's member
// list are both a single <Card><ul className="divide-y"> today, not a stack
// of separate cards, so their skeleton shouldn't be either.
export function SkeletonRows({ count = 3, className }: { count?: number; className?: string }) {
  return (
    <div
      className={cn("divide-y divide-border rounded-lg border border-border bg-card", className)}
      role="status"
      aria-label="Loading"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 px-6 py-4">
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-5 w-16" />
        </div>
      ))}
    </div>
  );
}

// A wide entry card: a short meta/badge line, then a couple of longer body
// lines - Activity's run log, Approvals' request cards, and similar
// "one event per card" lists that are visually denser than the plain
// title+subtitle shape SkeletonList covers.
export function SkeletonEntries({ count = 3, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("space-y-3", className)} role="status" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i}>
          <Skeleton className="mb-3 h-3 w-1/3" />
          <Skeleton className="mb-2 h-3 w-full" />
          <Skeleton className="h-3 w-2/3" />
        </SkeletonCard>
      ))}
    </div>
  );
}

// Overview's three-cell stat rail (Agents / Scheduled tasks / Running now) -
// same border-2 strip, same icon-chip-plus-two-lines cell shape.
export function SkeletonStatRail() {
  return (
    <div
      className="mb-8 grid grid-cols-1 divide-y divide-border border-2 border-foreground sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:border"
      role="status"
      aria-label="Loading"
    >
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 bg-card px-6 py-5">
          <Skeleton className="h-8 w-8 shrink-0" />
          <div className="min-w-0 flex-1">
            <Skeleton className="mb-2 h-2.5 w-16" />
            <Skeleton className="h-7 w-10" />
          </div>
        </div>
      ))}
    </div>
  );
}

// The fleet graph's own column shape (Team -> Agents -> tools/vendors), at
// rest rather than fully diagrammed - two columns of cards is enough to read
// as "a graph is about to render here", without reproducing the SVG edges
// for a state that's gone within a second.
export function SkeletonFleetGraph() {
  return (
    <div className="flex items-start gap-8" role="status" aria-label="Loading">
      <SkeletonCard className="w-56 shrink-0 shadow-[4px_4px_0px_0px_var(--color-border)]">
        <div className="mb-3 flex items-center gap-3">
          <Skeleton className="h-8 w-8 shrink-0" />
          <Skeleton className="h-4 w-2/3" />
        </div>
        <Skeleton className="h-3 w-1/2" />
      </SkeletonCard>
      <div className="flex w-64 shrink-0 flex-col gap-6">
        {Array.from({ length: 2 }).map((_, i) => (
          <SkeletonCard key={i}>
            <div className="mb-2 flex items-center gap-3">
              <Skeleton className="h-8 w-8 shrink-0" />
              <Skeleton className="h-4 w-2/3" />
            </div>
            <Skeleton className="h-3 w-1/3" />
          </SkeletonCard>
        ))}
      </div>
    </div>
  );
}
