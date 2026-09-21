"use client";

import type { ReactNode } from "react";
import {
  Activity,
  Bot,
  Brain,
  KeyRound,
  Lock,
  MessageSquare,
  MoonStar,
  Plug,
  ShieldCheck,
  Terminal,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Mark, Reveal } from "./HarmonyComponents";

const ACCENT = "var(--accent)";

// Every piece of art closes on one accent line. It is the only hue in the
// grid, it always says the thing the tile could be doubted on, and it gives
// the five art tiles a common bottom edge so a row of them lines up.
function ArtNote({ children }: { children: ReactNode }) {
  return (
    <p
      className="mt-2.5 font-mono text-[10px] uppercase leading-relaxed tracking-[0.1em]"
      style={{ color: ACCENT }}
    >
      {children}
    </p>
  );
}

// This section replaced a scroll-jacked stack of four full-screen cards that
// showed one feature at a time across 240vh of scroll. That was the worst
// thing on the page for the visitor this product is sold to: a feature deck
// you cannot skim is a feature deck nobody reads, and the product has eleven
// capabilities rather than four. The rule this section is built on is that
// the whole capability set is legible at a glance, with no motion standing
// between the reader and the list.
//
// Every tile is a glyph, a title of two to four words, and one sentence. If a
// tile ever needs a paragraph, the tile is wrong, not the limit.

/* -------------------------------------------------------------------- art */

// Art earns its place by saying what the sentence beside it cannot. These
// three show a shape the copy can only assert: what a stored fact looks like,
// what "after you close the terminal" looks like on a clock, and that the
// provider list is not ours to curate.

function MemoryArt() {
  const facts: [string, string][] = [
    ["Refunds over $500 need Dana’s sign-off", "dana · 12 aug · agent: support"],
    ["Staging DB is read-only since the migration", "priya · 03 sep · agent: migrations"],
    ["Ship notes go in the release thread, not email", "sam · 06 sep · agent: releases"],
  ];

  return (
    <div>
      <div className="overflow-hidden rounded-lg border border-ink/15 bg-[var(--page-bg)]">
        {facts.map(([fact, who]) => (
          <div key={who} className="border-b border-ink/15 px-3 py-2.5 last:border-b-0 md:px-4">
            <p className="text-[13px] font-light leading-snug text-ink">{fact}</p>
            <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.1em] text-ink/40">
              {who}
            </p>
          </div>
        ))}
      </div>

      <ArtNote>+ four write rules keep it from filling up with noise</ArtNote>
    </div>
  );
}

function RunningArt() {
  const lines: [string, string, boolean][] = [
    ["09:12", "handed off · agent “migrations”", false],
    ["09:12", "you closed the terminal", true],
    ["09:27", "waiting on the staging snapshot", false],
    ["09:41", "still running · 29 min in", false],
    ["09:53", "done · 2 warnings, reported back", false],
  ];

  return (
    <div>
      <div className="rounded-lg border border-ink/15 bg-band p-3 font-mono text-[11px] leading-relaxed text-band-foreground md:p-4">
        {lines.map(([time, what, struck]) => (
          <p key={what} className="mb-1.5 flex gap-3 last:mb-0">
            <span className="shrink-0 text-band-foreground/35">{time}</span>
            <span className={struck ? "text-band-foreground/45 line-through" : ""}>{what}</span>
          </p>
        ))}
      </div>

      <ArtNote>+ nothing to keep open · nothing to babysit</ArtNote>
    </div>
  );
}

// Providers, never model names: a card naming a specific model id is stale the
// week after it ships, and the point of the card is that the list is not ours.
function KeyValueArt({ rows, note }: { rows: [string, string][]; note: string }) {
  return (
    <div>
      <div className="overflow-hidden rounded-lg border border-ink/15 bg-[var(--page-bg)]">
        {rows.map(([k, v]) => (
          <div
            key={k}
            className="flex items-baseline justify-between gap-3 border-b border-ink/15 px-3 py-2.5 font-mono text-[11px] last:border-b-0 md:px-4"
          >
            <span className="font-bold uppercase tracking-[0.1em]">{k}</span>
            <span className="text-right text-ink/45">{v}</span>
          </div>
        ))}
      </div>

      <ArtNote>{note}</ArtNote>
    </div>
  );
}

