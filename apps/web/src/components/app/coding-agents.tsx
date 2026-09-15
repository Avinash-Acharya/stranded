"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { InfoHint } from "@/components/ui/info-hint";
import { BrandMark, type BrandMarkName } from "@/components/ui/brand-mark";
import { cn } from "@/lib/utils";

// Every coding agent that can reach Stranded, not just Claude Code (Sep 2026).
//
// The product is model-agnostic and MCP-agnostic and says so on the landing
// page, but the app only ever showed a `claude mcp add` command - so the one
// place a Cursor or Codex user looked for themselves, they were not there.
//
// Three tiles, not six. Windsurf, Zed and Cline each had one until Sep 2026
// and none of them earned it: Windsurf and Cline take the identical
// `mcpServers` object Cursor does, so their buttons changed the filename
// printed above the snippet and nothing else, and Zed differs by a single
// key. That is a sentence, not a picker, and it is now the paragraph under
// the snippet - which is also truer, because a list of six can never be
// complete and a client missing from a list reads as unsupported in a way a
// client missing from a sentence does not.
//
// The marks are the vendors' own artwork, served from public/ - see
// components/ui/brand-mark.tsx for why that is safe on an authenticated page
// and why none of the three needs a per-theme variant.

type Setup =
  | { kind: "cli"; command: (url: string, serverName: string) => string; note: string }
  | { kind: "json"; path: string; note: string }
  | { kind: "toml"; path: string; note: string };

interface CodingAgent {
  id: string;
  name: string;
  brand: BrandMarkName;
  setup: Setup;
  /** Extra colour that would bloat the card if it were always visible. */
  hint?: string;
}

/* ----------------------------------------------------------------- agents */

export const CODING_AGENTS: CodingAgent[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    brand: "claude",
    setup: {
      kind: "cli",
      command: (url, serverName) => `claude mcp add ${serverName} --transport http ${url}`,
      note: "Run it in any project.",
    },
    hint: "Adds the server to that project only. Add --scope user to get it in every project on this machine.",
  },
  {
    id: "cursor",
    name: "Cursor",
    brand: "cursor",
    setup: {
      kind: "json",
      path: "~/.cursor/mcp.json",
      note: "Settings → MCP → Add new server, or edit the file.",
    },
    hint: "A project-local .cursor/mcp.json overrides the home-directory one, which is the usual reason a server shows up for one repo and not another.",
  },
  {
    id: "codex",
    name: "Codex",
    brand: "codex",
    setup: {
      kind: "toml",
      path: "~/.codex/config.toml",
      note: "Or run codex mcp add <the name above> --url <the url above>.",
    },
    hint: "Codex takes TOML here, not the JSON the others use, and picks the HTTP transport on its own from the url. If it asks you to sign in, that is codex mcp login followed by the server name.",
  },
];

/* ------------------------------------------------------------------- view */

function JsonSnippet({ url, serverName }: { url: string; serverName: string }) {
  // One shape covers Cursor, Windsurf, Cline and most of the rest - they all
  // take the same mcpServers object, which is exactly why they are one tile
  // and a sentence rather than four.
  return `{
  "mcpServers": {
    "${serverName}": {
      "url": "${url}"
    }
  }
}`;
}

function TomlSnippet({ url, serverName }: { url: string; serverName: string }) {
  // Codex is the odd one out and used to be handed the JSON block above,
  // which would not parse in a .toml file. A `url` key and no `command` is
  // what tells it to use streamable HTTP.
  return `[mcp_servers.${serverName}]
url = "${url}"`;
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
export function CodingAgentSetup({
  url,
  /**
   * What the MCP server is called in the person's own config.
   *
   * A PARAMETER SINCE 15 Sep 2026, AND IT WAS A REAL COLLISION BEFORE THAT.
   * Both snippets - the builder's `/api/mcp/t/<org>` and a customer's
   * `/api/mcp/u/<org>` - hardcoded the name `stranded`. The two URLs are
   * genuinely different endpoints carrying different token types and
   * advertising different tools, so that part was right; but a person who is
   * both a builder and somebody else's customer pastes both into the same
   * editor, and `claude mcp add stranded` twice REPLACES the first server
   * rather than adding a second. The names have to differ for the same reason
   * the URLs do.
   *
   * `stranded-agents` matches MCP_END_USER_SERVER_NAME on the agent Worker,
   * so what the editor calls the server and what the server calls itself
   * agree.
   */
  serverName = "stranded",
  className,
}: {
  url: string;
  serverName?: string;
  className?: string;
}) {
  const [selected, setSelected] = useState(CODING_AGENTS[0].id);
  const agent = CODING_AGENTS.find((a) => a.id === selected) ?? CODING_AGENTS[0];
  const snippet =
    agent.setup.kind === "cli"
      ? agent.setup.command(url, serverName)
      : agent.setup.kind === "toml"
        ? TomlSnippet({ url, serverName })
        : JsonSnippet({ url, serverName });

  return (
    <div className={className}>
      <div className="grid grid-cols-3 gap-2">
        {CODING_AGENTS.map((a) => {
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
              <BrandMark brand={a.brand} className="h-6 w-6" />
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

        <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">{agent.setup.note}</p>

        {/* What replaced three tiles that only ever changed a filename. Named
            paths rather than "check your client's docs": the person reading
            this is one paste away from being finished, and sending them off
            to another site is how that stops happening. */}
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
          Using something else? Anything that speaks MCP works, and nearly all of them take the
          same <code className="font-mono text-xs">mcpServers</code> block Cursor does — only the
          file moves. Windsurf keeps it in{" "}
          <code className="font-mono text-xs">~/.codeium/windsurf/mcp_config.json</code>, Cline in{" "}
          <code className="font-mono text-xs">cline_mcp_settings.json</code>. Zed is the one that
          differs: the same object, nested under{" "}
          <code className="font-mono text-xs">context_servers</code> in its settings.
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
      {CODING_AGENTS.map((a) => (
        <span key={a.id} className="flex items-center gap-2 text-muted-foreground">
          <BrandMark brand={a.brand} className="h-4 w-4" />
          <span className="text-[12px]">{a.name}</span>
        </span>
      ))}
    </div>
  );
}
