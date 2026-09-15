"use client";

import Image from "next/image";
import { AlertTriangle, Check, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { MyConnection } from "@/lib/my-agents-client";

// The customer's connection rows - one list, three kinds of row, and the
// difference between them is the whole design (end-user dashboard,
// 15 Sep 2026).
//
// A vertical agent is built by one person and used by another: the builder
// writes "triage my inbox and file the invoices", the customer brings the
// inbox. So a connection is either something this person signs into, or
// something the operator already supplied on their behalf - and conflating
// the two is how a customer ends up clicking Connect on the operator's Sentry
// key and either failing or, worse, overwriting it for every other customer.
// The agent Worker refuses that outright (`end-user-connections.ts`); this
// component's job is to make sure it is never clicked in the first place.
//
//   yours    A Connect button, and the only actionable row.
//   builder  A padlock and a sentence naming who supplies it. Not greyed out
//            like a disabled control - it is not disabled, it is somebody
//            else's, and those look different.
//   open     Nothing to do. Listed so the list is a complete answer to "what
//            can this thing reach", which is the question a customer opening
//            this page is actually asking.

export function ConnectionRows({
  connections,
  onAction,
  busyId,
  error,
}: {
  connections: MyConnection[];
  onAction: (id: string, action: "connect" | "disconnect") => void;
  busyId?: string;
  error?: string | null;
}) {
  return (
    <div>
      {error && (
        <p
          role="alert"
          className="mb-3 rounded-lg border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
        >
          {error}
        </p>
      )}
      <ul className="divide-y divide-border rounded-lg border border-border bg-card">
        {connections.map((connection) => (
          <ConnectionRow
            key={connection.id}
            connection={connection}
            onAction={onAction}
            busy={busyId === connection.id}
          />
        ))}
      </ul>
    </div>
  );
}

function ConnectionRow({
  connection,
  onAction,
  busy,
}: {
  connection: MyConnection;
  onAction: (id: string, action: "connect" | "disconnect") => void;
  busy: boolean;
}) {
  const mine = connection.kind === "yours";
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3.5">
      <Logo connection={connection} />

      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-foreground">{connection.label}</p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">
          {describe(connection)}
        </p>
        {/* The vendor's own error text, rendered verbatim as React text
            content (never dangerouslySetInnerHTML). A generic message here
            costs the one piece of information that makes a failed connection
            fixable - the same call the builder's own Connections page makes. */}
        {connection.error && mine && (
          <p className="mt-1 break-words font-mono text-[11px] leading-relaxed text-err">
            {connection.error}
          </p>
        )}
      </div>

      {connection.broken ? (
        <Badge tone="err">
          <AlertTriangle className="h-3 w-3" aria-hidden />
          Reconnect
        </Badge>
      ) : connection.connected && mine ? (
        <Badge tone="ok" dot>
          Connected
        </Badge>
      ) : null}

      {mine ? (
        <Button
          size="sm"
          variant={connection.connected && !connection.broken ? "subtle" : "default"}
          disabled={busy}
          onClick={() =>
            onAction(
              connection.id,
              connection.connected && !connection.broken ? "disconnect" : "connect",
            )
          }
        >
          {busy
            ? "Working…"
            : connection.broken
              ? "Reconnect"
              : connection.connected
                ? "Disconnect"
                : "Connect"}
        </Button>
      ) : (
        <span
          className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-muted-foreground"
          title="Supplied by the operator of this agent"
        >
          {connection.kind === "builder" ? (
            <>
              <Lock className="h-3 w-3" aria-hidden />
              Operator
            </>
          ) : (
            <>
              <Check className="h-3 w-3" aria-hidden />
              Ready
            </>
          )}
        </span>
      )}
    </li>
  );
}

function describe(connection: MyConnection): string {
  if (connection.kind === "builder") {
    // Named honestly rather than hidden. A customer is entitled to know that
    // this agent reaches that service through somebody else's account before
    // they type anything into it.
    return "This agent's operator connects this one, using their own account.";
  }
  if (connection.kind === "open") return "No sign-in needed.";
  if (connection.broken) {
    return "Your access expired or was revoked. Reconnect to let this agent keep working.";
  }
  if (connection.connected) return "Connected as you. Stranded stores this access encrypted.";
  if (connection.state === "authenticating") {
    return "Waiting on your sign-in — press Connect to finish it.";
  }
  return "Sign in so this agent can work on your behalf.";
}

function Logo({ connection }: { connection: MyConnection }) {
  const src = connection.logoUrlLight ?? connection.logoUrlDark;
  if (!src) {
    return (
      <span
        aria-hidden
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border",
          "bg-sunken font-mono text-[13px] font-bold uppercase text-muted-foreground",
        )}
      >
        {connection.label.slice(0, 1)}
      </span>
    );
  }
  return (
    <Image
      src={src}
      alt=""
      width={32}
      height={32}
      className="h-8 w-8 shrink-0 rounded-md border border-border bg-card object-contain p-1"
      unoptimized
    />
  );
}
