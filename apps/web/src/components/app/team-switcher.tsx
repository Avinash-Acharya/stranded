"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Plus } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

// SWITCHED OFF IN THE PRODUCT, AND KEPT (18 Sep 2026). A person creates
// exactly one team (auth.ts's beforeCreateOrganization enforces it) and in
// practice is invited into none, so the dropdown's list is always one row
// long - a control whose only outcome is teaching you it does nothing. It is
// gone from the sidebar rather than from the repository: the day a builder is
// genuinely in two teams this is already the right answer, and turning it
// back on is this one line.
//
// Typed `boolean` rather than left as the literal `false` deliberately. As a
// literal, the live branch at its call site narrows to `never` and everything
// inside it - props, names, types - stops being checked, which is exactly how
// a component kept for later rots into one that no longer compiles when the
// day comes.
export const MULTI_TEAM_UI: boolean = false;

// The sidebar's team line when there is nothing to switch to, which is now
// every sidebar. Lifted out of TeamSwitcher's own single-team branch so the
// two cannot drift apart while one of them is switched off.
export function TeamLabel({ name }: { name: string }) {
  return (
    <p className="border-b border-border px-5 py-3 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
      {name}
    </p>
  );
}

// One account can belong to several teams (it can only *create* one - see
// auth.ts's beforeCreateOrganization - but any number of owners can invite
// it into theirs). Until now the only place that fact surfaced was
// org/page.tsx's "Pick a team" screen, which renders only when the session
// has *no* active org at all: once one was active there was no way back to
// the others short of clearing the session. This is that way back, sitting
// where the team name already was in the shell.
//
// Switching is a hard navigation to /overview rather than a client-side
// refetch: every page here reads its data from /api/team/* against the
// session's activeOrganizationId, several hold that data in component state
// (approval counts, member list, agent lists), and /agents/[name] is keyed
// to an agent name that need not exist in the team being switched to. A
// full load is the only thing that leaves none of that stale.
export function TeamSwitcher({
  activeOrgId,
  activeOrgName,
  onNavigate,
}: {
  activeOrgId: string;
  activeOrgName: string;
  onNavigate?: () => void;
}) {
  const { data: orgs } = authClient.useListOrganizations();
  const [open, setOpen] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Asked of the server rather than derived from the organization list here.
  // The first attempt at this compared each listed org's `createdBy` to the
  // current user, which showed "New team" to every owner in existence:
  // `created_by` is NULL on every organization created before that column
  // shipped (confirmed against production D1). /api/team/can-create runs the
  // exact predicate the create hook enforces, so the button and the server
  // agree by construction.
  //
  // A react-query cache, not local state - AppShell (and so this component)
  // remounts on every sidebar navigation, since it is not a shared layout.
  // Local state reset to null on each mount, which meant every click on a
  // nav link flashed the full switcher (icon + chevron) for one frame before
  // this resolved and it collapsed back to a plain label for the common
  // single-team case. Caching the answer for a few minutes (it only changes
  // when someone creates or is invited into a team) is the same fix
  // AppShell already applies to its own per-navigation fetches, for the same
  // reason - see SETUP_STATE_STALE_MS there.
  //
  // undefined = not answered yet. Both unknown and failed resolve to "don't
  // offer" - hiding a create the user is entitled to is a smaller harm than
  // offering one the server will refuse, and /org/new is still reachable
  // directly for the former.
  const { data: canCreate } = useQuery({
    queryKey: ["team-can-create"],
    queryFn: async () => {
      const res = await fetch("/api/team/can-create");
      const data = (await res.json()) as { canCreate?: boolean };
      return data.canCreate ?? false;
    },
    staleTime: 60_000,
  });

  // Nothing to switch between and nothing to create: keep the plain label
  // the sidebar had before rather than a control that does nothing.
  if (orgs && orgs.length < 2 && canCreate === false) {
    return <TeamLabel name={activeOrgName} />;
  }

  async function onSwitch(organizationId: string) {
    if (organizationId === activeOrgId) {
      setOpen(false);
      return;
    }
    setSwitchingId(organizationId);
    setError(null);
    const { error } = await authClient.organization.setActive({ organizationId });
    if (error) {
      setSwitchingId(null);
      setError(error.message ?? "Could not switch team");
      return;
    }
    window.location.assign("/overview");
  }

  return (
    <div className="border-b border-border">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-5 py-3 font-mono text-[11px] uppercase tracking-widest text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <span className="flex min-w-0 items-center gap-2">
          {/* A team is now identifiable at a glance by its initial, which is
              the only thing that fits in a 240px sidebar and still tells two
              similarly-named teams apart. */}
          <span
            aria-hidden
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-xs bg-foreground font-sans text-[11px] font-bold text-background"
          >
            {activeOrgName.trim().charAt(0).toUpperCase()}
          </span>
          <span className="truncate">{activeOrgName}</span>
        </span>
        <ChevronDown className={cn("h-3 w-3 shrink-0 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="border-t border-border bg-sunken py-1">
          {orgs?.map((o) => {
            const active = o.id === activeOrgId;
            return (
              <button
                key={o.id}
                onClick={() => onSwitch(o.id)}
                disabled={switchingId !== null}
                className={cn(
                  "flex w-full items-center justify-between gap-2 px-5 py-2 text-left font-mono text-[11px] uppercase tracking-widest transition-colors hover:bg-muted disabled:opacity-50",
                  active ? "font-bold text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="truncate">{o.name}</span>
                {switchingId === o.id ? (
                  <span className="shrink-0 normal-case tracking-normal">…</span>
                ) : (
                  active && <Check className="h-3 w-3 shrink-0" />
                )}
              </button>
            );
          })}
          {/* A user can create exactly one team, so this disappears for good
              once they have - the server would reject the second create
              anyway, but offering the button and then refusing it is worse
              than never offering it. Being invited into more teams is
              unaffected; that's the other rows above. */}
          {canCreate === true && (
            <Link
              href="/org/new"
              onClick={onNavigate}
              className="flex w-full items-center gap-2 border-t border-border px-5 py-2 font-mono text-[11px] uppercase tracking-widest text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Plus className="h-3 w-3 shrink-0" />
              <span>New team</span>
            </Link>
          )}
          {error && (
            <p role="alert" className="px-5 py-2 font-mono text-[11px] text-err">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
