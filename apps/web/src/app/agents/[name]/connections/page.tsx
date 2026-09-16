"use client";

import { AgentTabShell } from "@/components/app/agent-tab";
import { ConnectionGuide, PerAgentConnectionNote } from "@/components/app/connection-guide";
import { EndUserMcpToggle } from "@/components/app/end-user-mcp-toggle";
import { VendorConnections } from "@/components/app/vendor-connections";
import { Card } from "@/components/ui/card";

// What this agent can reach, and as whom.
//
// A connection is always THIS agent's own state, never the org's - each agent
// signs in as itself, so a review agent and a deploy agent can hold two
// different GitHub accounts. That was already true and was already the reason
// the old team-wide vendor section had to go: it silently addressed the
// primary agent and nothing else. What is new is that the page finally says
// so by being the agent's own page rather than a card on a page about eleven
// other things.
//
// The org-wide `/connections` route is now "Keys" and holds model keys only,
// which is the other half of the same de-ambiguation.
//
// TWO DIRECTIONS ON ONE PAGE, and the copy keeps them apart. The card below
// is OUTBOUND - what this agent reaches. The card above it is INBOUND - the
// builder's grant over whether their CUSTOMERS may reach this agent from
// their own editor (end-user-mcp-toggle.tsx). Both are MCP and they are
// otherwise unrelated, which is why they are separate cards rather than one
// section that would have to explain which way round each control points.

export default function AgentConnectionsPage() {
  return (
    <AgentTabShell
      tab="Connections"
      description="The accounts and tools this agent can act through. Connecting here connects THIS agent — your other agents are unaffected, and each holds its own credentials."
    >
      {(ctx) => (
        <>
          <EndUserMcpToggle
            agentName={ctx.name}
            enabled={ctx.config.endUserMcp}
            canManage={ctx.canManage}
            onSaved={ctx.invalidate}
          />
          <Card className="p-6">
            {/* The explainers sit here rather than only on the org page
                because this is where connecting actually happens - a guide on
                the page someone is not on is a guide nobody reads. */}
            <PerAgentConnectionNote agentName={ctx.name} className="mb-3" />
            <ConnectionGuide className="mb-4" />
            <VendorConnections agentName={ctx.name} canManage={ctx.canManage} />
          </Card>
        </>
      )}
    </AgentTabShell>
  );
}
