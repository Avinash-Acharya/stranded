"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlanTierGrid } from "@/components/app/customer-billing";
import { CustomerAgentShell } from "@/components/app/customer-agent-shell";
import { AgentChat, type BalanceFrame } from "@/components/app/agent-chat";
import { LowBalanceStrip, usePlans, useTopUp } from "@/components/app/top-up";
import {
  AgentChangeStrip,
  agentChangesKey,
} from "@/components/app/agent-change-notice";
import {
  MY_AGENTS_QUERY_KEY,
  fetchMyAgents,
  fetchMyConnections,
  myConnectionsKey,
} from "@/lib/my-agents-client";
import { isLowBalance } from "@/lib/plans";

// THE CONVERSATION, WHICH IS THE PRODUCT (17 Sep 2026).
//
// It used to live on the public `/<team>/<agent>` URL, which is now that
// agent's listing - the page a stranger reads before deciding to use it. This
// is where somebody who has already decided goes, and it is the landing tab of
// their dashboard for that agent, because everything else here exists to serve
// it.
//
// DELIBERATELY WITHOUT A PageHeader. The sidebar already carries the agent's
// name and its operator on every tab; repeating them above the transcript
// would spend the top fifth of the screen restating what is two inches to the
// left, on the one page in the product that wants vertical room more than any
// other.
//
// The connections read is the same cached query the Connections tab uses, so landing
// here and going there costs one request between them. It is what lets this
// page say "connect your accounts first" at the moment it is true rather than
// leaving somebody to discover it from an agent that answers every question
// with an apology.

