"use client";

import { usePathname } from "next/navigation";
import { CONNECTION_TURNAROUND, feedbackUrl } from "@/lib/feedback";

/**
 * "The tool I need isn't here" - the one affordance both Connections screens
 * were missing.
 *
 * Every list of integrations in this product is finite, and the two screens
 * that show one (team-wide bucket-A on /connections, per-agent bucket-B on an
 * agent's page) ended at "no more available" - which is where somebody whose
 * tool we have not built yet quietly gives up. This is that dead end turned
 * into the most useful thing it could be: a request we can answer, and a
 * count of how many teams wanted the same one.
 *
 * It is not its own form. Clicking through opens the feedback board's
 * composer already set to the "connection" kind (?kind=connection), because
 * the board already has an author, a queue, a status and votes on every item
 * - and votes are the whole point here, since "which connection do the most
 * teams want" is the question this data is for. A standalone request form
 * would have meant building all four again and then reading the results out
 * of a mailbox.
 *
 * A plain anchor, not next/link or LinkButton: on production the board is a
 * different hostname (feedback.stranded.page - see next.config.ts), so a
 * client-side navigation would try to route it inside this app and 404. Same
 * reason, same shape as the app shell's Feedback link.
 */
export function RequestConnection({ className }: { className?: string }) {
  const pathname = usePathname();
  // `from` is carried so the board's "Back to app" returns here - to the
  // screen where the tool was missing - rather than to the app's front door.
  const href = feedbackUrl(typeof window === "undefined" ? "" : window.location.origin, {
    kind: "connection",
    from: pathname,
  });

  return (
    <div
      className={
        "flex flex-wrap items-center justify-between gap-4 border border-dashed border-foreground/30 bg-foreground/[0.015] px-5 py-4 " +
        (className ?? "")
      }
    >
      <div>
        <p className="font-sans text-sm font-bold">Need a tool that isn&apos;t listed?</p>
        <p className="mt-1 font-mono text-[11px] leading-relaxed text-muted-foreground">
          Request it and we&apos;ll add the connection within {CONNECTION_TURNAROUND}.
        </p>
      </div>
      <a
        href={href}
        className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap border border-foreground bg-transparent px-4 py-2 font-mono text-xs uppercase tracking-widest text-foreground transition-colors duration-200 hover:bg-foreground hover:text-background"
      >
        Request a connection
      </a>
    </div>
  );
}
