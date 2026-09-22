"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import { CustomerAgentShell } from "@/components/app/customer-agent-shell";
import { PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EndUserSchedules } from "@/components/app/end-user-schedules";
import { EndUserSlack } from "@/components/app/end-user-slack";
import { EndUserWebhook } from "@/components/app/end-user-webhook";
import { MY_AGENTS_QUERY_KEY, fetchMyAgents } from "@/lib/my-agents-client";
import { customerAgentHref } from "@/lib/customer-nav";

// EVERY WAY THIS AGENT WORKS FOR YOU WITHOUT YOU OPENING THE CHAT.
//
// A tab of its own since 17 Sep 2026, lifted out of the foot of Setup. What
// was wrong with living there was not the grouping - arming a schedule really
// is worth nothing until the accounts it runs on are connected - but the
// visibility: the section rendered only when the operator had granted
// `end_user_schedules`, below a connections list of unbounded length, with
// nothing anywhere else on the customer's side acknowledging that the grant
// existed. A builder could switch the feature on and watch nothing change.
//
// Now the GRANT DRAWS THE ROW. `customerAgentTabs` adds this tab when this
// agent's operator offers something on it and leaves it out when they do not,
// which honours the original rule rather than reversing it: the rule was
// never "hide the feature", it was "never draw a control that leads to *your
// operator does not offer this*".
//
// THE CUSTOMER'S OWN WEBHOOK JOINED IT the same day - the third half, and the
// only one whose other end is a machine rather than a person. It is gated on
// `end_user_webhooks`, the fifth capability grant, and it draws itself or
// nothing exactly as the Slack card does.
//
// IT BECAME "TRIGGERS" ON 22 SEP 2026, and picked up the Slack install, which
// had been sitting at the foot of Connections underneath that same unbounded
// list - the exact placement this tab was created to fix, still being made by
// the other half of the feature. Both of these are one question in a
// customer's head ("what makes this thing run on its own?") and they were on
// two unrelated pages. The route segment stays `schedule`: it is in every
// link already handed out, the same split `setup`/"Connections" makes.
//
// EACH HALF DRAWS ITSELF OR NOTHING. Schedules are gated here on the roster's
// hint; Slack asks its own endpoint and renders nothing when the operator
// offers no install. So an operator who grants one gets one section, not one
// section and an apology for the other.
//
// A DIRECT VISIT WITH NEITHER GRANT REDIRECTS rather than explaining itself.
// This page has no honest thing to say to somebody whose operator granted
// nothing: "not offered" is the upsell the nav rule exists to prevent, and
// saying nothing is a blank page. Bouncing to the conversation treats the URL
// as what it now is - an address that does not exist for this person.
//
// EVERY RULE IS STILL ENFORCED ON THE AGENT WORKER. The grants read here come
// off the roster, which reads a registry MIRROR that can lag; the save path
// re-reads the real grant on the agent's own profile, the scheduler re-reads
// it at fire time, and the Slack callback re-reads it because a consent
// screen can be open while it is withdrawn. Nothing on this page is a
// security boundary.

export default function CustomerAgentTriggersPage() {
  const params = useParams<{ team: string; agent: string }>();
  const team = params.team;
  const agentName = params.agent;
  const router = useRouter();

  const { data: teams, isPending } = useQuery({
    queryKey: MY_AGENTS_QUERY_KEY,
    queryFn: fetchMyAgents,
  });
  const teamRow = teams?.find((t) => t.slug === team);
  const agent = teamRow?.agents.find((a) => a.name === agentName);

  // Only once the roster has actually answered. Redirecting on `undefined`
  // would bounce every visitor during the first request, including the ones
  // whose operator does offer this.
  const notOffered =
    !isPending &&
    agent !== undefined &&
    !agent.schedulesEnabled &&
    !agent.installEnabled &&
    !agent.webhooksEnabled;
  useEffect(() => {
    if (notOffered) router.replace(customerAgentHref(team, agentName));
  }, [notOffered, router, team, agentName]);

  return (
    <CustomerAgentShell team={team} agent={agentName}>
      <PageHeader
        eyebrow="This agent"
        title="Triggers"
        description="Ways this agent runs for you without you opening the chat — on your copy of it, with the accounts you connected."
      />

      <PageBody>
        {isPending && <Skeleton className="h-40 w-full" />}

        {!isPending && agent?.schedulesEnabled && (
          <Card className="mb-6 p-6">
            <SectionHeader label="Schedule" icon={CalendarClock} />
            <EndUserSchedules team={team} agent={agentName} />
          </Card>
        )}

        {/* Both ask their own endpoint and draw nothing when this operator
            has not granted them - so they are unconditional here, and the
            tab itself is what decides whether anybody arrives. */}
        <EndUserWebhook team={team} agent={agentName} />

        <EndUserSlack team={team} agent={agentName} />
      </PageBody>
    </CustomerAgentShell>
  );
}
