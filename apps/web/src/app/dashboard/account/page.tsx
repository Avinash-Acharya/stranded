"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { EndUserShell } from "@/components/app/end-user-shell";
import { PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { authClient } from "@/lib/auth-client";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { MY_AGENTS_QUERY_KEY, fetchMyAgents } from "@/lib/my-agents-client";
import { customerAgentHref } from "@/lib/customer-nav";
import { LocalTime } from "@/components/app/local-time";
import { DeleteAccount } from "@/components/app/delete-account";

// THE CUSTOMER'S ACCOUNT PAGE (15 Sep 2026) - who they are on Stranded, who
// they have relationships with, and what each side actually holds.
//
// DELIBERATELY NOT A SETTINGS PAGE. There is nothing here to configure: a
// customer has no team, no model key, no plan, no seats. What they do have is
// a set of relationships, and questions about them that the product has an
// obligation to answer plainly rather than in the Terms only - who runs this
// agent, what does Stranded store, what does the operator get to see, and what
// happens if I stop.
//
// The access rows are read from the entitlement event log and say what they
// really are. Today every one of them is a `granted` event noted "comped -
// pre-billing" and NOTHING ENFORCES IT ANYWHERE - so the page says "no
// subscription is being checked yet" in those words. Drawing a confident
// "Active subscription" badge over an unenforced row would be the kind of
// small lie that makes the same surface untrustworthy on the day it starts
// meaning something.

export default function DashboardAccountPage() {
  const { data: session } = authClient.useSession();
  const { data: teams } = useQuery({ queryKey: MY_AGENTS_QUERY_KEY, queryFn: fetchMyAgents });

  return (
    <EndUserShell>
      <PageHeader
        eyebrow="Your account"
        title="Account"
        description="Who you are on Stranded, who you use agents from, and what each side holds."
      />

      <PageBody width="narrow">
        <section className="mb-10">
          <SectionHeader label="You" />
          <Card className="p-5">
            <dl className="space-y-3">
              <Row label="Signed in as">{session?.user?.email ?? "—"}</Row>
              <Row label="Name">{session?.user?.name ?? "—"}</Row>
              <Row label="Sign-in method">
                Google. It is the only way into Stranded, which is what makes your address verified
                by construction — we never send you a verification mail because there is nothing
                left for one to prove.
              </Row>
            </dl>
          </Card>
        </section>

        <section className="mb-10">
          <SectionHeader label="Your access" count={teams?.length} />
          <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
            One row per agent you use. <strong className="font-semibold">Nothing is being
            charged and nothing is being checked yet</strong> — while Stranded is in its free
            window, every agent you open grants you access automatically. When an operator starts
            charging, it is their own payment processor you pay, not Stranded, and this is where
            you will see what that bought.
          </p>
          <div className="space-y-4">
            {teams?.map((team) => (
              <Card key={team.slug} className="p-5">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-foreground">{team.name}</h3>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    since <LocalTime value={team.since} style="date" />
                  </span>
                </div>
                <ul className="divide-y divide-border">
                  {team.agents.map((agent) => (
                    <li
                      key={agent.name}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <Link
                        href={customerAgentHref(team.slug, agent.name)}
                        className="text-[13px] underline underline-offset-2 hover:text-foreground"
                      >
                        {agent.displayName}
                      </Link>
                      <div className="flex items-center gap-2">
                        {agent.pricingNote && (
                          // The operator's own words about what they charge.
                          // Descriptive only - Stranded is not in the money
                          // flow (BYOP), so this is quoted, never rendered as
                          // a price the product is enforcing.
                          <span className="text-[13px] text-muted-foreground">
                            {agent.pricingNote}
                          </span>
                        )}
                        <Badge tone={agent.entitlement === "revoked" ? "err" : "neutral"}>
                          {agent.entitlement === "revoked" ? "Revoked" : "Open"}
                        </Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
            {teams?.length === 0 && (
              <Card className="p-5">
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  You are not using any agents yet.
                </p>
              </Card>
            )}
          </div>
        </section>

        <section className="mb-10">
          <SectionHeader label="What each side holds" />
          <Card className="p-5">
            <dl className="space-y-3">
              <Row label="Stranded holds">
                Your account, the conversations you have with each agent, the accounts you have
                connected (encrypted), and a record of each run — when it happened, how it started,
                whether it worked and how many tokens it used.
              </Row>
              <Row label="The operator sees">
                What you say to their agent, and an opaque id for you that is different for every
                operator — so two of them can never compare notes and work out you are the same
                person. They never see your email address or your connected accounts.
              </Row>
              <Row label="Stranded is not the operator">
                Each agent is built and run by whoever published it. Stranded provides the
                infrastructure, does not vet what an agent is for, and does not stand behind its
                answers — see the{" "}
                <Link href="/terms" className="underline underline-offset-2 hover:text-foreground">
                  Terms
                </Link>{" "}
                and{" "}
                <Link href="/privacy" className="underline underline-offset-2 hover:text-foreground">
                  Privacy
                </Link>
                .
              </Row>
              <Row label="Stopping">
                Disconnect your accounts on the{" "}
                <Link
                  href="/dashboard/connections"
                  className="underline underline-offset-2 hover:text-foreground"
                >
                  Connections
                </Link>{" "}
                page and Stranded throws away the access it stored. Revoking Stranded from inside
                the service itself is something only you can do, and is always worth doing too. To
                have your account and conversations deleted outright, ask us — there is no button
                for it yet, and pretending otherwise would be worse than saying so.
              </Row>
            </dl>
            <div className="mt-5 flex flex-wrap gap-2">
              <LinkButton href="/contact" variant="outline" size="sm">
                Contact Stranded
              </LinkButton>
            </div>
          </Card>
        </section>
        <section className="mt-10">
          <SectionHeader label="Delete" />
          <DeleteAccount />
        </section>
      </PageBody>
    </EndUserShell>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
      <dt className="shrink-0 text-[12px] text-muted-foreground sm:w-40 sm:pt-1">
        {label}
      </dt>
      <dd className="min-w-0 flex-1 text-[13px] leading-relaxed text-muted-foreground">
        {children}
      </dd>
    </div>
  );
}
