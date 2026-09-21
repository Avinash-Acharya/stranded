"use client";

import { AgentTabShell } from "@/components/app/agent-tab";
import { SectionHeader } from "@/components/app/app-shell";
import { EmailTrigger } from "@/components/app/email-trigger";
import { MailboxTool } from "@/components/app/mailbox-tool";
import { SlackTrigger } from "@/components/app/slack-trigger";
import { WebhookTrigger } from "@/components/app/webhook-trigger";
import { Card } from "@/components/ui/card";

// Every way something OUTSIDE Stranded can start a run on this agent.
//
// SLACK CAME BACK ON 21 SEP 2026, in a different shape. It was hidden on
// 15 Sep - the code left in place, only the entry point removed - because the
// flow it offered was the wrong one: one Stranded-owned Slack app that a
// builder installed into their own workspace, which is an internal-tool
// feature on a product whose users are somebody else's customers. What ships
// now is the operator's OWN app, registered here once, and a one-click install
// their customers can run against their own workspace. `slack-trigger.tsx` has
// the full account.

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

          {/* Last of the three, and the only one with setup before it works:
              the other two are a URL we mint, this one needs an app the
              builder registers at api.slack.com first. */}
          <Card className="p-6">
            <SectionHeader label="Slack" />
            <SlackTrigger agentName={ctx.name} canManage={ctx.canManage} />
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
