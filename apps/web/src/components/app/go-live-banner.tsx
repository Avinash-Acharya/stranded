"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Check } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ShareModal } from "@/components/app/share-agent";
import { agentTabHref } from "@/lib/agent-nav";
import { customerAgentHref } from "@/lib/customer-nav";
import { cn } from "@/lib/utils";

// GOING LIVE IS A DASHBOARD DECISION (owner, 24 Sep 2026). Setup ends at the
// payment wall with the agent unlisted, and this banner sits on top of every
// page about that agent until the builder has checked each part and pressed
// Go live. Since 25 Sep 2026 the listing, pricing and the test as a customer
// happen HERE, not in the setup chat, and the checklist opens by itself the
// first time the builder lands after the wallet popup. The ticks are the builder's own word, not a check we run - the
// server's copy gate (listing route) still refuses a listing missing its copy.
//
// The query key sits under the Listing tab's ["agent-listing", name], so
// publishing or taking down there invalidates this too.

const CHECKS = [
  { segment: "listing", label: "Write the listing a stranger reads" },
  { segment: "pricing", label: "Set what customers pay (free is fine)" },
  { segment: "settings", label: "Check the job and its instructions" },
  { segment: "connections", label: "Check the tools it connects to" },
] as const;

const arrivalKey = (agentName: string) => `go-live-open:${agentName}`;

/** Setup just ended: open the checklist on the page the builder lands on. */
export function openGoLiveOnArrival(agentName: string) {
  try {
    window.sessionStorage.setItem(arrivalKey(agentName), "1");
  } catch {}
}

export function GoLiveBanner({ agentName, displayName, teamSlug }: { agentName: string; displayName: string; teamSlug: string }) {
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: ["agent-listing", agentName, "status"],
    queryFn: async () => {
      const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/listing?status`);
      const body = (await res.json()) as { published?: boolean; error?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "listing status");
      return Boolean(body.published);
    },
  });
  const [open, setOpen] = useState(() => {
    try {
      const arrived = window.sessionStorage.getItem(arrivalKey(agentName)) === "1";
      window.sessionStorage.removeItem(arrivalKey(agentName));
      return arrived;
    } catch {
      return false;
    }
  });
  // Kept for the session: "Open" leaves this page, and the builder comes back
  // to the ticks they already gave.
  const tickKey = `go-live-ticks:${agentName}`;
  const [ticked, setTickedState] = useState<string[]>(() => {
    try {
      return JSON.parse(window.sessionStorage.getItem(tickKey) ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  const setTicked = (f: (t: string[]) => string[]) =>
    setTickedState((t) => {
      const next = f(t);
      try {
        window.sessionStorage.setItem(tickKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // THE MOMENT TO SHARE IT (25 Sep 2026). Customers come from the builder's
  // own audience, so the first thing after going live is the link and the
  // card it unfurls into - not a quiet banner that disappears.
  const [justLive, setJustLive] = useState(false);
  const pagePath = `/${encodeURIComponent(teamSlug)}/${encodeURIComponent(agentName)}`;

  if (justLive) {
    return (
      <ShareModal
        open
        onClose={() => setJustLive(false)}
        title={`${displayName} is live. Now share it.`}
        description="Your customers come from you - your newsletter, your community, your clients. Post the link where they already are. This is the card they will see."
        url={`${window.location.origin}${pagePath}`}
        text={`I built ${displayName} - try it here:`}
        imageSrc={`${pagePath}/opengraph-image/card`}
      />
    );
  }

  // Unknown (loading or failed) draws nothing: a banner that flashes on a
  // live agent is worse than one that arrives a moment late.
  if (status.data !== false) return null;

  const items = [
    ...CHECKS.map((c) => ({ key: c.segment, label: c.label, href: agentTabHref(agentName, c.segment) })),
    { key: "tried", label: "Try it as a customer - it works", href: customerAgentHref(teamSlug, agentName, "chat") },
  ];
  const allTicked = items.every((i) => ticked.includes(i.key));

  async function goLive() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/listing`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ published: true }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok || body.error) {
      setError(body.error ?? "Could not go live. Try again.");
      return;
    }
    setOpen(false);
    setJustLive(true);
    void queryClient.invalidateQueries({ queryKey: ["agent-listing", agentName] });
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-warn-line bg-warn-soft px-5 py-2.5 md:px-8">
        <p className="text-[13px] leading-relaxed text-warn">
          <span className="font-medium">{displayName} is not live.</span> It is not listed, and strangers cannot find it.
          Check everything, then go live.
        </p>
        <Button size="sm" onClick={() => setOpen(true)}>
          Review and go live
        </Button>
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Before ${displayName} goes live`}
        description="Open each one, do it, and tick it. Going live lists it in the directory and makes its page public."
      >
        <ul className="divide-y divide-border rounded-lg border border-border">
          {items.map((i) => {
            const on = ticked.includes(i.key);
            return (
              <li key={i.key} className="flex items-center gap-3 px-4 py-3">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  aria-label={i.label}
                  onClick={() => setTicked((t) => (on ? t.filter((k) => k !== i.key) : [...t, i.key]))}
                  className={cn(
                    "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] border transition-colors",
                    on ? "border-primary bg-primary text-primary-foreground" : "border-border-strong hover:border-foreground",
                  )}
                >
                  {on && <Check className="h-3 w-3" strokeWidth={3} />}
                </button>
                <span className={cn("flex-1 text-[14px]", on ? "text-muted-foreground" : "text-foreground")}>
                  {i.label}
                </span>
                <Link
                  href={i.href}
                  target={i.key === "tried" ? "_blank" : undefined}
                  onClick={() => i.key !== "tried" && setOpen(false)}
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0")}
                >
                  Open
                  {i.key === "tried" && <ArrowUpRight className="h-3.5 w-3.5" />}
                </Link>
              </li>
            );
          })}
        </ul>
        {error && (
          <p role="alert" className="mt-4 rounded-md bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
            {error}
          </p>
        )}
        <div className="mt-5 flex items-center justify-between gap-3">
          <p className="text-[13px] text-muted-foreground">
            {ticked.filter((k) => items.some((i) => i.key === k)).length} of {items.length} checked
          </p>
          <Button disabled={!allTicked || busy} onClick={goLive}>
            {busy ? "Going live…" : "Go live"}
          </Button>
        </div>
      </Modal>
    </>
  );
}
