"use client";

import { AgentTabShell } from "@/components/app/agent-tab";
import { PricingEditor } from "@/components/app/pricing-editor";

export default function AgentPricingPage() {
  return (
    <AgentTabShell
      tab="Pricing"
      description="What a customer pays, and how much use it buys them. Your processor takes the money; we count the runs."
    >
      {(ctx) => <PricingEditor key={ctx.name} name={ctx.name} canManage={ctx.canManage} />}
    </AgentTabShell>
  );
}
