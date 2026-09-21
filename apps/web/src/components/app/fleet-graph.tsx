"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Bot, Cable, Clock, Cpu, Globe, Mail, MessageSquare, Plus, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { agentTabHref } from "@/lib/agent-nav";
import { agentSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { thinking } from "blobatar/expression";
import {
  CONNECTIONS_OVERVIEW_QUERY_KEY,
  agentTriggers,
  fetchConnectionsOverview,
  type AgentConnections,
  type TriggerKind,
} from "@/lib/connections-overview";

// Fleet overview graph: the flowchart-style alternative to /agents' plain
// card grid, styled entirely in the existing Modern-Brutalist system (KB
// §14d - sharp corners, hard offset shadow via `.card-hover-effect`,
// mono-uppercase labels). Node/edge diagram influenced by n8n's canvas and
// Cloudflare's Workers overview page: a fixed, non-draggable pipeline
// (Team -> Agents -> per-agent tools) rather than a freeform canvas -
// nothing here is user-repositionable, which is what keeps a handful of
// agents reading as a diagram instead of a mess.
//
// The first column used to be a single Team node (org name, the team's LLM
// key, a "manage connections" link). It is now the **triggers** column: one
// node per inbound channel any agent actually has, with a real edge to each
// agent that has it. The team node was the least informative thing on a page
// whose entire job is "what is my fleet doing" - it restated the org name
// from the sidebar and held one link - while the genuinely useful question,
// *how does anything reach these agents*, was answered nowhere. The team's
// model key moved onto each agent node, where it was already being claimed
// (as a hardcoded "Model: team default" string) without being read.
//
// Only channels somebody set up are drawn. Chat, a schedule and an MCP
// run_agent call reach every agent and so distinguish none of them; drawing
// them would turn a diagram of this fleet into a diagram of the product.
//
// The Team -> connected-vendor relationship (bucket B / MCP) is rendered as
// a chip list *inside* the Team node, not as its own node column with
// per-agent edges - unchanged in shape since vendor connect/disconnect
// became genuinely per-agent-DO-routed (Aug 2026, server.ts's connectVendor
// - the KB's own §8.7 update calls the old agent_default-only routing "real
// further work, deliberately out of this pass," now done). The fetch below
// still has no `?agent=` param, so it reads specifically the *primary*
// agent's connection state, same single agent this chip list already always
// reflected before that change (every connect request was hardcoded to
// agent_default regardless of which agent initiated it) - not a regression,
// just no longer literally "team-scoped" as the old wording claimed. Drawing
// this as real per-agent edges, the way bucket-A tools already get
// (`agent_profile.tools` is genuinely per-agent data), is a reasonable
// follow-up but out of scope for the connection-routing fix itself.

type AgentRow = {
  name: string;
  displayName: string;
  isPrimary: boolean;
  status: "active" | "archived" | "destroying";
  taskCount: number;
  scheduleSummary: string | null;
  /** The tool this agent is inside right now, or null when it is idle. The
   *  roster this graph is drawn from already carries it (the overview counts
   *  "running now" from the same field); it is read here so the busy node can
   *  wear the thinking face. */
  currentStage?: string | null;
};

type AgentTaskRow = {
  id: string;
  name: string;
  schedule: string;
  timezone: string;
  enabled: number;
};

type AgentConfig = { tools: string[]; tasks: AgentTaskRow[] };

type ConnectionsResponse = {
  bucketA?: { id: string; label: string; connected: boolean }[];
  llm?: { provider: string; model: string } | null;
  error?: string;
};

type EdgeSpec = { from: string; to: string; dashed: boolean };
type EdgePath = EdgeSpec & { d: string };

const ADD_NODE = "add-agent";
const triggerNode = (kind: TriggerKind) => `trigger:${kind}`;
const agentNode = (name: string) => `agent:${name}`;
const toolNode = (id: string) => `tool:${id}`;
const vendorNode = (id: string) => `vendor:${id}`;

function elbow(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(Math.abs(x2 - x1) * 0.5, 48);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

const TRIGGER_ICON: Record<TriggerKind, LucideIcon> = {
  webhook: Globe,
  email: Mail,
  slack: MessageSquare,
};

const TRIGGER_LABEL: Record<TriggerKind, string> = {
  webhook: "Webhook",
  email: "Email",
  slack: "Slack",
};

function IconChip({ icon: Icon }: { icon: typeof Bot }) {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-foreground text-background">
      <Icon className="h-4 w-4" />
    </span>
  );
}

export function FleetGraph({
  agents,
  teamSlug,
  onAddAgent,
}: {
  agents: AgentRow[];
  /** Only ever the blobatar seed - an agent's face has to be the same one
   *  its listing and its customers draw, and those address it by team. */
  teamSlug: string;
  onAddAgent: () => void;
}) {
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef(new Map<string, HTMLDivElement>());
  const [paths, setPaths] = useState<EdgePath[]>([]);

  // Team-level snapshot, still unscoped - just the shared "llm" default and
  // bucket-A (paste-a-key) catalog, both genuinely team-wide by design.
  const [connections, setConnections] = useState<ConnectionsResponse | null>(null);
  const [configs, setConfigs] = useState<Record<string, AgentConfig | "loading" | "error">>({});
  // One fan-out for the whole team, replacing the N per-agent
  // `/api/team/connections?agent=` fetches this used to fire from an effect.
  // Same data, one request, and it shares a cache entry with /connections'
  // own overview - see lib/connections-overview.ts for why the server has to
  // fan out at all (there is no table of connections to query).
  //
  // It also carries the triggers, which is what makes column 1 possible: an
  // agent's webhook/email/Slack rows live in that agent's own Durable
  // Object, so nothing outside it ever knew they existed. That is the same
  // absence that used to hide a non-primary agent's vendor connections here.
  const { data: overview, isError: overviewError } = useQuery({
    queryKey: CONNECTIONS_OVERVIEW_QUERY_KEY,
    queryFn: fetchConnectionsOverview,
  });
  const byAgent = useMemo(() => {
    const map = new Map<string, AgentConnections>();
    for (const a of overview ?? []) map.set(a.name, a);
    return map;
  }, [overview]);

  useEffect(() => {
    fetch("/api/team/connections")
      .then((res) => res.json() as Promise<ConnectionsResponse>)
      .then(setConnections)
      .catch(() => setConnections({ error: "Something went wrong - try again." }));
  }, []);

  useEffect(() => {
    const live = agents.filter((a) => a.status !== "destroying");
    setConfigs((prev) => {
      const next = { ...prev };
      for (const a of live) if (!(a.name in next)) next[a.name] = "loading";
      return next;
    });
    live.forEach((a) => {
      fetch(`/api/team/agent/${encodeURIComponent(a.name)}/config`)
        .then((res) => res.json() as Promise<{ tools?: string[]; tasks?: AgentTaskRow[]; error?: string }>)
        .then((data) => {
          setConfigs((prev) => ({
            ...prev,
            [a.name]: data.error ? "error" : { tools: data.tools ?? [], tasks: data.tasks ?? [] },
          }));
        })
        .catch(() => setConfigs((prev) => ({ ...prev, [a.name]: "error" })));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agents.map((a) => a.name).join(",")]);

  // Only bucket-A tools actually enabled on at least one agent become
  // nodes - a connected-but-unused tool doesn't earn a spot in a diagram
  // meant to show what's really wired up, not the full catalog.
  const usedToolIds = useMemo(() => {
    const ids = new Set<string>();
    for (const cfg of Object.values(configs)) {
      if (cfg === "loading" || cfg === "error") continue;
      cfg.tools.forEach((id) => ids.add(id));
    }
    return [...ids];
  }, [configs]);

  const toolLabel = useCallback(
    (id: string) => connections?.bucketA?.find((t) => t.id === id)?.label ?? id,
    [connections],
  );
  const toolConnected = useCallback(
    (id: string) => connections?.bucketA?.find((t) => t.id === id)?.connected ?? false,
    [connections],
  );
  /** Where a tool node goes. A bucket-A credential is pasted, toggled and
   *  disconnected beside the trigger that uses it, on the Triggers tab of an
   *  agent that has it enabled (mailbox-tool.tsx) - it used to be a section
   *  on the team-wide Connections page, which is model keys only now. Every
   *  rendered node has an owner by construction: `usedToolIds` is derived
   *  from these same configs. */
  const toolHref = useCallback(
    (id: string) => {
      const owner = Object.entries(configs).find(
        ([, cfg]) => cfg !== "loading" && cfg !== "error" && cfg.tools.includes(id),
      )?.[0];
      return owner ? agentTabHref(owner, "triggers") : "/overview";
    },
    [configs],
  );

  const sortedToolIds = useMemo(
    () =>
      [...usedToolIds].sort((a, b) => {
        const c = Number(toolConnected(b)) - Number(toolConnected(a));
        return c !== 0 ? c : toolLabel(a).localeCompare(toolLabel(b));
      }),
    [usedToolIds, toolConnected, toolLabel],
  );

  // Per-agent, and already filtered to genuinely-connected servers by the
  // overview endpoint - no `toolConnected`-style lookup needed the way
  // bucket-A requires, because that one is team-wide and this one carries
  // its own answer per agent.
  const agentVendors = useCallback(
    (name: string) => byAgent.get(name)?.vendors ?? [],
    [byAgent],
  );

  const vendorLabels = useMemo(() => {
    const labels = new Map<string, string>();
    for (const a of overview ?? []) {
      for (const v of a.vendors) if (!labels.has(v.id)) labels.set(v.id, v.label);
    }
    return labels;
  }, [overview]);
  const sortedVendorIds = useMemo(
    () =>
      [...vendorLabels.keys()].sort((a, b) =>
        (vendorLabels.get(a) ?? a).localeCompare(vendorLabels.get(b) ?? b),
      ),
    [vendorLabels],
  );

  // Which agents have each inbound channel, and whether any of them is
  // actually live. A channel that exists on three agents and fires on none
  // is the state worth drawing differently - "configured" and "will fire"
  // are not the same thing, and the gap between them is invisible everywhere
  // else.
  const triggerUsage = useMemo(() => {
    const map = new Map<TriggerKind, { agents: string[]; live: boolean; tripped: boolean }>();
    for (const a of overview ?? []) {
      for (const t of agentTriggers(a)) {
        const entry = map.get(t.kind) ?? { agents: [], live: false, tripped: false };
        entry.agents.push(a.name);
        entry.live = entry.live || t.live;
        entry.tripped = entry.tripped || t.tripped;
        map.set(t.kind, entry);
      }
    }
    return map;
  }, [overview]);
  const usedTriggerKinds = useMemo(
    () => (["webhook", "email", "slack"] as TriggerKind[]).filter((k) => triggerUsage.has(k)),
    [triggerUsage],
  );

  const edgeSpecs = useMemo<EdgeSpec[]>(() => {
    const specs: EdgeSpec[] = [];
    for (const kind of usedTriggerKinds) {
      for (const name of triggerUsage.get(kind)?.agents ?? []) {
        // Dashed means "set up but will not fire" here, the same thing it
        // means on a tool edge - not a different visual vocabulary per
        // column.
        const agentTrigger = overview
          ?.find((a) => a.name === name)
          ? agentTriggers(overview.find((a) => a.name === name)!).find((t) => t.kind === kind)
          : undefined;
        specs.push({ from: triggerNode(kind), to: agentNode(name), dashed: !agentTrigger?.live });
      }
    }
    for (const a of agents) {
      if (a.status === "destroying") continue;
      const cfg = configs[a.name];
      if (cfg && cfg !== "loading" && cfg !== "error") {
        for (const toolId of cfg.tools) {
          if (!sortedToolIds.includes(toolId)) continue;
          specs.push({ from: agentNode(a.name), to: toolNode(toolId), dashed: !toolConnected(toolId) });
        }
      }
      for (const v of agentVendors(a.name)) {
        specs.push({ from: agentNode(a.name), to: vendorNode(v.id), dashed: false });
      }
    }
    return specs;
  }, [agents, configs, sortedToolIds, toolConnected, agentVendors, usedTriggerKinds, triggerUsage, overview]);

  const registerNode = useCallback(
    (id: string) => (el: HTMLDivElement | null) => {
      if (el) nodeRefs.current.set(id, el);
      else nodeRefs.current.delete(id);
    },
    [],
  );

  const recompute = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const rectOf = (id: string) => {
      const el = nodeRefs.current.get(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        left: r.left - containerRect.left,
        right: r.right - containerRect.left,
        centerY: r.top - containerRect.top + r.height / 2,
      };
    };
    const next: EdgePath[] = [];
    for (const spec of edgeSpecs) {
      const from = rectOf(spec.from);
      const to = rectOf(spec.to);
      if (!from || !to) continue;
      next.push({ ...spec, d: elbow(from.right, from.centerY, to.left, to.centerY) });
    }
    setPaths(next);
  }, [edgeSpecs]);

  useLayoutEffect(() => {
    recompute();
    const container = containerRef.current;
    const ro = new ResizeObserver(() => recompute());
    if (container) ro.observe(container);
    window.addEventListener("resize", recompute);
    // Node set can settle a frame after this effect runs (fonts, config
    // fetches resolving) - one deferred pass catches layout that shifted
    // after the synchronous measurement above.
    const raf = requestAnimationFrame(recompute);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", recompute);
      cancelAnimationFrame(raf);
    };
  }, [recompute]);

  const llmLabel = connections?.llm ? `${connections.llm.provider} · ${connections.llm.model}` : null;

  return (
    <div ref={scrollRef} className="overflow-x-auto pb-4">
      {/* No min-width: the four `shrink-0` columns below already set the
          real one, and the 920px that used to be here was simply wrong -
          the columns and gaps came to 1280px, so this said "at least 920"
          about something that was never smaller than 1280. */}
      <div ref={containerRef} className="relative w-fit py-2">
        <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
          <defs>
            <marker id="fg-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L8,4 L0,8 z" fill="var(--color-foreground)" />
            </marker>
            <marker id="fg-arrow-muted" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L8,4 L0,8 z" fill="var(--color-muted-foreground)" />
            </marker>
          </defs>
          {paths.map((p, i) => (
            <path
              key={i}
              d={p.d}
              fill="none"
              stroke={p.dashed ? "var(--color-muted-foreground)" : "var(--color-foreground)"}
              strokeWidth={2}
              strokeDasharray={p.dashed ? "5 4" : undefined}
              markerEnd={p.dashed ? "url(#fg-arrow-muted)" : "url(#fg-arrow)"}
            />
          ))}
        </svg>

        {/* Sized to fit rather than to breathe. At gap-24 with the old
            column widths this diagram was 1280px wide, inside a page column
            that maxes out at 1152 - so it scrolled horizontally on every
            screen ever made, including a 5K one, and "see the whole fleet at
            a glance" was never actually on offer. It now comes to 960px
            (864 of columns + 3 x 32 of gap), which fits a 1440-wide window
            with room to spare and a 1280-wide one exactly; the extra room on
            a wider display goes into wider columns and longer arrows, never
            into making the default case scroll again. */}
        <div className="relative flex items-start gap-8 2xl:gap-16">
          {/* Column 1: how anything reaches these agents. Only channels
              that exist on at least one agent - see the header comment. */}
          <div className="flex w-56 shrink-0 flex-col justify-center gap-6 2xl:w-64">
            {overviewError && (
              <p className="text-[13px] leading-relaxed text-err">
                Couldn&apos;t load triggers — refresh to retry.
              </p>
            )}
            {!overviewError && overview && usedTriggerKinds.length === 0 && (
              <p className="text-[13px] leading-relaxed text-muted-foreground/70">
                No webhook, email or Slack trigger set up yet. Agents still run on a schedule,
                in chat, and when a coding agent calls them.
              </p>
            )}
            {usedTriggerKinds.map((kind) => {
              const usage = triggerUsage.get(kind);
              if (!usage) return null;
              const Icon = TRIGGER_ICON[kind];
              return (
                <div key={kind} ref={registerNode(triggerNode(kind))}>
                  <div className="rounded-lg w-full border border-border-strong bg-card p-4 text-left shadow-[4px_4px_0px_0px_var(--color-foreground)]">
                    <div className="mb-2 flex items-center gap-3">
                      <IconChip icon={Icon} />
                      <p className="truncate font-sans text-sm font-bold">
                        {TRIGGER_LABEL[kind]}
                      </p>
                    </div>
                    {/* Whether anything will actually happen, not whether a
                        row exists - the distinction the rest of the product
                        left invisible. */}
                    <Badge tone={usage.tripped ? "err" : usage.live ? "ok" : "neutral"}>
                      {usage.tripped
                        ? "Stopped — rate limit"
                        : usage.live
                          ? "Live"
                          : "Set up, switched off"}
                    </Badge>
                    <p className="mt-2 font-mono text-[11px] text-muted-foreground">
                      {usage.agents.length === 1 ? "1 agent" : `${usage.agents.length} agents`}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Column 2: Agents */}
          <div className="flex w-64 shrink-0 flex-col gap-6 2xl:w-72">
            {agents.map((a) => {
              const cfg = configs[a.name];
              const statusBadge =
                a.status === "destroying" ? (
                  <Badge tone="wait">Cleanup stuck</Badge>
                ) : a.status === "archived" ? (
                  <Badge tone="neutral">Archived</Badge>
                ) : (
                  <Badge tone="ok">Active</Badge>
                );
              return (
                <div key={a.name} ref={registerNode(agentNode(a.name))}>
                  <button
                    onClick={() => router.push(agentTabHref(a.name))}
                    className="card-hover-effect w-full bg-card p-4 text-left"
                  >
                    <div className="mb-2 flex items-center gap-3">
                      {/* The agent's own face where a generic robot glyph
                          was. A fleet graph is a picture of WHICH agents
                          there are, and every node wearing the same icon was
                          the one thing it could not show. */}
                      <LiveBlobatar
                        seed={agentSeed(teamSlug, a.name)}
                        size={40}
                        // An agent mid-turn is the one thing on this diagram
                        // worth moving on its own: everything else here is
                        // structure, and this is the node that is busy.
                        motion={a.currentStage ? "always" : "hover"}
                        pinned={a.currentStage ? thinking : undefined}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p className="font-sans text-base font-bold leading-tight">{a.displayName}</p>
                          {a.isPrimary && <Badge tone="neutral">Primary</Badge>}
                        </div>
                        <p className="truncate text-[13px] text-muted-foreground">
                          {a.name}
                        </p>
                      </div>
                    </div>

                    <div className="mb-2">{statusBadge}</div>

                    {/* Was the hardcoded string "Model: team default",
                        which claimed to report a setting while reading
                        nothing. The team's key used to be shown on the Team
                        node this column replaced, so it lands here instead -
                        on the thing that actually uses it. */}
                    <div className="mb-2 flex items-center gap-1.5 border-t border-border pt-2 font-mono text-[11px] text-muted-foreground">
                      <Cpu className="h-3 w-3 shrink-0" />
                      {llmLabel ? (
                        <span className="truncate">{llmLabel}</span>
                      ) : connections ? (
                        <span className="text-warn">No model key connected</span>
                      ) : (
                        <span className="text-muted-foreground/70">Loading…</span>
                      )}
                    </div>

                    {cfg === "loading" && (
                      <p className="text-[13px] text-muted-foreground/70">Loading schedule…</p>
                    )}
                    {cfg && cfg !== "loading" && cfg !== "error" && (
                      <div className="space-y-1">
                        {cfg.tasks.length === 0 && (
                          <p className="font-mono text-[11px] text-muted-foreground/70">No scheduled tasks</p>
                        )}
                        {cfg.tasks.slice(0, 3).map((t) => (
                          <div key={t.id} className="flex items-center gap-1.5 font-mono text-[11px] text-foreground/70">
                            <Clock className="h-3 w-3 shrink-0 text-muted-foreground/70" />
                            <span
                              className={cn(
                                "h-1.5 w-1.5 shrink-0 rounded-full",
                                t.enabled ? "bg-ok" : "bg-muted-foreground/40",
                              )}
                            />
                            <span className="truncate">{t.schedule}</span>
                          </div>
                        ))}
                        {cfg.tasks.length > 3 && (
                          <p className="font-mono text-[11px] text-muted-foreground/70">+{cfg.tasks.length - 3} more</p>
                        )}
                      </div>
                    )}
                  </button>
                </div>
              );
            })}

            <div ref={registerNode(ADD_NODE)}>
              <button
                onClick={onAddAgent}
                className="flex w-full items-center justify-center gap-2 border-2 border-dashed border-border-strong bg-transparent p-4 text-[13px] text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
              >
                <Plus className="h-4 w-4" />
                Add agent
              </button>
            </div>
          </div>

          {/* Column 3: bucket-A tools (paste-a-key, team-shared) in use */}
          <div className="flex w-48 shrink-0 flex-col justify-center gap-6 2xl:w-56">
            {sortedToolIds.length === 0 && (
              <p className="font-mono text-xs text-muted-foreground/70">No tools enabled on any agent yet.</p>
            )}
            {sortedToolIds.map((id) => (
              <div key={id} ref={registerNode(toolNode(id))}>
                <button
                  onClick={() => router.push(toolHref(id))}
                  className="card-hover-effect w-full bg-card p-4 text-left"
                >
                  <div className="mb-2 flex items-center gap-3">
                    <IconChip icon={Cable} />
                    <p className="truncate font-sans text-sm font-bold">{toolLabel(id)}</p>
                  </div>
                  <Badge tone={toolConnected(id) ? "ok" : "wait"}>
                    {toolConnected(id) ? "Connected" : "Not connected"}
                  </Badge>
                </button>
              </div>
            ))}
          </div>

          {/* Column 4: bucket-B vendor MCP servers, real per-agent edges -
              a vendor can be connected on more than one agent, so unlike a
              tool node this one has no single agent page to link to; it's
              informational only (label + which agents use it). */}
          <div className="flex w-48 shrink-0 flex-col justify-center gap-6 2xl:w-56">
            {overviewError && (
              <p className="font-mono text-xs text-err">
                Couldn&apos;t load vendor connections — refresh to retry.
              </p>
            )}
            {sortedVendorIds.length === 0 && !overviewError && (
              <p className="font-mono text-xs text-muted-foreground/70">No vendors connected on any agent yet.</p>
            )}
            {sortedVendorIds.map((id) => {
              const usedBy = agents.filter((a) => agentVendors(a.name).some((v) => v.id === id));
              // The badge used to read "Connected on <agent>", which restated
              // the edge already drawn to that agent and said nothing about
              // whether the connection works. What matters is health: a
              // vendor can be connected and advertising its tools while the
              // OAuth grant behind it is dead, which is the failure that used
              // to go unnoticed for an unknown length of time. Which agents
              // use it is still here, demoted to the line underneath.
              const broken = agents.filter((a) =>
                agentVendors(a.name).some((v) => v.id === id && v.broken),
              );
              return (
                <div key={id} ref={registerNode(vendorNode(id))}>
                  <div className="rounded-lg w-full border border-border-strong bg-card p-4 text-left shadow-[4px_4px_0px_0px_var(--color-foreground)]">
                    <div className="mb-2 flex items-center gap-3">
                      <IconChip icon={broken.length > 0 ? AlertTriangle : Cable} />
                      <p className="truncate font-sans text-sm font-bold">{vendorLabels.get(id) ?? id}</p>
                    </div>
                    <Badge tone={broken.length > 0 ? "err" : "ok"}>
                      {broken.length > 0 ? "Sign-in expired — reconnect" : "Working"}
                    </Badge>
                    <p className="mt-2 truncate font-mono text-[11px] text-muted-foreground">
                      {usedBy.length === 1
                        ? usedBy[0].displayName
                        : `${usedBy.length} agents`}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
