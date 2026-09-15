"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Cable, Globe, Mail, MessageSquare, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { SkeletonEntries } from "@/components/ui/skeleton";
import {
  CONNECTIONS_OVERVIEW_QUERY_KEY,
  agentTriggers,
  fetchConnectionsOverview,
  type AgentConnections,
  type TriggerKind,
} from "@/lib/connections-overview";

// "What is connected, and on which agent" - the whole team, on one screen.
//
// This is the answer to a real and long-standing complaint: an agent's
// connections were invisible anywhere except that agent's own page. Not an
// oversight in the UI so much as an absence in the data - there is no
// team-level table of connections, because triggers are rows in each agent's
// own Durable Object and vendor connections are live MCP client state inside
// it. Nothing could show them without asking every agent, so nothing did.
// lib/connections-overview.ts carries the fan-out that now does.
//
// Read-only on purpose. Every connection is created, enabled and revoked on
// the agent that owns it - "which agent is this for" is unambiguous there
// and was exactly the ambiguity that made the old team-wide vendor section
// silently address the primary agent and nothing else. This screen answers
// "what does my team have", then links you to the one place that can change
// it.

const TRIGGER_ICON: Record<TriggerKind, LucideIcon> = {
  webhook: Globe,
  email: Mail,
  slack: MessageSquare,
};

function AgentCard({ agent }: { agent: AgentConnections }) {
  const triggers = agentTriggers(agent);
  const href = `/agents/${encodeURIComponent(agent.name)}`;
  const nothing = triggers.length === 0 && agent.vendors.length === 0;

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={href} className="font-sans text-base font-bold underline-offset-4 hover:underline">
          {agent.displayName}
        </Link>
        {agent.isPrimary && <Badge tone="neutral">Primary</Badge>}
        <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
          {agent.name}
        </span>
      </div>

      {nothing && (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Nothing inbound is set up on this agent yet — it runs on its schedule, in chat, and
          when a coding agent calls it.{" "}
          <Link href={href} className="text-foreground underline underline-offset-4">
            Add a trigger
          </Link>
          .
        </p>
      )}

      {triggers.length > 0 && (
        <div className="mb-4">
          <p className="mb-2 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
            Ways in
          </p>
          <div className="space-y-2">
            {triggers.map((t) => {
              const Icon = TRIGGER_ICON[t.kind];
              return (
                <div key={t.kind} className="flex items-start gap-2">
                  <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-sans text-[13px] font-bold">{t.label}</span>
                      {/* The distinction this screen exists for: set up is
                          not the same as will-actually-fire, and a trigger
                          someone believes is live and is not is precisely
                          what goes unnoticed for weeks. */}
                      {t.tripped ? (
                        <Badge tone="err">Stopped — rate limit</Badge>
                      ) : t.live ? (
                        <Badge tone="ok">Live</Badge>
                      ) : (
                        <Badge tone="neutral">Off</Badge>
                      )}
                    </div>
                    {t.detail && (
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {t.detail}
                      </p>
                    )}
                    <p className="font-mono text-[11px] text-muted-foreground/70">
                      {t.lastFiredAt
                        ? `Last fired ${new Date(t.lastFiredAt).toLocaleString()}`
                        : "Never fired"}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {agent.vendors.length > 0 && (
        <div>
          <p className="mb-2 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
            Tools it can use
          </p>
          <div className="flex flex-wrap gap-2">
            {agent.vendors.map((v) => (
              <span
                key={v.id}
                className="inline-flex items-center gap-1.5 border border-border bg-sunken px-2 py-1 font-mono text-[11px]"
              >
                {v.broken ? (
                  <AlertTriangle className="h-3 w-3 shrink-0 text-err" aria-hidden />
                ) : (
                  <Cable className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
                )}
                <span className={v.broken ? "text-err" : undefined}>{v.label}</span>
                {v.broken && <span className="text-err">· needs reconnect</span>}
              </span>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

export function ConnectionsOverview() {
  const { data, error, isPending } = useQuery({
    queryKey: CONNECTIONS_OVERVIEW_QUERY_KEY,
    queryFn: fetchConnectionsOverview,
  });

  if (isPending) return <SkeletonEntries count={2} />;

  if (error) {
    return (
      <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
        {error instanceof Error ? error.message : "Couldn't load connections — try again."}
      </p>
    );
  }

  if (!data || data.length === 0) {
    return (
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        No agents yet — connections live on an agent.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {[...data]
        .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
        .map((agent) => (
          <AgentCard key={agent.name} agent={agent} />
        ))}
    </div>
  );
}