export default function CustomerAgentChatPage() {
  const params = useParams<{ team: string; agent: string }>();
  const team = params.team;
  const agentName = params.agent;

  const queryClient = useQueryClient();
  const { data: teams } = useQuery({ queryKey: MY_AGENTS_QUERY_KEY, queryFn: fetchMyAgents });
  const agent = teams?.find((t) => t.slug === team)?.agents.find((a) => a.name === agentName);

  const connectionsQuery = useQuery({
    queryKey: myConnectionsKey(team, agentName),
    queryFn: () => fetchMyConnections(team, agentName),
  });
  const pending = connectionsQuery.data?.pending ?? 0;

  // THE METER (slice 4). Two sources, deliberately, because they answer two
  // different questions:
  //
  //   - The QUERY answers "what do I have right now", on arrival, before a
  //     single message is sent. Somebody with three runs left should see that
  //     when they open the page, not after they have spent one finding out.
  //   - The FRAME answers "what did that last turn leave me", live over the
  //     socket the conversation is already using, with no polling.
  //
  // The frame wins when both exist: it is newer by construction, since it is
  // emitted by the turn that changed the number.
  const balanceQuery = useQuery({
    queryKey: ["my-agent-allowance", team, agentName],
    queryFn: async () => {
      const res = await fetch(
        `/api/me/allowance?team=${encodeURIComponent(team)}&agent=${encodeURIComponent(agentName)}`,
      );
      const body = (await res.json().catch(() => ({}))) as {
        metered?: boolean;
        remaining?: number;
        granted?: number;
        everGranted?: boolean;
        error?: string;
      };
      if (!res.ok || body.error) throw new Error(body.error ?? "Could not read your balance.");
      return body;
    },
    // Skipped entirely on an agent that does not charge, which is most of
    // them: the roster read this page already does carries the flag, so
    // there is no page-load cost at all for a free agent.
    enabled: agent?.metered === true,
    staleTime: 0,
    refetchOnWindowFocus: true,
    // A billing read failing must never be what stops somebody talking to an
    // agent they have already paid for. The strip simply does not appear.
    retry: false,
  });
  const [live, setLive] = useState<BalanceFrame | null>(null);

  const metered = agent?.metered === true && balanceQuery.data?.metered !== false;
  const remaining = live?.remaining ?? balanceQuery.data?.remaining;
  const granted = live?.granted ?? balanceQuery.data?.granted;
  // "Low" is computed agent-side and carried on the frame, so the refusal,
  // the dashboard and this strip cannot disagree about the word. `isLowBalance`
  // is this app's copy of the same rule, used only for the moment before the
  // first frame arrives - see its own note on why the two are separate.
  const low =
    live?.low ??
    (metered && typeof remaining === "number" && typeof granted === "number"
      ? isLowBalance(remaining, granted)
      : false);

  // Only fetched for somebody who is actually running low - see useTopUp.
  const topUp = useTopUp(team, agentName, low);

  // THE PAYWALL (25 Sep 2026). A customer who has never held a plan on a
  // charging agent is shown the plans INSTEAD of the conversation. Until now
  // they got the composer, typed "hi", and learned from the agent's refusal
  // that it costs money - which read as "it let me in without paying". The
  // agent still refuses on its own (`admitTurn`); this is the first
  // impression, not the gate.
  const noPlan =
    metered &&
    !agent?.suspended &&
    balanceQuery.data?.everGranted === false &&
    (live?.remaining ?? balanceQuery.data?.remaining) === 0;
  const plans = usePlans(team, agentName, noPlan).data?.plans;
  const operator = teams?.find((t) => t.slug === team)?.name ?? "its operator";

  return (
    <CustomerAgentShell team={team} agent={agentName} pendingConnections={pending}>
      {/* A COLUMN THE HEIGHT OF THE VIEWPORT, with the notices at fixed size
          and the conversation taking whatever is left (18 Sep 2026).

          It used to be an ordinary `PageBody` and the chat named its own
          `h-[calc(100vh-13rem)]`, which is only right when nothing is above
          it. A suspended agent, an unfinished setup and a low balance are
          three notices that can all be on screen at once, and each one pushed
          the composer further below the fold - on the page where the composer
          is the entire point.

          `dvh` rather than `vh` because a phone's address bar is part of the
          viewport by the `vh` definition and not by the visible one, which is
          the difference between the Send button being on screen and under
          Safari's toolbar. The subtraction is `main`'s own padding:
          pt-20/pb-16 on a phone, pt-10/pb-16 from md up. */}
      {/* EDGE TO EDGE since 23 Sep 2026: the shell drops its padding on this
          page (`bleed`), so the height is the viewport minus the phone bar
          (49px) or the desktop top bar (52px). The notices keep a padded,
          centred column of their own. */}
      <div className="flex h-[calc(100dvh-49px)] min-h-[30rem] w-full flex-col md:h-[calc(100dvh-52px)]">
        <div className="mx-auto w-full max-w-3xl px-4 empty:hidden [&>*]:mb-0 [&>*]:mt-3">
        {agent?.suspended && (
          <p
            role="alert"
            className="mb-6 flex items-start gap-2 rounded-lg border border-err-line bg-err-soft px-4 py-3 text-[13px] leading-relaxed text-err"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              This agent has been suspended and is not currently available. Its operator can tell
              you more — Stranded does not pass on the reason.
            </span>
          </p>
        )}

        {/* Accounts still owed are asked for INSIDE the conversation now
            (customer-connect-card.tsx, 23 Sep 2026), so there is no strip
            for them up here. */}

        {/* ABOVE THE BALANCE WARNING, AND THAT ORDER IS DELIBERATE. "The
            operator changed what this agent may do with your accounts" is a
            question about consent; "you are running low on runs" is a
            question about money. Somebody with both on screen should read the
            first one first. */}
        {!agent?.suspended && <AgentChangeStrip team={team} agent={agentName} />}

        {/* Below the setup prompt and above the transcript. A customer with
            both problems has to solve the accounts one first - an agent with
            no data to work on is not worth buying runs for. */}
        {low && typeof remaining === "number" && !agent?.suspended && (
          <LowBalanceStrip remaining={remaining} team={team} agent={agentName} topUp={topUp} />
        )}

        </div>

        {/* `min-h-0` is what lets this shrink below its content and hand the
            overflow to the transcript's own scroll pane, instead of growing
            the column past the height set above. */}
        {noPlan ? (
          <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-10">
            <h2 className="text-lg font-semibold tracking-tight">
              Pick a plan to start using {agent?.displayName ?? agentName}
            </h2>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              {operator} charges for this agent. You pay them on their own checkout; Stranded
              never sees your card. Your runs appear here as soon as the payment arrives.
            </p>
            {plans && plans.length > 0 ? (
              <PlanTierGrid plans={plans} operator={operator} />
            ) : (
              <p className="text-sm text-foreground/80">
                {agent?.pricingNote || "Its operator has not listed their plans yet."}
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={balanceQuery.isFetching}
              onClick={() => void balanceQuery.refetch()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              I have paid - check again
            </Button>
          </div>
        ) : (
        <div className="min-h-0 flex-1">
          <AgentChat
            teamSlug={team}
            agentName={agentName}
            title={agent?.displayName ?? agentName}
            onBalance={setLive}
            // The live half of the change notice. The frame says only "it
            // moved"; the strip re-reads the stored list, so the wording a
            // customer sees never comes off a socket.
            onAgentChanged={() => {
              void queryClient.invalidateQueries({ queryKey: agentChangesKey(team, agentName) });
            }}
            // A FIRST VISIT (26 Sep 2026). The roster lists only agents this
            // customer already holds an instance of, and the instance is made
            // by this very connection - so on a first visit `agent` is unknown,
            // nothing here knows the agent charges, and the plan wall above
            // could not show. Re-read the roster once the socket is up.
            onOpen={() => {
              if (!agent) void queryClient.invalidateQueries({ queryKey: MY_AGENTS_QUERY_KEY });
            }}
            // The operator's upload grant, off the roster read this page
            // already makes. A hint only - the agent re-reads the real grant
            // on every turn and strips anything that arrives without it.
            allowAttachments={agent?.uploadsEnabled === true}
            // Whose product this is, under its name in the chat's own header.
            operator={teams?.find((t) => t.slug === team)?.name}
            // THE GEAR'S MENU (21 Sep 2026). The agent's own pages left the
            // sidebar - see `customer-shell.tsx` - and hang off the
            // conversation they are about. Same grants, same
            // `customerAgentTabs`, so the gear and the strip at the top of
            // those pages can never disagree about which exist.
            grants={{
              schedules: agent?.schedulesEnabled === true,
              install: agent?.installEnabled === true,
              webhooks: agent?.webhooksEnabled === true,
              metered: agent?.metered === true,
              editor: agent?.mcpEnabled === true,
            }}
            pendingConnections={pending}
          />
        </div>
        )}
      </div>
    </CustomerAgentShell>
  );
}
