"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/ui/brand-mark";
import { LocalTime } from "@/components/app/local-time";
import { SectionHeader } from "@/components/app/app-shell";
import { Card } from "@/components/ui/card";

// The customer's own Slack workspace, for one agent (21 Sep 2026).
//
// DRAWN ONLY WHEN THE OPERATOR OFFERS IT, and `offered: false` renders exactly
// nothing - not a greyed-out button, not an upsell. That is the same rule the
// Schedule tab follows and the reason `end-user-schedules.tsx` refuses to draw
// a disabled control: a customer cannot buy this, so telling them it exists
// only tells them their operator said no.
//
// The app being installed belongs to the OPERATOR, so the consent screen says
// their name. What it connects is this customer's workspace to this customer's
// own instance of the agent - their connected accounts, their memory, their
// balance - and never to the operator's.

type SlackState =
  | { agentName: string; offered: false }
  | {
      agentName: string;
      offered: true;
      connected: boolean;
      enabled: boolean;
      workspaceName: string | null;
      installedAt: string | null;
      trippedAt: string | null;
      tripReason: string | null;
      hourlyLimit: number;
      installUrl: string | null;
    };

export function mySlackKey(team: string, agent: string) {
  return ["me", "slack", team, agent] as const;
}

export function EndUserSlack({ team, agent }: { team: string; agent: string }) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: mySlackKey(team, agent),
    queryFn: async (): Promise<SlackState> => {
      const res = await fetch(
        `/api/me/slack?team=${encodeURIComponent(team)}&agent=${encodeURIComponent(agent)}`,
        { cache: "no-store" },
      );
      const body = (await res.json()) as SlackState & { error?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "Could not load Slack.");
      return body;
    },
  });

  const act = useMutation({
    mutationFn: async (action: "disconnect" | "resume") => {
      const res = await fetch("/api/me/slack", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ team, agent, action }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "That did not work.");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: mySlackKey(team, agent) });
    },
  });

  // Nothing at all while loading, on an error, or when the operator has not
  // offered it. A section that appears half a second after the page settles is
  // worse than one that was never promised.
  const data = query.data;
  if (!data || !data.offered) return null;

  return (
    // A Card since 22 Sep 2026, to sit beside the Schedule card on the
    // Triggers tab it moved to. It was a bare <section> when it lived at the
    // foot of Connections under a list of account rows.
    <Card className="p-6">
      <SectionHeader
        label={
          <>
            <BrandMark brand="slack" className="h-4 w-4" />
            Slack
          </>
        }
        action={
          data.connected ? (
            <Badge tone={data.enabled ? "ok" : "neutral"} dot={data.enabled}>
              {data.enabled ? "Connected" : "Paused"}
            </Badge>
          ) : null
        }
      />
      <p className="mb-4 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
        Add this agent to your Slack workspace and talk to it there — mention it in a channel or
        send it a direct message, and it answers in the thread. It is the same agent as the one on
        this page, with the same accounts connected and the same balance.
      </p>

      {act.error instanceof Error && (
        <p role="alert" className="mb-3 text-[13px] leading-relaxed text-err">
          {act.error.message}
        </p>
      )}

      {!data.connected ? (
        data.installUrl ? (
          // A plain link, not a fetch: this leaves for slack.com and comes back
          // through the operator's own OAuth callback.
          <a
            href={data.installUrl}
            className="inline-flex items-center rounded-lg border border-border-strong bg-foreground px-4 py-2 text-[13px] text-background transition-colors hover:bg-background hover:text-foreground"
          >
            <BrandMark brand="slack" className="mr-2 h-4 w-4" />
            Add to Slack
          </a>
        ) : null
      ) : (
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-[11px] text-muted-foreground">
              {data.workspaceName ?? "Your workspace"}
              {data.installedAt && (
                <>
                  {" · added "}
                  <LocalTime value={data.installedAt} />
                </>
              )}
            </span>
            <span className="flex items-center gap-2">
              {!data.enabled && (
                <Button
                  type="button"
                  size="sm"
                  disabled={act.isPending}
                  onClick={() => act.mutate("resume")}
                >
                  {act.isPending ? "Resuming…" : "Resume"}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={act.isPending}
                onClick={() => {
                  if (
                    confirm(
                      "Disconnect Slack? The agent stops answering in your workspace immediately, and Stranded throws away its access to it.",
                    )
                  ) {
                    act.mutate("disconnect");
                  }
                }}
              >
                {act.isPending ? "Working…" : "Disconnect"}
              </Button>
            </span>
          </div>

          {data.trippedAt && (
            <div className="mt-3 rounded-lg border border-warn-line bg-warn-soft p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-warn">
                Paused automatically
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                {data.tripReason} — on <LocalTime value={data.trippedAt} />. The cap is{" "}
                {data.hourlyLimit} messages an hour, so a busy channel cannot run through
                what you have left. Resume it whenever you are ready.
              </p>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