function HandoffArt() {
  const lines: [string, string, boolean][] = [
    ["you › claude code", "port billing off the old schema", false],
    ["claude code › stranded", "run the dry-run", false],
    ["stranded", "queued · close the terminal", true],
    ["stranded › claude code", "clean. 2 warnings.", false],
  ];

  return (
    <div>
      <div className="rounded-lg border border-ink/15 bg-band p-3 font-mono text-[11px] leading-relaxed text-band-foreground md:p-4">
        {lines.map(([from, what, dim]) => (
          <p key={what} className="mb-1.5 last:mb-0">
            <span className="text-band-foreground/40">{from}: </span>
            <span className={dim ? "text-band-foreground/55" : ""}>{what}</span>
          </p>
        ))}
      </div>

      <ArtNote>+ one url · no agent to build first</ArtNote>
    </div>
  );
}

/* ------------------------------------------------------------------ tiles */

interface Tile {
  icon: LucideIcon;
  title: string;
  /** ReactNode, not string, so the two flagship tiles can carry a Mark. */
  line: ReactNode;
  /** Desktop width in the 6-column grid. */
  span: 2 | 3;
  art?: ReactNode;
}

const TILES: Tile[] = [
  {
    icon: Brain,
    // DURABLE, NOT SHARED (21 Sep 2026). The tile was written for the
    // internal-tool product, where the interesting thing about the store was
    // that a team's agents all read it. A builder shipping an agent to
    // customers cares about the other half: what it learns on Tuesday is
    // still there on Friday, on a run nobody is watching. The store is
    // unchanged - it is still one per team, and the team claim moved to the
    // last tile, which is where a team belongs now.
    title: "Durable memory",
    line: (
      <>
        What an agent learns <Mark>outlives the run that learned it</Mark>, and every agent
        you run reads the same store. Facts, not transcripts — each carrying who decided
        it, when, and on which run.
      </>
    ),
    span: 3,
    art: <MemoryArt />,
  },
  {
    icon: MoonStar,
    title: "It keeps working",
    line: (
      <>
        Hand off the forty-minute job and close the laptop. The run{" "}
        <Mark>outlives the session that started it</Mark>, and reports back when it lands.
      </>
    ),
    span: 3,
    art: <RunningArt />,
  },
  {
    icon: KeyRound,
    title: "Your model, your key",
    line: "Expensive model on the hard job, cheap one on the daily digest.",
    span: 2,
    art: (
      <KeyValueArt
        rows={[
          ["Anthropic", "your key"],
          ["OpenAI", "your key"],
          ["OpenRouter", "your key"],
          ["OpenAI-compatible", "your endpoint"],
        ]}
        note="+ no markup · nothing held behind a tier"
      />
    ),
  },
  {
    icon: Plug,
    title: "Any MCP server",
    line: "Not the integrations we picked — the ones you already use.",
    span: 2,
    art: (
      <KeyValueArt
        rows={[
          ["Open server", "paste a URL"],
          ["Your own token", "a URL and a token"],
          ["OAuth", "click Connect"],
          ["acme-internal", "in no app directory"],
        ]}
        note="+ connected once · available to every agent"
      />
    ),
  },
  {
    icon: Terminal,
    title: "Hands for the long job",
    line: "Claude Code, Cursor and Codex hand work off over one MCP url.",
    span: 2,
    art: <HandoffArt />,
  },
  {
    icon: ShieldCheck,
    title: "Approvals",
    line: "A run stops before anything with consequences, waits days on a person, then picks up exactly where it parked.",
    span: 2,
  },
  {
    icon: Activity,
    title: "Everything written down",
    line: "Every run, tool call and failure lands in one activity log — including the ones that used to fail quietly.",
    span: 2,
  },
  {
    icon: Bot,
    title: "A fleet, not a bot",
    line: "Five agents per team, each with its own prompt, model, schedule and slice of the tools.",
    span: 2,
  },
  {
    icon: MessageSquare,
    title: "Chat with any of them",
    line: "Open an agent in the browser and talk to it. Same memory, same tools, same permissions.",
    span: 2,
  },
  {
    icon: Lock,
    title: "Keys in a vault",
    line: "Model keys and tool tokens are encrypted per team, and never copied into an agent.",
    span: 2,
  },
  {
    icon: Users,
    title: "A team, not a login",
    line: "Invite the people you work with. One team's memory is one isolated store — nothing crosses between them.",
    span: 2,
  },
];

