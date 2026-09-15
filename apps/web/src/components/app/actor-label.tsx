"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";

export type TeamMember = { userId: string; name: string; email: string; username: string | null };

// KB §13's memory-write-path follow-up, UI half: "Activity, schedules, and
// memory entries all render actors as generic 'user'." Concretely, every
// list view that shows `written_by`/`triggered_by`/`requested_by` was
// rendering the raw value straight through - a real better-auth userId
// (meaningless to a reader without a name attached) or the literal
// "scheduler" (team.ts's SCHEDULER_ATTRIBUTION) with no visual distinction
// from a human. This is the one place that gets fixed, shared by every page
// that shows an actor, so the three don't drift into three different
// half-fixes.
//
// SCHEDULER_ATTRIBUTION isn't imported from apps/agent - the two Workers
// deliberately share no code (CLAUDE.md, same reasoning as chat/page.tsx's
// own CURRENT_AGENT_NAME literal) - so this is the matching literal on this
// side of that boundary.
const SCHEDULER_ACTOR = "scheduler";

// team.ts's EXTRACTOR_ATTRIBUTION, same cross-Worker literal rule as above.
// Only ever appears on a memory entry: it is what the end-of-run fact
// extractor writes, on a chat turn and a scheduled run alike. Until
// 2026-09-09 a chat turn's extracted facts were stamped with the userId of
// whoever was typing, so /memory told people they had personally written
// sentences a small model had inferred from their conversation.
const EXTRACTOR_ACTOR = "extractor";

// team.ts's END_USER_ATTRIBUTION, same cross-Worker literal rule as above.
// Every run started by a CUSTOMER is logged against this one constant rather
// than against the person, so there is nothing here to resolve and nothing a
// builder could correlate between two runs - which is the point. Rendered as
// a badge so it reads as a category, not as a user whose name failed to load.
const END_USER_ACTOR = "end_user";

// Fetched once per page via useTeamMembers below, not per-row - a team's
// member list is small and doesn't change mid-session, so there's no reason
// to look it up more than once per page load.
export function useTeamMembers(ready: boolean): TeamMember[] {
  const [members, setMembers] = useState<TeamMember[]>([]);

  useEffect(() => {
    if (!ready) return;
    fetch("/api/team/members")
      .then((res) => res.json() as Promise<{ members?: TeamMember[] }>)
      .then((data) => setMembers(data.members ?? []))
      .catch(() => {
        // Non-fatal: the page still renders, actors just fall back to their
        // raw id below instead of a resolved name.
      });
  }, [ready]);

  return members;
}

export function actorDisplayName(actorId: string, members: TeamMember[]): string | null {
  const match = members.find((m) => m.userId === actorId);
  if (!match) return null;
  return match.username?.trim() || match.name.trim() || match.email;
}

// A human actor renders as a name (or the raw id, if the lookup above
// couldn't resolve one - e.g. the "u_dev" stub identity, or a member who
// has since left the team - still readable, never hidden). A
// scheduler-attributed actor renders as a visually distinct badge instead
// of plain text, so "which of these was a person and which fired on its
// own at 3am" is answerable at a glance, not just from the raw string.
export function ActorLabel({ actorId, members }: { actorId: string; members: TeamMember[] }) {
  if (actorId === SCHEDULER_ACTOR) {
    return <Badge tone="wait">Scheduled run</Badge>;
  }
  if (actorId === EXTRACTOR_ACTOR) {
    return <Badge tone="neutral">Auto-extracted</Badge>;
  }
  if (actorId === END_USER_ACTOR) {
    return <Badge tone="neutral">Customer</Badge>;
  }
  return <span>{actorDisplayName(actorId, members) ?? actorId}</span>;
}
