"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, Building2, Cable, Clock, Cpu, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// Fleet overview graph: the flowchart-style alternative to /agents' plain
// card grid, styled entirely in the existing Modern-Brutalist system (KB
// §14d - sharp corners, hard offset shadow via `.card-hover-effect`,
// mono-uppercase labels). Node/edge diagram influenced by n8n's canvas and
// Cloudflare's Workers overview page: a fixed, non-draggable pipeline
// (Team -> Agents -> per-agent tools) rather than a freeform canvas -
// nothing here is user-repositionable, which is what keeps a handful of
// agents reading as a diagram instead of a mess.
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
  bucketB?: { id: string; label: string; connected: boolean; state?: string | null }[];
  llm?: { provider: string; model: string } | null;
  error?: string;
};

type EdgeSpec = { from: string; to: string; dashed: boolean };
type EdgePath = EdgeSpec & { d: string };

const TEAM_NODE = "team";
const ADD_NODE = "add-agent";
const agentNode = (name: string) => `agent:${name}`;
const toolNode = (id: string) => `tool:${id}`;
const vendorNode = (id: string) => `vendor:${id}`;

function elbow(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(Math.abs(x2 - x1) * 0.5, 48);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function IconChip({ icon: Icon }: { icon: typeof Bot }) {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-foreground text-background">
      <Icon className="h-4 w-4" />
    </span>
  );
}

