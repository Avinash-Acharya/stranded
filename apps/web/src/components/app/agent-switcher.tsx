"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, ExternalLink, Plus } from "lucide-react";
import { AGENT_STAGE_POLL_MS, TEAM_AGENTS_QUERY_KEY, fetchTeamAgents } from "@/lib/team-agents";
import { agentTabHref } from "@/lib/agent-nav";
import { agentSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { thinking } from "blobatar/expression";
import { cn } from "@/lib/utils";

// WHICH AGENT THE SIDEBAR IS ABOUT, directly under the org switcher, because
// that is the order the two questions are actually asked in: which
// organization, then which of its agents, then what about it.
//
// This is what replaced the `/agents` list page. That page's only job was
// "pick one", which is a control, not a destination - and making it a
// destination cost a click on every single navigation between two agents and
// pushed the thing a builder came to do one level further down.
//
// Deliberately NOT a copy of TeamSwitcher, though it looks like its sibling.
// Switching org is a session mutation and a hard reload (see that file);
// switching agent is an ordinary link, because an agent is a path segment and
// nothing about the session changes. Same visual grammar, different mechanics,
// and merging them would mean a component whose two halves share only a
// chevron.
export function AgentSwitcher({
  teamSlug,
  activeAgent,
  onNavigate,
}: {
  /** Only ever the blobatar seed here - an agent's face has to be the same
   *  one its listing and its customers' dashboards draw, and those address
   *  it as `<team>/<agent>`. */
  teamSlug: string;
  /** The agent the sidebar is about (agent-nav.ts's `resolveActiveAgent`):
   *  the one in the path where there is one, and otherwise the last one
   *  selected, so a trip to Activity or Keys does not clear the selection.
   *  Null only for a team with no agents, where this renders nothing. */
  activeAgent: string | null;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  // The same query key, fetcher and cache every other agent-aware screen
  // uses, so mounting this on every page costs nothing beyond the first.
  // Polled, because `currentStage` is what makes a mid-build agent visibly
  // mid-build - the same opt-in the pages that care already make.
  const { data: agents } = useQuery({
    queryKey: TEAM_AGENTS_QUERY_KEY,
    queryFn: fetchTeamAgents,
    refetchInterval: AGENT_STAGE_POLL_MS,
  });

  const live = agents?.filter((a) => a.status !== "destroying") ?? [];
  const current = activeAgent ? live.find((a) => a.name === activeAgent) : undefined;

  function go(name: string) {
    setOpen(false);
    onNavigate?.();
    router.push(agentTabHref(name));
  }

  // Nothing to show yet. Renders nothing rather than an empty control: a team
  // with no agents is on its way to /onboarding (AppShell's setup gate), and
  // a disabled dropdown in the meantime is furniture.
  if (agents && live.length === 0) return null;

  const label = current?.displayName ?? (activeAgent ?? "Select agent");

  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="mx-3 mb-1.5 flex w-[calc(100%-1.5rem)] items-center gap-2.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-left text-[13px] font-semibold shadow-raise transition-colors hover:bg-muted justify-between"
      >
        <span className="flex min-w-0 items-center gap-2">
          {/* The agent's own face, and the status dot kept beside it rather
              than replaced by it (21 Sep 2026): the blobatar says WHICH
              agent, the dot says whether it is live or mid-build, and those
              are two different questions. Both are small enough to sit in a
              240px sidebar together. */}
          {activeAgent && (
            <LiveBlobatar
              seed={agentSeed(teamSlug, activeAgent)}
              size={36}
              // Same thing the warn dot beside it says, said with a face: an
              // agent mid-build is an agent thinking. Pinned, so this one
              // stops cycling for as long as that is true.
              pinned={current?.currentStage ? thinking : undefined}
            />
          )}
          <span className={cn("truncate", !current && "text-muted-foreground/70")}>{label}</span>
          <span
            aria-hidden
            className={cn(
              "h-2 w-2 shrink-0 rounded-full",
              current?.currentStage ? "bg-warn" : current ? "bg-ok" : "bg-border-strong",
            )}
          />
        </span>
        <ChevronDown className={cn("h-3 w-3 shrink-0 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="mx-3 mb-1.5 overflow-hidden rounded-md border border-border bg-card py-1 shadow-pop">
          {live.map((a) => {
            const active = a.name === activeAgent;
            return (
              <button
                key={a.name}
                onClick={() => go(a.name)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-muted",
                  active ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <LiveBlobatar seed={agentSeed(teamSlug, a.name)} size={30} motion="hover" />
                  <span className="truncate">{a.displayName}</span>
                </span>
                {active && <Check className="h-3 w-3 shrink-0" />}
              </button>
            );
          })}
          <Link
            href="/agents/new"
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
            className="mt-1 flex w-full items-center gap-2 border-t border-border px-2.5 py-1.5 pt-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Plus className="h-3 w-3 shrink-0" />
            <span>New agent</span>
          </Link>
        </div>
      )}
    </div>
  );
}

/**
 * The agent's public address, at the top of the sidebar.
 *
 * MOVED HERE FROM A CARD ON THE AGENT PAGE (15 Sep 2026). Once publishing is
 * the product, where an agent is reachable is the most important fact about
 * it - and it was the first card on one of eleven, visible only if you were
 * already on that page and had scrolled to the top of it. In the sidebar it
 * is true on every tab.
 *
 * `teamSlug` is the ORGANIZATION's slug, which is what the public URL is
 * built from. Renders nothing until it is known rather than guessing: a link
 * to the wrong address is worse than no link, because it is one somebody will
 * copy and send.
 *
 * WHAT IS AT THAT ADDRESS CHANGED on 17 Sep 2026: it used to open straight
 * into a chat, and it is the agent's LISTING now - what it does, who runs it,
 * what it costs, and a real conversation it had. The chat is one click further
 * in, inside the customer's own dashboard. The link is unchanged, which is the
 * point: it is the address a builder has already handed out.
 */
export function AgentPublicAddress({
  teamSlug,
  agentName,
}: {
  teamSlug: string | null | undefined;
  agentName: string | null;
}) {
  if (!teamSlug || !agentName) return null;
  const href = `/${encodeURIComponent(teamSlug)}/${encodeURIComponent(agentName)}`;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="mx-3 mb-2 flex items-center gap-2 rounded-md px-2.5 py-1.5 transition-colors hover:bg-muted"
      title={`Open ${href} - this agent's public listing`}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] text-muted-foreground">Live at</span>
        <span className="block truncate font-mono text-[11px] text-foreground">{href}</span>
      </span>
      <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
    </a>
  );
}
