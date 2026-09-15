"use client";

import { AgentTabShell } from "@/components/app/agent-tab";
import { AgentAnalytics } from "@/components/app/agent-analytics";
import { Card } from "@/components/ui/card";

export default function AgentAnalyticsPage() {
  return (
    <AgentTabShell
      tab="Analytics"
      description="Runs, errors and token spend for this agent — yours and your customers' together, with no way to tell which customer did what."
      width="wide"
    >
      {(ctx) => (
        <Card className="p-6">
          <AgentAnalytics agentName={ctx.name} />
        </Card>
      )}
    </AgentTabShell>
  );
}
