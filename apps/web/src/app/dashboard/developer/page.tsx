"use client";

import { useQuery } from "@tanstack/react-query";
import { Terminal } from "lucide-react";
import { EndUserShell } from "@/components/app/end-user-shell";
import { EmptyState, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { CodingAgentSetup } from "@/components/app/coding-agents";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MY_AGENTS_QUERY_KEY, fetchMyAgents } from "@/lib/my-agents-client";
import { endUserMcpUrl } from "@/lib/mcp-end-user";
import { DIRECTORY_LINKED } from "@/lib/features";

// YOUR AGENTS, FROM YOUR EDITOR (15 Sep 2026).
//
// The customer-side mirror of the builder's own MCP setup card, and the piece
// of the dashboard that is most obviously worth having: somebody who bought a
// contract-review agent does not want to leave their editor to use it. The
// endpoint is `/api/mcp/u/<team>` and the tools behind it are theirs
// (`list_agents`, `ask_agent`, `get_usage`) - not the builder's team memory,
// not the builder's activity log, which is why it is a different endpoint and
// a different server rather than a role branch on one.
//
// ONE ENDPOINT PER OPERATOR, and this page says why rather than hiding it. An
// MCP client holds a long-lived OAuth token and never learns that anything
// changed, so there is no honest way for one URL to mean "whichever operator I
// was last looking at". Somebody using agents from three builders adds three
// servers - which also means their editor's tool list names which operator
// each one reaches, instead of three identical `ask_agent`s.
//
// `CodingAgentSetup` is reused verbatim from the builder side. It is the one
// component in this product that is genuinely role-neutral: a `claude mcp add`
// line does not care who is running the server at the other end, and keeping
// one copy means a new client (or a fixed snippet) lands on both surfaces at
// once.
//
// DEMOTED OUT OF THE SIDEBAR (18 Sep 2026), and the per-agent Developer tab
// is the primary surface now. Reported as: a customer standing inside one
// agent, wanting it in their editor, was sent to a page about every operator
// they had ever used - and the command they were handed named the operator,
// not the agent, which read as a bug rather than as the design. The per-agent
// page (`/dashboard/a/<team>/<agent>/developer`) answers the question from
// where it is asked, exists only when that agent's grant is on, and says the
// "one server per operator" sentence in the one place somebody is about to
// need it.
//
// THIS PAGE STILL EARNS ITS ROUTE, as the cross-operator summary: three
// operators means three servers, and nothing per-agent can tell you how many
// you are supposed to have added or which of them you already did. It is
// linked from `/dashboard`, which is where every cross-agent question now
// lives.

