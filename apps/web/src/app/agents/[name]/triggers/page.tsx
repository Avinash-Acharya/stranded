"use client";

import { AgentTabShell } from "@/components/app/agent-tab";
import { SectionHeader } from "@/components/app/app-shell";
import { EmailTrigger } from "@/components/app/email-trigger";
import { EndUserWebhookToggle } from "@/components/app/end-user-webhook-toggle";
import { SlackTrigger } from "@/components/app/slack-trigger";
import { WebhookTrigger } from "@/components/app/webhook-trigger";
import { BrandMark } from "@/components/ui/brand-mark";
import { Card } from "@/components/ui/card";
import { Mail, Webhook } from "lucide-react";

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
            <SectionHeader label="Webhook" icon={Webhook} />
            <WebhookTrigger agentName={ctx.name} canManage={ctx.canManage} />
            {/* The same trigger, pointed at a customer's own instance rather
                than this one - so it belongs in this card, under the rate
                window that bounds what it costs, rather than in a card of
                its own somewhere else. */}
            <EndUserWebhookToggle
              agentName={ctx.name}
              enabled={ctx.config.endUserWebhooks}
              canManage={ctx.canManage}
              onSaved={ctx.invalidate}
            />
          </Card>

          {/* Last of the three, and the only one with setup before it works:
              the other two are a URL we mint, this one needs an app the
              builder registers at api.slack.com first. */}
          <Card className="p-6">
            {/* Slack's own mark rather than a lucide glyph - we serve it
                ourselves (brand-mark.tsx), so it costs no third-party request
                and is the artwork a builder is actually looking for. */}
            <SectionHeader
              label={
                <>
                  <BrandMark brand="slack" className="h-4 w-4" />
                  Slack
                </>
              }
            />
            <SlackTrigger agentName={ctx.name} canManage={ctx.canManage} />
          </Card>

          <Card className="p-6">
            <SectionHeader label="Email" icon={Mail} />
            <EmailTrigger agentName={ctx.name} canManage={ctx.canManage} />
          </Card>
        </div>
      )}
    </AgentTabShell>
  );
}
