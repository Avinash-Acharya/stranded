"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CustomerAgentShell } from "@/components/app/customer-agent-shell";
import { PageBody, PageHeader } from "@/components/app/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { EndUserSchedules } from "@/components/app/end-user-schedules";
import { MY_AGENTS_QUERY_KEY, fetchMyAgents } from "@/lib/my-agents-client";
import { customerAgentHref } from "@/lib/customer-nav";

// WORK THIS AGENT DOES FOR YOU WITHOUT YOU ASKING (17 Sep 2026).
//
// A tab of its own, lifted out of the foot of Setup. What was wrong with
// living there was not the grouping - arming a schedule really is worth
// nothing until the accounts it runs on are connected - but the visibility:
// the section rendered only when the operator had granted
// `end_user_schedules`, below a connections list of unbounded length, with
// nothing anywhere else on the customer's side acknowledging that the grant
// existed. A builder could switch the feature on and watch nothing change.
//
// Now the GRANT DRAWS THE ROW. `customerAgentTabs` adds "Schedule" to the
// sidebar when this agent's operator offers it and leaves it out when they do
// not, which honours the original rule rather than reversing it: the rule was
// never "hide the feature", it was "never draw a control that leads to *your
// operator does not offer this*".
//
// A DIRECT VISIT WITH NO GRANT REDIRECTS rather than explaining itself. This
// page has no honest thing to say to somebody whose operator did not grant
// it: "not offered" is the upsell the nav rule exists to prevent, and saying
// nothing is a blank page. Bouncing to the conversation treats the URL as
// what it now is - an address that does not exist for this person.
//
// EVERY RULE IS STILL ENFORCED ON THE AGENT WORKER. The grant read here comes
// off the roster, which reads a registry MIRROR that can lag; the save path
// re-reads the real grant on the agent's own profile, and so does the
// scheduler at fire time. Nothing on this page is a security boundary.

export default function CustomerAgentSchedulePage() {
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
  const notOffered = !isPending && agent !== undefined && !agent.schedulesEnabled;
  useEffect(() => {
    if (notOffered) router.replace(customerAgentHref(team, agentName));
  }, [notOffered, router, team, agentName]);

  return (
    <CustomerAgentShell team={team} agent={agentName}>
      <PageHeader
        eyebrow="This agent"
        title="Schedule"
        description="Work this agent does for you on its own, on your copy of it, with the accounts you connected."
      />

      <PageBody>
        {isPending && <Skeleton className="h-40 w-full" />}
        {!isPending && agent?.schedulesEnabled && (
          <EndUserSchedules team={team} agent={agentName} />
        )}
      </PageBody>
    </CustomerAgentShell>
  );
}
