"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { fetchTeamPlan, isUnlimited } from "@/lib/plan-client";
import { AppShell, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { AuthShell } from "@/components/app/auth-shell";
import { PageToc } from "@/components/app/page-toc";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Select } from "@/components/ui/input";
import { SkeletonRows } from "@/components/ui/skeleton";

export default function OrgPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending, refetch } = authClient.useActiveOrganization();
  const { data: orgs, isPending: orgsPending } = authClient.useListOrganizations();
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"member" | "admin">("member");
  const [inviteResult, setInviteResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offboardConfirm, setOffboardConfirm] = useState("");
  const [offboarding, setOffboarding] = useState(false);
  const [offboardError, setOffboardError] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [copiedConnect, setCopiedConnect] = useState(false);
  const [connectCopyError, setConnectCopyError] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyResetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The team's people ceiling. Only the *limit* is taken from here - the
  // usage is computed below from `org`, which this page already refetches
  // after every invite and removal, so the count on screen can't lag behind
  // the list it sits under.
  const { data: teamPlan } = useQuery({
    queryKey: ["team-plan"],
    queryFn: fetchTeamPlan,
    enabled: !!org,
    staleTime: 60_000,
  });

  useEffect(() => {
    return () => {
      if (copyResetTimer.current) clearTimeout(copyResetTimer.current);
    };
  }, []);

  // The "this team never finished setting up, send it back through the flow"
  // check used to live here, because login lands on /org. It now lives in
  // AppShell instead, so it covers every page rather than only the one people
  // happen to arrive on - see the comment on SETUP_STATE_STALE_MS there.
  const role = org?.members?.find((m) => m.userId === session?.user?.id)?.role;

  if (sessionPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }

  async function onInvite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInviteResult(null);
    if (!org) return;
    const { data, error } = await authClient.organization.inviteMember({
      email: inviteEmail,
      role: inviteRole,
      organizationId: org.id,
    });
    if (error || !data) {
      setError(error?.message ?? "Could not send invite");
      return;
    }
    setInviteResult(inviteEmail);
    setInviteEmail("");
    void refetch();
  }

  // The invite link is never rendered as text - there is nothing useful to
  // read in `/accept-invite?id=<uuid>`, and a bare path was the old behaviour
  // that quietly shipped a *relative* link people then pasted into a chat
  // where it resolved against nothing. Origin comes from
  // window.location.origin at click time rather than a build-time env var, so
  // the copied link always points at the host the person is actually looking
  // at (localhost in dev, stranded.page in production) - and reading it in
  // the handler, not during render, keeps it out of the SSR pass.
  //
  // No delete step is needed once the invite is used: better-auth flips the
  // invitation's status to "accepted" and the list below only ever renders
  // `status === "pending"`, so the row - and with it the only way to copy
  // that link - disappears on its own.
  async function onCopyInvite(invitationId: string) {
    setCopyError(null);
    const url = `${window.location.origin}/accept-invite?id=${invitationId}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard access can be refused outright (insecure context, browser
      // permission) - say so rather than flashing a checkmark that lies.
      setCopyError("Couldn't copy — your browser blocked clipboard access.");
      return;
    }
    setCopiedInviteId(invitationId);
    if (copyResetTimer.current) clearTimeout(copyResetTimer.current);
    copyResetTimer.current = setTimeout(() => setCopiedInviteId(null), 2000);
  }

  // The MCP connect command. Built here rather than fetched because every
  // part of it is already on this page: the origin the person is looking at
  // (same reasoning as onCopyInvite above) and the team slug from
  // useActiveOrganization. One expression, so what is shown and what is
  // copied cannot diverge.
  //
  // Deliberately not role-gated: connecting a terminal is something every
  // member does for themselves, and the endpoint re-derives their role from
  // their own membership row on every call (lib/mcp-team.ts) - a member
  // pasting this gets a member's capability token, not the owner's.
  async function onCopyConnect() {
    setConnectCopyError(null);
    try {
      await navigator.clipboard.writeText(connectCommand);
    } catch {
      setConnectCopyError("Couldn't copy — select the command and copy it by hand.");
      return;
    }
    setCopiedConnect(true);
    if (copyResetTimer.current) clearTimeout(copyResetTimer.current);
    copyResetTimer.current = setTimeout(() => setCopiedConnect(false), 2000);
  }

  // better-auth's own remove-member endpoint (crud-members.mjs) already
  // enforces the rules that matter server-side - the "member: delete"
  // permission (owner/admin by default, plain member has none) and refusing
  // to remove the org's last owner - so this is just the UI trigger, not a
  // second copy of that logic.
  async function onRemoveMember(memberId: string) {
    if (!org) return;
    setRemovingId(memberId);
    setRemoveError(null);
    const { error } = await authClient.organization.removeMember({
      memberIdOrEmail: memberId,
      organizationId: org.id,
    });
    setRemovingId(null);
    setConfirmRemoveId(null);
    if (error) {
      setRemoveError(error.message ?? "Could not remove member");
      return;
    }
    void refetch();
  }

  // A team has exactly one owner - whoever created it - so the picker below
  // offers only member/admin and the owner's own row is never editable.
  // The rule is enforced server-side in auth.ts's beforeUpdateMemberRole
  // (better-auth's built-in check stops an admin from minting owners but
  // lets an owner promote a second one); this is only the UI half.
  async function onChangeRole(memberId: string, role: string) {
    if (!org) return;
    setUpdatingRoleId(memberId);
    setRoleError(null);
    const { error } = await authClient.organization.updateMemberRole({
      memberId,
      role,
      organizationId: org.id,
    });
    setUpdatingRoleId(null);
    if (error) {
      setRoleError(error.message ?? "Could not update role");
      return;
    }
    void refetch();
  }

  // The escape hatch on the two screens below. Both are reached *signed in*,
  // so the useful action is leaving this account, not logging into it again.
  async function onSignOut() {
    await authClient.signOut();
    router.push("/login");
  }

  async function onOffboard() {
    setOffboarding(true);
    setOffboardError(null);
    try {
      const res = await fetch("/api/team/offboard", { method: "POST" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setOffboardError(data.error ?? "Could not offboard team");
        setOffboarding(false);
        return;
      }
      await authClient.signOut();
      router.push("/login");
    } catch {
      setOffboardError("Something went wrong — try again.");
      setOffboarding(false);
    }
  }

  // No onboarding term here any more: AppShell holds the render itself while
  // it decides whether this team still needs the setup flow, so this page
  // only has to wait for its own data.
  if (orgPending || (!org && orgsPending)) {
    return (
      <AppShell>
        <PageBody width="narrow">
          <SkeletonRows count={3} />
        </PageBody>
      </AppShell>
    );
  }

  if (!org) {
    // Block 10: a returning login with exactly one team already gets it
    // activated server-side (auth.ts's databaseHooks) before this page ever
    // renders. Reaching here with exactly one still happens (a session
    // created before that fix shipped), and since a user who already
    // created their one team can't create another, sending that case to
    // "Create one" is a dead end - so any membership at all gets the
    // picker, and only a user with zero teams sees the create screen.
    if (orgs && orgs.length > 0) {
      return (
        <AuthShell crossLinkLabel="Sign out" onCrossLinkClick={onSignOut}>
          <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
            {orgs.length > 1 ? "Multiple teams" : "Your teams"}
          </p>
          <h1 className="mb-3 font-sans text-3xl font-thin uppercase tracking-tight">
            Pick a team
          </h1>
          {/* Most people arrive here redirected out of /agents or /chat by
              AppShell, with no idea why they were moved. Say it. */}
          <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
            {orgs.length > 1
              ? "You're in more than one team, so Stranded won't guess which one to open. Pick one — the switcher in the sidebar changes it later."
              : "Open your team to carry on."}
          </p>
          <div className="space-y-3">
            {orgs.map((o) => (
              <button
                key={o.id}
                onClick={async () => {
                  await authClient.organization.setActive({ organizationId: o.id });
                  void refetch();
                }}
                className="rounded-lg block w-full border border-border-strong bg-card px-4 py-3 text-left font-mono text-sm uppercase tracking-widest transition-colors hover:bg-foreground hover:text-background"
              >
                {o.name}
              </button>
            ))}
          </div>
        </AuthShell>
      );
    }
    return (
      // Live-caught (6 Sep 2026): this is the *first* screen a brand-new
      // account sees, and it was reported as "Google login is broken on
      // production - it sends me back to the login page." It never did. The
      // production database is a different, empty one, so a person with teams
      // on preview arrives here with none; and this screen was the login
      // screen's own shell, centred card and all, captioned "Almost there"
      // with "Log in" offered in the corner. Nothing on it said the sign-in
      // had worked, so it read as a bounce - and /org/new was never once
      // opened on production.
      //
      // So it says, in order: you are signed in, as whom, and what is left to
      // do. Sign out replaces the "Log in" cross-link (auth-shell.tsx) - the
      // only reason to leave this screen sideways is being the wrong person.
      <AuthShell crossLinkLabel="Sign out" onCrossLinkClick={onSignOut}>
        <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
          You&rsquo;re signed in
        </p>
        <h1 className="mb-3 font-sans text-3xl font-thin uppercase tracking-tight">
          One last step
        </h1>
        <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
          Stranded keeps memory, agents and history per team, so there has to be a team before
          there is anything to open. Yours takes one field.
        </p>
        <LinkButton href="/org/new" className="w-full justify-center">
          Create your team
        </LinkButton>
        {session?.user?.email && (
          <p className="mt-6 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
            {session.user.email}
          </p>
        )}
      </AuthShell>
    );
  }

  const pendingInvitations = org.invitations?.filter((i) => i.status === "pending") ?? [];
  // Seat math, matching lib/plan.ts's seatsInUse: a pending invitation holds
  // a seat, but only while it can still be accepted. An expired one is not
  // costing the team anything, so it is listed below but not counted here.
  const liveInvitations = pendingInvitations.filter(
    (i) => !i.expiresAt || new Date(i.expiresAt).getTime() > Date.now(),
  );
  const memberCount = org.members?.length ?? 0;
  const seatsUsed = memberCount + liveInvitations.length;
  const maxMembers = teamPlan?.limits.maxMembers;
  const seatsCapped = maxMembers !== undefined && !isUnlimited(maxMembers);
  const atSeatLimit = seatsCapped && seatsUsed >= maxMembers;
  const isOwner = org.members?.some((m) => m.userId === session.user.id && m.role === "owner");
  const canManageMembers = role === "owner" || role === "admin";

  // One endpoint per team (lib/mcp-team.ts). The slug, not the id: it is the
  // half of this URL a person can read and recognise as their own team.
  const connectOrigin = typeof window === "undefined" ? "" : window.location.origin;
  const connectCommand = `claude mcp add stranded --transport http ${connectOrigin}/api/mcp/t/${org.slug}`;

  return (
    <AppShell>
      <PageHeader eyebrow="Team" title={org.name} />

      <PageBody width="narrow">
      <PageToc
        items={[
          { id: "members", label: "Members" },
          ...(pendingInvitations.length > 0 ? [{ id: "pending-invitations", label: "Invitations" }] : []),
          { id: "invite", label: "Invite" },
          { id: "connect", label: "Connect" },
          ...(isOwner ? [{ id: "danger-zone", label: "Danger" }] : []),
        ]}
      />
      <div className="space-y-10">
      <section id="members" className="scroll-mt-24">
        <SectionHeader label="Members" count={org.members?.length ?? 0} />
        <Card>
          <ul className="divide-y divide-border">
            {org.members?.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-4 px-6 py-3">
                <span className="font-mono text-sm">{m.user?.email ?? m.userId}</span>
                <div className="flex items-center gap-3">
                  {canManageMembers && m.userId !== session.user.id && m.role !== "owner" ? (
                    <Select
                      value={m.role}
                      disabled={updatingRoleId === m.id}
                      onChange={(e) => onChangeRole(m.id, e.target.value)}
                      className="w-auto py-1 text-xs"
                    >
                      <option value="member">member</option>
                      <option value="admin">admin</option>
                    </Select>
                  ) : (
                    <Badge>{m.role}</Badge>
                  )}
                  {canManageMembers && m.userId !== session.user.id && (
                    <>
                      {confirmRemoveId === m.id ? (
                        <div className="flex items-center gap-2">
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={removingId === m.id}
                            onClick={() => onRemoveMember(m.id)}
                          >
                            {removingId === m.id ? "Removing…" : "Confirm"}
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setConfirmRemoveId(null)}>
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => setConfirmRemoveId(m.id)}>
                          Remove
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {(removeError || roleError) && (
            <p role="alert" className="border-t border-border px-6 py-3 font-mono text-xs text-err">
              {removeError || roleError}
            </p>
          )}
        </Card>
        {canManageMembers && (
          <p className="mt-3 text-[13px] text-muted-foreground">
            A team has one owner — whoever created it. Everyone else is an admin or a member.
          </p>
        )}
        {/* Shown to everyone, not just admins: how full the team is isn't
            privileged information about a team you're already in, and a
            member who can see it can ask for a seat before an admin
            discovers the cap by hitting it. */}
        {seatsCapped && (
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">
            {seatsUsed} of {maxMembers} seats used
            {liveInvitations.length > 0 && ` (${liveInvitations.length} invited, not yet joined)`}.
          </p>
        )}
      </section>

      {pendingInvitations.length > 0 && (
        <section id="pending-invitations" className="scroll-mt-24">
          <SectionHeader label="Pending invitations" count={pendingInvitations.length} />
          <Card>
            <ul className="divide-y divide-border">
              {pendingInvitations.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-4 px-6 py-3">
                  <span className="truncate font-mono text-sm">{i.email}</span>
                  <div className="flex shrink-0 items-center gap-3">
                    <Badge tone="wait">{i.role ?? "member"}</Badge>
                    <button
                      onClick={() => onCopyInvite(i.id)}
                      aria-label={`Copy invite link for ${i.email}`}
                      title="Copy invite link"
                      className="rounded-lg flex h-7 w-7 items-center justify-center border border-border-strong transition-colors hover:bg-foreground hover:text-background"
                    >
                      {copiedInviteId === i.id ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span className="sr-only">
                        {copiedInviteId === i.id ? "Copied" : "Copy invite link"}
                      </span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {copyError && (
              <p
                role="alert"
                className="border-t border-border px-6 py-3 font-mono text-xs text-err"
              >
                {copyError}
              </p>
            )}
          </Card>
          <p className="mt-3 text-[13px] text-muted-foreground">
            No mail is sent yet — copy the link and send it to them yourself. It stops working
            once they join.
          </p>
        </section>
      )}

      <section id="invite" className="scroll-mt-24">
        <SectionHeader label="Invite a member" />
        <Card className="p-6">
          {/* At the cap the form goes away rather than staying live and
              failing on submit. The server refuses it either way
              (auth.ts's beforeCreateInvitation) - this is only about not
              inviting someone to type an address that can't be accepted. */}
          {atSeatLimit ? (
            <div className="space-y-3">
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                This team is full — {maxMembers} of {maxMembers} seats are taken
                {liveInvitations.length > 0 &&
                  `, including ${liveInvitations.length} invitation${liveInvitations.length === 1 ? "" : "s"} nobody has accepted yet`}
                . Remove someone, or let an invitation expire, to free a seat.
              </p>
            </div>
          ) : (
          <form onSubmit={onInvite} className="space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row">
              <div className="flex-1">
                <Field label="Email">
                  <Input
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    required
                  />
                </Field>
              </div>
              <div className="sm:w-40">
                <Field label="Role">
                  <Select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as "member" | "admin")}
                  >
                    <option value="member">member</option>
                    <option value="admin">admin</option>
                  </Select>
                </Field>
              </div>
            </div>
            {error && (
              <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                {error}
              </p>
            )}
            <Button type="submit">Invite</Button>
            {seatsCapped && (
              <p className="font-mono text-[11px] text-muted-foreground">
                {maxMembers - seatsUsed} of {maxMembers} seats left.
              </p>
            )}
          </form>
          )}
          {inviteResult && (
            <p className="mt-4 border-t border-border pt-4 text-[13px] text-muted-foreground">
              Invited {inviteResult} — copy their link from Pending invitations above.
            </p>
          )}
        </Card>
      </section>

      {/* Until now the MCP endpoint existed but was undiscoverable - the only
          place its URL appeared anywhere was a hardcoded fake host on the
          landing page. A product whose whole pitch is "one endpoint" has to
          show that endpoint to the people who bought it. */}
      <section id="connect" className="scroll-mt-24">
        <SectionHeader label="Connect your terminal" />
        <Card className="p-6">
          <p className="mb-4 text-[13px] text-foreground/70">
            Run this in any project to give Claude Code, Cursor, or Codex this team&rsquo;s shared
            memory. Each member runs it themselves and keeps their own permissions.
          </p>
          <div className="flex items-start gap-2">
            <code className="rounded-lg min-w-0 flex-1 overflow-x-auto whitespace-pre border border-border-strong bg-muted p-3 font-mono text-xs">
              {connectCommand}
            </code>
            <button
              type="button"
              onClick={onCopyConnect}
              aria-label="Copy connect command"
              title="Copy connect command"
              className="rounded-lg flex h-9 w-9 shrink-0 items-center justify-center border border-border-strong transition-colors hover:bg-foreground hover:text-background"
            >
              {copiedConnect ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span className="sr-only">{copiedConnect ? "Copied" : "Copy connect command"}</span>
            </button>
          </div>
          {connectCopyError && (
            <p role="alert" className="mt-3 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
              {connectCopyError}
            </p>
          )}
        </Card>
      </section>

      {isOwner && (
        <section id="danger-zone" className="scroll-mt-24 border-t-2 border-err-line/30 pt-10">
          <SectionHeader label={<span className="text-err">Danger zone</span>} />
          <Card className="border-err-line p-6">
            <p className="mb-4 text-[13px] text-foreground/70">
              Permanently deletes this team: archives its data, removes every member, and
              destroys its agents. This cannot be undone.
            </p>
            <Field label={`Type "${org.name}" to confirm`}>
              <Input
                value={offboardConfirm}
                onChange={(e) => setOffboardConfirm(e.target.value)}
              />
            </Field>
            {offboardError && (
              <p role="alert" className="mt-3 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                {offboardError}
              </p>
            )}
            <Button
              variant="danger"
              className="mt-4"
              disabled={offboardConfirm !== org.name || offboarding}
              onClick={onOffboard}
            >
              {offboarding ? "Offboarding…" : "Offboard team"}
            </Button>
          </Card>
        </section>
      )}
      </div>
      </PageBody>
    </AppShell>
  );
}
