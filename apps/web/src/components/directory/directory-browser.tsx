"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { AgentCard, type AgentCardData } from "./agent-card";

// BROWSING THE DIRECTORY: a search box, a category rail, a grid.
//
// ALL OF IT CLIENT-SIDE, and that is a decision about size rather than
// laziness. The whole directory is one D1 read capped at sixty rows, so
// narrowing it is an array filter - a round trip per keystroke would be
// slower, and a `?q=` in the URL would make every search a cache miss on a
// page whose entire value is being fast to skim.
//
// IT STILL WORKS WITH JAVASCRIPT OFF, which is the directory's own craft rule
// ("no content hidden behind motion - every word is on screen with JS off").
// The initial state is the empty query and "all", so the server renders the
// complete grid; the controls only ever take things away from something that
// already rendered.

export type DirectoryEntry = AgentCardData & { category: string | null };

const ALL = "__all__";
/** Where an agent whose builder left the category blank is counted. */
const UNCATEGORISED = "Uncategorised";

export function DirectoryBrowser({ listings }: { listings: DirectoryEntry[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL);

  // Most-populated first. Alphabetical would put a category with one agent in
  // it above the one holding half the directory, which is the wrong first
  // thing to offer somebody who does not yet know what is here.
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const listing of listings) {
      const key = listing.category?.trim() || UNCATEGORISED;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [listings]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return listings.filter((listing) => {
      if (category !== ALL && (listing.category?.trim() || UNCATEGORISED) !== category) {
        return false;
      }
      if (!needle) return true;
      // Everything a reader can see on the tile, plus the category and the
      // URL slug. Searching for a word that is visible and getting nothing
      // back is the one result a search box may never give.
      return [
        listing.displayName,
        listing.operatorName,
        listing.summary,
        listing.purpose,
        listing.category,
        listing.agentName,
      ]
        .filter((field): field is string => Boolean(field))
        .some((field) => field.toLowerCase().includes(needle));
    });
  }, [listings, query, category]);

  // One category is not a filter, it is a label - offering it as a choice
  // that can only ever return everything is a control that does nothing.
  const showCategories = categories.length > 1;

  return (
    <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[180px_minmax(0,1fr)]">
      <aside className="hidden lg:block">
        <div className="sticky top-8 space-y-6">
          {showCategories && (
            <div>
              <p className="border-b border-border pb-2 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
                Category
              </p>
              <div className="mt-3 flex flex-col items-start gap-0.5">
                <RailButton
                  active={category === ALL}
                  count={listings.length}
                  onClick={() => setCategory(ALL)}
                >
                  All agents
                </RailButton>
                {categories.map((entry) => (
                  <RailButton
                    key={entry.name}
                    active={category === entry.name}
                    count={entry.count}
                    onClick={() => setCategory(entry.name)}
                  >
                    {entry.name}
                  </RailButton>
                ))}
              </div>
            </div>
          )}
          <ListYours />
        </div>
      </aside>

      <div>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-medium tracking-tight">Browse agents</h2>
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search agents"
              aria-label="Search agents"
              // Sans, against the primitive's default. What gets typed here
              // is a word, not a token - mono is for ids and numbers.
              className="py-1.5 pl-9 font-sans text-[13px]"
            />
          </div>
        </div>

        {showCategories && (
          <div className="mb-5 flex flex-wrap gap-2 lg:hidden">
            <ChipButton active={category === ALL} onClick={() => setCategory(ALL)}>
              All
            </ChipButton>
            {categories.map((entry) => (
              <ChipButton
                key={entry.name}
                active={category === entry.name}
                onClick={() => setCategory(entry.name)}
              >
                {entry.name}
              </ChipButton>
            ))}
          </div>
        )}

        {filtered.length === 0 ? (
          <p className="rounded-lg border border-border bg-card px-5 py-8 text-center text-[13px] leading-relaxed text-muted-foreground">
            Nothing here matches that. The directory is small enough that this
            happens easily &mdash;{" "}
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setCategory(ALL);
              }}
              className="underline underline-offset-2 hover:text-foreground"
            >
              show everything
            </button>
            .
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((listing) => (
              <AgentCard key={`${listing.teamSlug}/${listing.agentName}`} listing={listing} />
            ))}
          </div>
        )}

        <div className="mt-8 lg:hidden">
          <ListYours />
        </div>
      </div>
    </div>
  );
}

function RailButton({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean;
  count: number;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex w-full items-baseline justify-between gap-2 rounded-xs px-1.5 py-1 text-left text-[13px] transition-colors",
        active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <span className={cn("truncate", active && "font-medium")}>{children}</span>
      <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{count}</span>
    </button>
  );
}

function ChipButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-md border px-2.5 py-1 text-[12px] transition-colors",
        active
          ? "border-foreground bg-foreground text-background"
          : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

// The reference for this page puts "submit your plugin" in the filter rail,
// and it belongs there for the same reason it belongs here: the visitor most
// likely to read a directory of agents closely is somebody deciding whether
// to put one in it.
function ListYours() {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="text-[13px] font-medium">List your own agent</p>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
        Build it here, write the listing, press publish. No application, no review queue.
      </p>
      <Link
        href="/signup"
        className="mt-3 inline-block font-mono text-[11px] uppercase tracking-widest text-foreground underline underline-offset-4 hover:text-muted-foreground"
      >
        Start building
      </Link>
    </div>
  );
}
