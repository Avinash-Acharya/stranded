"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Gauge, Receipt, Users } from "lucide-react";
import { AgentTabShell } from "@/components/app/agent-tab";
import { EmptyState, SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { agentTabHref } from "@/lib/agent-nav";
import type { CustomerRow, CustomerState, CustomerTotals } from "@/lib/customers";
import { LocalTime } from "@/components/app/local-time";

// WHO IS PAYING FOR THIS AGENT.
//
// The half of the billing feature that was missing until now: a builder could
// declare a price, take a payment, have the runs metered and have the
// customer warned - and had no screen anywhere telling them any of it had
// happened.
//
// THIS PAGE NAMES NOBODY, and that is a decision rather than an oversight.
// The privacy page promises every customer that a builder sees usage shape
// and "never which person did what", and that they "cannot export you as a
// contact". A list of names with run counts breaks both in one screen. So the
// identity column is the opaque per-team id and the processor's own reference
// - and a builder who wants the name, the card and the invoices opens their
// Stripe dashboard, which has all three and a refund button. See
// `lib/customers.ts` for the full argument.
//
// SORTED BY WHO NEEDS SOMETHING, not alphabetically and not by revenue. A
// failed payment first, then people whose agent has stopped answering, then
// people about to hit that. A billing page nobody has to read top to bottom
// is one that gets read.

type CustomersResponse = {
  rows: CustomerRow[];
  totals: CustomerTotals;
  truncated: boolean;
  meterError: string | null;
  error?: string;
};

export default function AgentCustomersPage() {
  return (
    <AgentTabShell
      tab="Customers"
      description="Everyone holding runs on this agent, and how much of what they bought is left."
    >
      {(ctx) => <CustomersTab key={ctx.name} name={ctx.name} canManage={ctx.canManage} />}
    </AgentTabShell>
  );
}

function CustomersTab({ name, canManage }: { name: string; canManage: boolean }) {
  const query = useQuery({
    queryKey: ["agent-customers", name],
    queryFn: async (): Promise<CustomersResponse> => {
      const res = await fetch(`/api/team/agent/${encodeURIComponent(name)}/customers`);
      const body = (await res.json().catch(() => ({}))) as CustomersResponse;
      if (!res.ok || body.error) throw new Error(body.error ?? "Could not read your customers.");
      return body;
    },
    enabled: canManage,
    // Money state a builder is looking at should be the money state that
    // exists, not what it was when the tab was last opened.
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  if (!canManage) {
    return (
      <EmptyState
        icon={<Users className="h-8 w-8" />}
        title="Owners and admins only"
        message="Who is paying for an agent, and how much of it they have used, is visible to the people who run the team."
      />
    );
  }

  if (query.isPending) return <Skeleton className="h-64 w-full" />;

  if (query.error) {
    return (
      <p role="alert" className="text-[13px] leading-relaxed text-err">
        {(query.error as Error).message}
      </p>
    );
  }

  const { rows, totals, truncated, meterError } = query.data;

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Users className="h-8 w-8" />}
        title="Nobody has bought anything yet"
        message="When somebody pays through your processor — or claims a free tier you have declared — they appear here with what they bought and how much of it is left."
        action={
          <LinkButton href={agentTabHref(name, "pricing")} variant="outline" size="sm">
            <Receipt className="h-3.5 w-3.5" />
            Set your pricing
          </LinkButton>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <Totals totals={totals} />

      {meterError && (
        <p className="flex items-start gap-2 rounded-md border border-warn-line bg-warn-soft px-3 py-2 text-[13px] leading-relaxed text-warn">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            {meterError} What was bought is below and is correct; how much of it has been used
            is out of date on this read. Nothing has been lost — the counter lives on the agent
            itself and keeps counting.
          </span>
        </p>
      )}

      <div>
        <SectionHeader label="Customers" count={totals.people} />
        <Card className="mt-3 divide-y divide-border">
          {rows.map((row) => (
            <CustomerLine key={row.endUserId} row={row} />
          ))}
        </Card>
        {truncated && (
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
            Showing the {rows.length} who most need something. The totals above count everyone.
          </p>
        )}
      </div>

      <p className="flex items-start gap-2 text-[13px] leading-relaxed text-muted-foreground">
        <Gauge className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          We show you what was bought and what is left, never who somebody is or what they
          asked your agent — that is what we promise them on our privacy page. The reference
          next to each row is the one your processor uses, so pasting it into Stripe gets you
          the name, the card and the invoices.
        </span>
      </p>
    </div>
  );
}

function Totals({ totals }: { totals: CustomerTotals }) {
  const cells: { label: string; value: string; tone?: "warn" | "err" }[] = [
    { label: "Customers", value: String(totals.people) },
    { label: "With runs now", value: String(totals.active) },
    {
      label: "Running low",
      value: String(totals.low),
      tone: totals.low > 0 ? "warn" : undefined,
    },
    {
      label: "Out of runs",
      value: String(totals.out),
      tone: totals.out > 0 ? "err" : undefined,
    },
    {
      label: "Runs used",
      value: `${totals.runsUsed.toLocaleString()} of ${totals.runsGranted.toLocaleString()}`,
    },
  ];
  return (
    <Card className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-3 lg:grid-cols-5">
      {cells.map((cell) => (
        <div key={cell.label}>
          <p className="text-[12px] text-muted-foreground">{cell.label}</p>
          <p
            className={`mt-1 font-mono text-[15px] ${
              cell.tone === "err"
                ? "text-err"
                : cell.tone === "warn"
                  ? "text-warn"
                  : "text-foreground"
            }`}
          >
            {cell.value}
          </p>
        </div>
      ))}
    </Card>
  );
}

/** What each money state is called in front of a builder. The words are the
 *  builder's words, not the schema's: "revoked" is a ledger event, "Cancelled"
 *  is what happened. */
const STATE_LABEL: Record<CustomerState, string> = {
  active: "Active",
  expired: "Lapsed",
  cancelled: "Cancelled",
  payment_failed: "Payment failed",
};

function CustomerLine({ row }: { row: CustomerRow }) {
  const out = row.state === "active" && row.remaining === 0;
  const tone = row.state === "payment_failed" || out ? "err" : row.low ? "wait" : row.state === "active" ? "ok" : "neutral";
  const label = out ? "Out of runs" : STATE_LABEL[row.state];

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={tone} dot={row.state === "active"}>
            {label}
          </Badge>
          {row.planNames.length > 0 && (
            <span className="text-[13px] text-foreground">{row.planNames.join(" + ")}</span>
          )}
        </div>
        <p className="mt-1.5 truncate font-mono text-[11px] text-muted-foreground">
          {row.processorRef ?? row.endUserId}
        </p>
      </div>

      <div className="text-right">
        <p className="font-mono text-[13px] text-foreground">
          {row.granted > 0
            ? `${row.used.toLocaleString()} of ${row.granted.toLocaleString()} used`
            : "no live runs"}
        </p>
        <p className="mt-1 text-[12px] text-muted-foreground">
          {row.state === "active" && row.resetsAt ? (
            <>
              Renews <LocalTime value={row.resetsAt} style="date" />
            </>
          ) : row.state === "active" ? (
            "Never expires"
          ) : (
            <>
              Last payment <LocalTime value={row.lastEventAt} style="date" />
            </>
          )}
        </p>
      </div>
    </div>
  );
}
