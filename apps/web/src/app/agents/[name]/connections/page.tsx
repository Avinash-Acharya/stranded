"use client";

import { Inbox } from "lucide-react";
import { AgentTabShell } from "@/components/app/agent-tab";
import { SectionHeader } from "@/components/app/app-shell";
import { ConnectionGuide, PerAgentConnectionNote } from "@/components/app/connection-guide";
import { BrowserAccessCard } from "@/components/app/browser-access-card";
import { EndUserMcpToggle } from "@/components/app/end-user-mcp-toggle";
import { MailboxTool } from "@/components/app/mailbox-tool";
import { SandboxAccessCard } from "@/components/app/sandbox-access-card";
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
// THE IMAP MAILBOX MOVED HERE FROM TRIGGERS (22 Sep 2026), and the move is a
// correction of a taxonomy, not a tidy-up. It sat under the Email card on the
// Triggers tab on the argument that the two halves of email belong together -
// one arrives, one is polled, both read-only. True, and still the wrong page:
// a trigger is something that STARTS a run, and a mailbox the agent reads
// during a run starts nothing. It is an account the agent signs into, which
// is what every other card on this page is. The pairing it lost is worth less
// than the rule it was breaking - a builder looking for "what can this agent
// reach" had to know that one of the answers was filed under how it wakes up.
//
// Its two scopes are unchanged and still genuinely different: the CREDENTIAL
// is team-wide (bucket A, in the team vault), the TOOL is per agent
// (`agent_profile.tools`). mailbox-tool.tsx says so on the card.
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
          {/* ABOVE the named vendors, below inbound access (18 Sep 2026).
              The order on this tab is the order the questions get asked:
              who may reach this agent, how far it may reach on its own, then
              which specific services it may sign in to. Web access is the
              unnamed one and the one with no credential to connect, so it
              reads wrong sitting inside a list of Connect buttons.

              `?? "off"` because an older agent Worker answers this GET
              without the field at all, and an undefined rung must render as
              no access rather than as a blank radio group. */}
          <BrowserAccessCard
            agentName={ctx.name}
            access={ctx.config.browserAccess ?? "off"}
            allowedHosts={ctx.config.egressHosts ?? []}
            canManage={ctx.canManage}
            onSaved={ctx.invalidate}
          />
          {/* Only when the TEAM holds the add-on. Not drawn-and-disabled:
              a greyed switch with "upgrade to unlock" beside it is the
              upsell this product has refused to draw since
              end-user-schedules.tsx, and a builder who could grant it
              without the add-on would get an agent carrying a tool that
              always refuses - which reads as our bug rather than as
              something they have not got. */}
          {ctx.config.sandboxAddon && (
            <SandboxAccessCard
              agentName={ctx.name}
              enabled={ctx.config.sandboxAccess ?? false}
              canManage={ctx.canManage}
              onSaved={ctx.invalidate}
            />
          )}
          <Card className="mb-6 p-6">
            <SectionHeader label="Mailbox" icon={Inbox} />
            <MailboxTool agentName={ctx.name} canManage={ctx.canManage} />
          </Card>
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