export function FleetGraph({
  agents,
  orgName,
  onAddAgent,
}: {
  agents: AgentRow[];
  orgName: string;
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
  // Live-caught (Aug 2026): bucket-B (vendor MCP servers) has been
  // per-agent-DO state architecturally for a while (each agent DO owns its
  // own live `this.mcp` connections and `enabled_vendors` list - see
  // vendor-connections.tsx's own header comment), but this graph kept
  // fetching one unscoped `/api/team/connections` call and bunching whatever
  // it returned (really just the primary agent's connections) into the Team
  // node as if every agent shared it. A user correctly noticed a
  // non-primary agent's real vendor connections never showed up anywhere in
  // the graph. Fetches per agent now, same shape configs (above) already
  // does for tools/tasks, and threads through to real per-agent edges below
  // instead of one shared, misleading chip list.
  const [vendorsByAgent, setVendorsByAgent] = useState<
    Record<string, ConnectionsResponse | "loading" | "error">
  >({});

  useEffect(() => {
    fetch("/api/team/connections")
      .then((res) => res.json() as Promise<ConnectionsResponse>)
      .then(setConnections)
      .catch(() => setConnections({ error: "Something went wrong — try again." }));
  }, []);

  useEffect(() => {
    const live = agents.filter((a) => a.status !== "destroying");
    setVendorsByAgent((prev) => {
      const next = { ...prev };
      for (const a of live) if (!(a.name in next)) next[a.name] = "loading";
      return next;
    });
    live.forEach((a) => {
      fetch(`/api/team/connections?agent=${encodeURIComponent(a.name)}`, { cache: "no-store" })
        .then((res) => res.json() as Promise<ConnectionsResponse>)
        .then((data) => {
          setVendorsByAgent((prev) => ({ ...prev, [a.name]: data.error ? "error" : data }));
        })
        .catch(() => setVendorsByAgent((prev) => ({ ...prev, [a.name]: "error" })));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agents.map((a) => a.name).join(",")]);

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
  // nodes - an unused-but-connected tool still lives on /connections, it
  // just doesn't earn a spot in a diagram meant to show what's really wired
  // up, not the full catalog.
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

  const sortedToolIds = useMemo(
    () =>
      [...usedToolIds].sort((a, b) => {
        const c = Number(toolConnected(b)) - Number(toolConnected(a));
        return c !== 0 ? c : toolLabel(a).localeCompare(toolLabel(b));
      }),
    [usedToolIds, toolConnected, toolLabel],
  );

  // Real per-agent vendor connections, replacing the old single team-wide
  // chip list: each agent's own `vendorsByAgent[a.name].bucketB` already
  // carries that specific agent's `connected` state directly (per-agent MCP
  // state, not a shared flag) - no separate lookup/indirection needed the
  // way bucket-A's `toolConnected` requires (that one's genuinely team-wide,
  // this one already carries its own answer per agent).
  const agentVendors = useCallback(
    (name: string) => {
      const v = vendorsByAgent[name];
      if (v === "loading" || v === "error" || !v) return [];
      return v.bucketB?.filter((b) => b.connected) ?? [];
    },
    [vendorsByAgent],
  );

  // Only a vendor actually connected on at least one agent earns a node -
  // same "what's really wired up, not the full catalog" reasoning
  // sortedToolIds (above) already follows for bucket-A.
  const vendorLabels = useMemo(() => {
    const labels = new Map<string, string>();
    for (const a of agents) {
      for (const v of agentVendors(a.name)) if (!labels.has(v.id)) labels.set(v.id, v.label);
    }
    return labels;
  }, [agents, agentVendors]);
  const sortedVendorIds = useMemo(
    () => [...vendorLabels.keys()].sort((a, b) => (vendorLabels.get(a) ?? a).localeCompare(vendorLabels.get(b) ?? b)),
    [vendorLabels],
  );

  // Live-caught (Sep 2026): agentVendors() above returns [] for an agent
  // whose per-agent fetch failed exactly the same as one that genuinely has
  // no vendors connected - a real GitHub connection went silently missing
  // from this column with nothing on screen saying why. This is the
  // difference the empty-state message below now checks for, not a
  // behaviour change to agentVendors itself.
  const vendorLoadErrorAgents = useMemo(
    () => agents.filter((a) => a.status !== "destroying" && vendorsByAgent[a.name] === "error"),
    [agents, vendorsByAgent],
  );

  const edgeSpecs = useMemo<EdgeSpec[]>(() => {
    const specs: EdgeSpec[] = [];
    for (const a of agents) {
      specs.push({ from: TEAM_NODE, to: agentNode(a.name), dashed: a.status === "destroying" });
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
    specs.push({ from: TEAM_NODE, to: ADD_NODE, dashed: true });
    return specs;
  }, [agents, configs, sortedToolIds, toolConnected, agentVendors]);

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
          {/* Column 1: Team */}
          <div
            className="flex w-56 shrink-0 flex-col justify-center 2xl:w-64"
            style={{ minHeight: 1 }}
          >
            <div
              ref={registerNode(TEAM_NODE)}
              className="rounded-lg border border-border-strong bg-card p-4 shadow-[4px_4px_0px_0px_var(--color-foreground)]"
            >
              <div className="mb-3 flex items-center gap-3">
                <IconChip icon={Building2} />
                <div className="min-w-0">
                  <p className="truncate font-sans text-base font-bold">{orgName}</p>
                  <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Team</p>
                </div>
              </div>

              <div className="mb-3 flex items-center gap-2 border-t border-border pt-3">
                <Cpu className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                {llmLabel ? (
                  <span className="truncate font-mono text-xs text-foreground/80">{llmLabel}</span>
                ) : connections ? (
                  <button
                    onClick={() => router.push("/connections")}
                    className="font-mono text-xs text-warn underline-offset-4 hover:underline"
                  >
                    No LLM key — connect one
                  </button>
                ) : (
                  <span className="font-mono text-xs text-muted-foreground/70">Loading…</span>
                )}
              </div>

              <button
                onClick={() => router.push("/connections")}
                className="mt-3 block w-full text-left font-mono text-[11px] uppercase tracking-widest text-muted-foreground underline-offset-4 hover:underline"
              >
                Manage connections →
              </button>
            </div>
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
                    onClick={() => router.push(`/agents/${encodeURIComponent(a.name)}`)}
                    className="card-hover-effect w-full bg-card p-4 text-left"
                  >
                    <div className="mb-2 flex items-center gap-3">
                      <IconChip icon={Bot} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p className="font-sans text-base font-bold leading-tight">{a.displayName}</p>
                          {a.isPrimary && <Badge tone="neutral">Primary</Badge>}
                        </div>
                        <p className="truncate font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                          {a.name}
                        </p>
                      </div>
                    </div>

                    <div className="mb-2">{statusBadge}</div>

                    <div className="mb-2 flex items-center gap-1.5 border-t border-border pt-2 font-mono text-[11px] text-muted-foreground">
                      <Cpu className="h-3 w-3 shrink-0" />
                      <span>Model: team default</span>
                    </div>

                    {cfg === "loading" && (
                      <p className="font-mono text-[11px] text-muted-foreground/70">Loading schedule…</p>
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
                className="flex w-full items-center justify-center gap-2 border-2 border-dashed border-border-strong bg-transparent p-4 font-mono text-xs uppercase tracking-widest text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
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
                  onClick={() => router.push("/connections")}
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
            {vendorLoadErrorAgents.length > 0 && (
              <p className="font-mono text-xs text-err">
                Couldn&apos;t load{" "}
                {vendorLoadErrorAgents.length === 1
                  ? `${vendorLoadErrorAgents[0].displayName}'s`
                  : `${vendorLoadErrorAgents.length} agents'`}{" "}
                vendor connections — refresh to retry.
              </p>
            )}
            {sortedVendorIds.length === 0 && vendorLoadErrorAgents.length === 0 && (
              <p className="font-mono text-xs text-muted-foreground/70">No vendors connected on any agent yet.</p>
            )}
            {sortedVendorIds.map((id) => {
              const usedBy = agents.filter((a) => agentVendors(a.name).some((v) => v.id === id));
              return (
                <div key={id} ref={registerNode(vendorNode(id))}>
                  <div className="rounded-lg w-full border border-border-strong bg-card p-4 text-left shadow-[4px_4px_0px_0px_var(--color-foreground)]">
                    <div className="mb-2 flex items-center gap-3">
                      <IconChip icon={Cable} />
                      <p className="truncate font-sans text-sm font-bold">{vendorLabels.get(id) ?? id}</p>
                    </div>
                    <Badge tone="ok">
                      {usedBy.length === 1 ? `Connected on ${usedBy[0].displayName}` : `Connected on ${usedBy.length} agents`}
                    </Badge>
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
