"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Plus } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { teamSeed } from "@/components/ui/blobatar";
import { LiveBlobatar } from "@/components/ui/live-blobatar";
import { cn } from "@/lib/utils";

// BACK IN THE SIDEBAR (19 Sep 2026), and the switch is now data rather than a
// constant. `MULTI_TEAM_UI` is gone rather than flipped to `true`, because the
// component below already asks the better version of the question it was
// hard-coding: it collapses to `TeamLabel` when there is genuinely nothing to
// switch to and nothing to create, which is the single-team case the flag
// existed to describe - asked of the session instead of of a developer who
// guessed once and would have to remember to come back.
//
// It was switched off on 18 Sep on the grounds that a person creates exactly
// one team and is invited into none. The first half is still enforced
// (auth.ts's beforeCreateOrganization); the second half was a guess about how
// the product gets used, and it no longer holds. A second admin is something
// builders are now told to add on purpose: an agent that takes money outlives
// the one Google account that created it, ownership cannot be transferred
// (`beforeUpdateMemberRole` refuses to mint a second owner), and with
// Google-only sign-in and no mail provider there is no password to reset and
// no recovery link to send. An admin can do everything the owner can except
// delete the team, which makes them the only spare key that exists. Anyone who
// accepts one of those invitations is in two teams and needs a way between
// them - and this is it.

// The sidebar's team line when there is nothing to switch to. Lifted out of
// TeamSwitcher's own single-team branch back when the switcher was behind a
// flag; kept separate because AppShell has no org-count of its own and this is
// what TeamSwitcher returns for that case anyway.
export function TeamLabel({ name, slug }: { name: string; slug: string }) {
  return (
    <p className="mx-3 mb-1.5 flex items-center gap-2.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-[13px] font-semibold shadow-raise">
      <LiveBlobatar seed={teamSeed(slug)} size={36} motion="hover" />
      <span className="truncate">{name}</span>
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
  activeOrgSlug,
  onNavigate,
}: {
  activeOrgId: string;
  activeOrgName: string;
  /** The seed for this team's blobatar, and the same slug its public agent
   *  URLs carry - so the face beside the name here is the face a customer
   *  sees on the directory. */
  activeOrgSlug: string;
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
    return <TeamLabel name={activeOrgName} slug={activeOrgSlug} />;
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
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="mx-3 mb-1.5 flex w-[calc(100%-1.5rem)] items-center gap-2.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-left text-[13px] font-semibold shadow-raise transition-colors hover:bg-muted justify-between"
      >
        <span className="flex min-w-0 items-center gap-2">
          {/* A team is identifiable at a glance by its own blobatar (21 Sep
              2026). The initial it replaced told two teams apart only when
              they started with different letters, and "Acme" vs "Apex" in a
              240px sidebar is exactly the case it was there for. */}
          <LiveBlobatar seed={teamSeed(activeOrgSlug)} size={36} motion="hover" />
          <span className="truncate">{activeOrgName}</span>
        </span>
        <ChevronDown className={cn("h-3 w-3 shrink-0 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="mx-3 mb-1.5 overflow-hidden rounded-md border border-border bg-card py-1 shadow-pop">
          {orgs?.map((o) => {
            const active = o.id === activeOrgId;
            return (
              <button
                key={o.id}
                onClick={() => onSwitch(o.id)}
                disabled={switchingId !== null}
                className={cn(
                  "flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-muted disabled:opacity-50",
                  active ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <LiveBlobatar seed={teamSeed(o.slug)} size={30} motion="hover" />
                  <span className="truncate">{o.name}</span>
                </span>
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
              className="mt-1 flex w-full items-center gap-2 border-t border-border px-2.5 py-1.5 pt-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Plus className="h-3 w-3 shrink-0" />
              <span>New team</span>
            </Link>
          )}
          {error && (
            <p role="alert" className="px-2.5 py-1.5 text-[12px] text-err">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
