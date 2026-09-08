"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { InfoHint } from "@/components/ui/info-hint";
import { cn } from "@/lib/utils";

// Every coding agent that can reach Stranded, not just Claude Code (Sep 2026).
//
// The product is model-agnostic and MCP-agnostic and says so on the landing
// page, but the app only ever showed a `claude mcp add` command - so the one
// place a Cursor or Codex user looked for themselves, they were not there.
// Anything that speaks MCP works; these are the ones worth naming.
//
// Marks are drawn here as inline SVG rather than fetched. Three reasons, in
// order: a remote logo is a third-party request on an authenticated page, the
// files would need licensing review one by one, and a hairline mark in
// currentColor is the only thing that survives this design system's light and
// dark themes without a per-logo dark variant. They are recognisable
// silhouettes in the product's own hand, not official brand assets - if that
// ever matters legally, that is the paragraph to read first.

type Setup =
  | { kind: "cli"; command: (url: string) => string; note: string }
  | { kind: "config"; path: string; note: string };

interface CodingAgent {
  id: string;
  name: string;
  mark: (props: { className?: string }) => React.ReactElement;
  setup: Setup;
  /** Extra colour that would bloat the card if it were always visible. */
  hint?: string;
}

/* ------------------------------------------------------------------ marks */

function ClaudeMark({ className }: { className?: string }) {
  // The asterisk/burst silhouette.
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M12 3.5v17M4.4 7.75l15.2 8.5M4.4 16.25l15.2-8.5" />
      </g>
    </svg>
  );
}

function CursorMark({ className }: { className?: string }) {
  // The cube/pointer wedge.
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <g stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M12 2.5 21 7.5v9L12 21.5 3 16.5v-9z" />
        <path d="M12 12 21 7.5M12 12v9.5M12 12 3 7.5" />
      </g>
    </svg>
  );
}

function CodexMark({ className }: { className?: string }) {
  // Angle brackets — the plainest "this is a code tool" mark there is.
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <g stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5" />
      </g>
    </svg>
  );
}

function WindsurfMark({ className }: { className?: string }) {
  // A sail.
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 19h14M8 19V4l9 11H8" />
      </g>
    </svg>
  );
}

function ZedMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 4h16v4L8 20h12" />
      </g>
    </svg>
  );
}

function ClineMark({ className }: { className?: string }) {
  // A terminal prompt.
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden>
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4.5" width="18" height="15" rx="1" />
        <path d="M7 9.5l3 2.5-3 2.5M13 15h4" />
      </g>
    </svg>
  );
}

/* ----------------------------------------------------------------- agents */

export const CODING_AGENTS: CodingAgent[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    mark: ClaudeMark,
    setup: {
      kind: "cli",
      command: (url) => `claude mcp add stranded --transport http ${url}`,
      note: "Run it in any project.",
    },
    hint: "Adds the server to that project only. Add --scope user to get it in every project on this machine.",
  },
  {
    id: "cursor",
    name: "Cursor",
    mark: CursorMark,
    setup: {
      kind: "config",
      path: "~/.cursor/mcp.json",
      note: "Settings → MCP → Add new server, or edit the file.",
    },
    hint: "A project-local .cursor/mcp.json overrides the home-directory one, which is the usual reason a server shows up for one repo and not another.",
  },
  {
    id: "codex",
    name: "Codex",
    mark: CodexMark,
    setup: {
      kind: "config",
      path: "~/.codex/config.toml",
      note: "Add Stranded under [mcp_servers].",
    },
  },
  {
    id: "windsurf",
    name: "Windsurf",
    mark: WindsurfMark,
    setup: {
      kind: "config",
      path: "~/.codeium/windsurf/mcp_config.json",
      note: "Cascade → MCP servers → Add.",
    },
  },
  {
    id: "zed",
    name: "Zed",
    mark: ZedMark,
    setup: { kind: "config", path: "settings.json", note: "Under context_servers." },
  },
  {
    id: "cline",
    name: "Cline",
    mark: ClineMark,
    setup: {
      kind: "config",
      path: "cline_mcp_settings.json",
      note: "MCP Servers → Configure.",
    },
  },
];

/* ------------------------------------------------------------------- view */

function JsonSnippet({ url }: { url: string }) {
  // One shape covers Cursor, Windsurf and Cline — they all take the same
  // mcpServers object. Printing it once beats three near-identical blocks.
  return `{
  "mcpServers": {
    "stranded": {
      "url": "${url}"
    }
  }
}`;
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          // Clipboard can be blocked outright (permissions, insecure origin).
          // The command is on screen and selectable either way, so failing
          // silently here is better than an error about a convenience.
        }
      }}
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border",
        "border-border-strong transition-colors hover:bg-foreground hover:text-background",
      )}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
      <span className="sr-only">{copied ? "Copied" : label}</span>
    </button>
  );
}

/**
 * The picker. Defaults to Claude Code because it is the most common, but the
 * point of the row is that the person sees their own tool in it immediately —
 * "we support yours too" is not believable as a sentence, only as a logo.
 */
export function CodingAgentSetup({ url, className }: { url: string; className?: string }) {
  const [selected, setSelected] = useState(CODING_AGENTS[0].id);
  const agent = CODING_AGENTS.find((a) => a.id === selected) ?? CODING_AGENTS[0];
  const snippet =
    agent.setup.kind === "cli" ? agent.setup.command(url) : JsonSnippet({ url });

  return (
    <div className={className}>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {CODING_AGENTS.map((a) => {
          const Mark = a.mark;
          const active = a.id === agent.id;
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => setSelected(a.id)}
              aria-pressed={active}
              className={cn(
                "flex flex-col items-center gap-2 rounded-lg border p-3 transition-colors",
                active
                  ? "border-accent bg-accent-soft text-foreground"
                  : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground",
              )}
            >
              <Mark className="h-6 w-6" />
              <span className="text-center text-[11px] font-medium leading-tight">{a.name}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 rounded-lg border border-border-strong bg-sunken p-4">
        <div className="mb-2 flex items-center gap-2">
          <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
            {agent.setup.kind === "cli" ? "Run this" : `Add to ${agent.setup.path}`}
          </span>
          {agent.hint && <InfoHint label={`More about ${agent.name}`}>{agent.hint}</InfoHint>}
        </div>

        <div className="flex items-start gap-2">
          <pre className="min-w-0 flex-1 overflow-x-auto whitespace-pre rounded-md border border-border bg-card p-3 font-mono text-xs leading-relaxed">
            {snippet}
          </pre>
          <CopyButton value={snippet} label={`Copy ${agent.name} setup`} />
        </div>

        <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
          {agent.setup.note} Anything that speaks MCP works — these are just the ones we have
          written the steps for.
        </p>
      </div>
    </div>
  );
}

/**
 * Logos only, no setup — for places that need to say "your tool works here"
 * without spending a whole block on how.
 */
export function CodingAgentLogos({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-5 gap-y-3", className)}>
      {CODING_AGENTS.map((a) => {
        const Mark = a.mark;
        return (
          <span key={a.id} className="flex items-center gap-2 text-muted-foreground">
            <Mark className="h-4 w-4" />
            <span className="text-[12px]">{a.name}</span>
          </span>
        );
      })}
    </div>
  );
}
