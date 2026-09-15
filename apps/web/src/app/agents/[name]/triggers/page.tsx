"use client";

import { AgentTabShell } from "@/components/app/agent-tab";
import { SectionHeader } from "@/components/app/app-shell";
import { EmailTrigger } from "@/components/app/email-trigger";
import { MailboxTool } from "@/components/app/mailbox-tool";
import { WebhookTrigger } from "@/components/app/webhook-trigger";
import { Card } from "@/components/ui/card";

// Every way something OUTSIDE Stranded can start a run on this agent.
//
// SLACK IS DELIBERATELY NOT RENDERED HERE (15 Sep 2026), and deliberately not
// deleted either. `slack-trigger.tsx`, the agent Worker's `agent_slack*`
// tables, the signature verification, the event routing and the rate window
// all stay exactly where they are and keep working for anyone who already set
// it up - what is gone is the entry point for setting up a new one, because
// the flow needs work before it is worth putting in front of anyone. Hiding
// the UI and keeping the code is the honest version of "later": no migration,
// no data loss, and nothing to rebuild when it comes back.
//
// Do not "tidy up" the unused component or the server routes it talks to.

export default function AgentTriggersPage() {
  return (
    <AgentTabShell
      tab="Triggers"
      description="Ways in. Each one starts a run without anybody opening a chat window, so each one is also a way to spend your model key — every trigger has its own rate window."
    >
      {(ctx) => (
        <div className="space-y-6">
          <Card className="p-6">
            <SectionHeader label="Webhook" />
            <WebhookTrigger agentName={ctx.name} canManage={ctx.canManage} />
          </Card>

          <Card className="p-6">
            <SectionHeader label="Email" />
            <EmailTrigger agentName={ctx.name} canManage={ctx.canManage} />
            {/* The other half of email, in the same card on purpose - both are
                read-only, one arrives and one is polled. See mailbox-tool.tsx
                for why it stopped being a "tool" on two other screens. */}
            <MailboxTool agentName={ctx.name} canManage={ctx.canManage} />
          </Card>
        </div>
      )}
    </AgentTabShell>
  );
}