export default function DashboardDeveloperPage() {
  const { data: teams, isPending } = useQuery({
    queryKey: MY_AGENTS_QUERY_KEY,
    queryFn: fetchMyAgents,
  });

  // The public origin this page is being served from, which is also the host
  // the OAuth flow will run against. Read from the browser rather than plumbed
  // through an env var - same reasoning as feedbackUrl's own derivation, and
  // it keeps the snippets correct under `next dev` and on preview without a
  // second variable to keep in step.
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <EndUserShell>
      <PageHeader
        eyebrow="Everything"
        title="Editor access"
        description="Every operator you can reach from Claude Code, Cursor, Codex or anything else that speaks MCP — one server each. Each agent's own Developer tab has the same command with a note about that agent."
      />

      <PageBody width="narrow">
        {isPending && <Skeleton className="h-64 w-full" />}

        {teams && teams.length === 0 && (
          <EmptyState
            title="Nothing to connect yet"
            message="Once you are using an agent, this page gives you a one-line command that puts it inside your coding agent."
            icon={<Terminal className="h-8 w-8" />}
            action={DIRECTORY_LINKED ? <LinkButton href="/directory">Browse the directory</LinkButton> : undefined}
          />
        )}

        {teams && teams.length > 0 && (
          <>
            <Card className="mb-8 p-5">
              <p className="mb-3 text-[13px] leading-relaxed text-muted-foreground">
                Once connected, your coding agent gets three tools for each operator you add:
              </p>
              <dl className="space-y-2.5">
                <ToolRow name="list_agents">
                  Which agents you can use, and what each one is for.
                </ToolRow>
                <ToolRow name="ask_agent">
                  Send a message and get the reply. This is the <em>same</em> agent you talk to on
                  the web — same memory, same connected accounts, same history. Not a fresh
                  session.
                </ToolRow>
                <ToolRow name="get_usage">
                  How much you have used one recently — runs, errors and token counts.
                </ToolRow>
              </dl>
            </Card>

            {teams.map((team) => {
              // ONLY THE AGENTS THIS OPERATOR OFFERS OVER MCP (16 Sep 2026).
              // Editor access is their grant, per agent and off by default, so
              // an operator can perfectly well have five agents and no endpoint
              // worth adding. Handing out the snippet anyway would produce a
              // server whose `list_agents` returns nothing, which reads as our
              // bug rather than their choice.
              const reachable = team.agents.filter((a) => a.mcpEnabled);
              return (
                <section key={team.slug} className="mb-10">
                  <SectionHeader
                    label={
                      <>
                        {team.name}
                        <span className="font-sans text-[11px] font-normal normal-case tracking-normal text-muted-foreground">
                          {reachable.length} of {team.agents.length} agent
                          {team.agents.length === 1 ? "" : "s"}
                        </span>
                      </>
                    }
                  />

                  {reachable.length === 0 && (
                    <Card className="p-5">
                      <p className="text-[13px] leading-relaxed text-muted-foreground">
                        {team.name} does not offer their agents from the editor yet — nothing to
                        connect here. You can still use everything of theirs on the web, and ask
                        them to switch it on if you want it.
                      </p>
                    </Card>
                  )}

                  {reachable.length > 0 && (
                    <>
                      {/* NAMED PER OPERATOR, not left as the default
                          `stranded`, and the snippet now arrives that way
                          rather than asking the reader to edit it. Two
                          collisions made this necessary: a person who uses
                          agents from three builders would otherwise paste
                          three servers with one name (and `claude mcp add`
                          REPLACES rather than adds), and anybody who is also
                          a builder would overwrite their own team endpoint
                          with a customer one. Three identically-named
                          `ask_agent` tools is also a model choosing blind
                          between operators. */}
                      <CodingAgentSetup
                        url={endUserMcpUrl(origin, team.slug)}
                        serverName={`stranded-${team.slug}`}
                      />
                      <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
                        Named <code className="font-mono text-xs">stranded-{team.slug}</code> so
                        your editor can tell this operator&rsquo;s agents from every other server
                        you have connected. Rename it if you like — nothing on our side reads it.
                      </p>
                      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                        Reaches {reachable.map((a) => a.displayName).join(", ")}
                        {reachable.length < team.agents.length
                          ? " — their other agents are web-only."
                          : "."}
                      </p>
                    </>
                  )}
                </section>
              );
            })}

            <Card className="p-5">
              <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-foreground">
                What it can and cannot reach
              </h2>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Connecting signs your coding agent in as you, and it reaches exactly what you reach
                on this dashboard: your own instances of the agents you use. It cannot read the
                operator&rsquo;s own workspace, and it cannot see any other customer. Every message
                it sends runs on the operator&rsquo;s model key, the same as a message you type in
                the chat — so a runaway loop in your editor spends their budget, and both of you
                are protected by the same per-hour ceilings.
              </p>
            </Card>
          </>
        )}
      </PageBody>
    </EndUserShell>
  );
}

function ToolRow({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <dt className="font-mono text-xs font-bold text-foreground">{name}</dt>
      <dd className="min-w-0 flex-1 text-[13px] leading-relaxed text-muted-foreground">
        {children}
      </dd>
    </div>
  );
}