// Only the counts this grid can plausibly reach. Anything outside it falls
// back to the digit, which is ugly enough to get noticed and fixed.
const COUNT_WORDS: Record<number, string> = {
  8: "Eight",
  9: "Nine",
  10: "Ten",
  11: "Eleven",
  12: "Twelve",
  13: "Thirteen",
  14: "Fourteen",
};

function TileCard({ tile, index }: { tile: Tile; index: number }) {
  const Icon = tile.icon;

  return (
    <div
      className={`group flex flex-col gap-4 bg-[var(--page-bg)] p-5 transition-colors duration-200 hover:bg-[var(--page-bg)] md:p-7 ${
        tile.span === 3 ? "md:col-span-3" : "md:col-span-2"
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        {/* The one place a hue appears in this grid, and only on hover: four
            hues exist in the whole product and a coloured icon set turns a
            capability list into a toy faster than anything else on a page. */}
        <Icon
          strokeWidth={1.25}
          className="h-7 w-7 shrink-0 text-ink transition-colors duration-200 group-hover:text-[var(--accent)] md:h-8 md:w-8"
        />
        <span className="font-mono text-[10px] leading-none tracking-[0.1em] text-ink/25">
          {String(index + 1).padStart(2, "0")}
        </span>
      </div>

      <div>
        <h3 className="text-lg font-bold uppercase leading-[1.05] tracking-tight text-ink md:text-xl">
          {tile.title}
        </h3>
        <p className="mt-2 text-[13px] font-light leading-relaxed text-ink/60 md:text-sm">
          {tile.line}
        </p>
      </div>

      {/* mt-auto so the art in a pair of side-by-side tiles bottoms out level
          even when one title wraps to two lines and the other does not. */}
      {tile.art ? <div className="mt-auto pt-1">{tile.art}</div> : null}
    </div>
  );
}

export function CapabilitiesSection() {
  return (
    <section
      id="features"
      className="border-b border-ink/15 bg-[var(--page-bg)] px-4 py-20 text-ink sm:px-6 md:py-28 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <div className="mb-4 flex items-center gap-3">
            <span className="h-1 w-1 bg-ink" />
            <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink/60">
              The whole product
            </span>
          </div>

          {/* Counted from TILES rather than typed. A headline that names a
              number goes wrong the first time somebody adds a twelfth tile
              and does not look up here. */}
          <h2 className="mb-10 max-w-3xl text-5xl font-thin uppercase leading-[0.95] tracking-tight md:mb-14 md:text-7xl">
            {COUNT_WORDS[TILES.length] ?? TILES.length} things.
            <br />
            <span className="font-normal italic">One screen.</span>
          </h2>
        </Reveal>

        <Reveal delay={100}>
          {/* gap-px over an ink background: the tiles share one hairline rule
              rather than each drawing its own and doubling it on every seam. */}
          <div className="grid grid-cols-1 gap-px bg-ink/12 md:grid-cols-6">
            {TILES.map((tile, i) => (
              <TileCard key={tile.title} tile={tile} index={i} />
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
