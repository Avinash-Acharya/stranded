"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { fetchTeamPlan, isUnlimited } from "@/lib/plan-client";
import { AppShell, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { CodingAgentSetup } from "@/components/app/coding-agents";
import { TeamTriggerLimit } from "@/components/app/team-trigger-limit";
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
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [offboardConfirm, setOffboardConfirm] = useState("");
  const [offboarding, setOffboarding] = useState(false);
  const [offboardError, setOffboardError] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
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

  // Is this person a CUSTOMER of anything? Asked only when they have no team
  // of their own, because that is the only case where the answer changes
  // anything - see the "One last step" screen below for the dead end it closes.
  // One D1 read, and never on the loaded-team path this page normally takes.
  const { data: endUserSummary } = useQuery({
    queryKey: ["my-summary"],
    queryFn: async () => {
      const res = await fetch("/api/me/summary");
      return (await res.json()) as { teamCount?: number };
    },
    enabled: !orgPending && !org && !orgsPending && (orgs?.length ?? 0) === 0,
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

  // Fetched into a blob rather than left to a plain <a download>, for one
  // reason: an anchor navigates, so a refusal (not an owner, or past the
  // hourly window) would replace this page with raw JSON in a browser tab.
  // This way the same refusal is a sentence under the button, and the success
  // path still ends in the browser's own save dialog.
  async function onExport() {
    setExporting(true);
    setExportError(null);
    try {
      const res = await fetch("/api/team/export");
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setExportError(data.error ?? "Could not build the export.");
        return;
      }
      // The filename the agent Worker chose, so the file on disk matches what
      // the archive says it is. Falls back only if the header is missing.
      const disposition = res.headers.get("content-disposition") ?? "";
      const named = /filename="([^"]+)"/.exec(disposition)?.[1];
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = named ?? "stranded-export.json";
      link.click();
      URL.revokeObjectURL(href);
    } catch {
      setExportError("Something went wrong — try again.");
    } finally {
      setExporting(false);
    }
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
      // Not the only way between teams - the sidebar switcher is back as of
      // 19 Sep 2026 - but the only one that works from here, and this screen
      // stays regardless: it is not builder chrome, it renders only when a
      // session has no active organization at all, and without it that
      // session has no way in.
      return (
        <AuthShell crossLinkLabel="Sign out" onCrossLinkClick={onSignOut}>
          <p className="mb-1 text-[13px] text-muted-foreground">
            {orgs.length > 1 ? "Multiple teams" : "Your teams"}
          </p>
          <h1 className="mb-3 font-sans text-3xl font-thin uppercase tracking-tight">
            Pick a team
          </h1>
          {/* Most people arrive here redirected out of /agents or /chat by
              AppShell, with no idea why they were moved. Say it. */}
          <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
            {orgs.length > 1
              ? "You're in more than one team, so Stranded won't guess which one to open. Pick one — you can come back here to change it."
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
                className="rounded-lg block w-full border border-border-strong bg-card px-4 py-3 text-left text-[13px] transition-colors hover:bg-foreground hover:text-background"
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
        <p className="mb-1 text-[13px] text-muted-foreground">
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
        {/* THE WAY OUT, for somebody who is not here to build (15 Sep 2026).
            Sign-in lands on /overview, AppShell sees a session with no active
            organization and sends it here, and this screen demands a team. For
            a builder that is exactly right. For somebody who signed in from an
            agent's public page and now has a dashboard full of agents they
            USE, it was a demand to start building a product they came here to
            use, with no link anywhere out of it. Shown only when they really
            do have agents, so nothing new appears on the builder's own first
            screen. */}
        {(endUserSummary?.teamCount ?? 0) > 0 && (
          <p className="mt-5 text-[13px] leading-relaxed text-muted-foreground">
            Not here to build?{" "}
            <Link
              href="/dashboard"
              className="underline underline-offset-2 hover:text-foreground"
            >
              Go to your dashboard
            </Link>{" "}
            — the agents you already use, your connected accounts and your history are there. You
            do not need a team for any of it.
          </p>
        )}
        {session?.user?.email && (
          <p className="mt-6 text-[13px] text-muted-foreground">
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

  return (
    <AppShell>
      {/* "Team" until 15 Sep 2026, and it was the first screen after login.
          A page about inviting colleagues is the home of a product for teams;
          this one is a harness for agents that get published, so the agents are
          home now and this is where the workspace around them is configured -
          starting with the public address, which is the single most
          product-shaped fact about an organization here and appeared nowhere. */}
      <PageHeader
        eyebrow="Workspace"
        title={org.name}
        // Billing is its own page rather than a section here, because this
        // one is already eight sections long and because what Stranded
        // charges a team has nothing to do with who is in it. Reachable from
        // the header rather than the sidebar: owners and admins go looking
        // for it, and a nav row leading to "you are not allowed" for every
        // member is the disabled-control-as-upsell this app refuses to draw.
        action={
          canManageMembers ? (
            <LinkButton href="/org/billing" variant="outline">
              Billing
            </LinkButton>
          ) : null
        }
      />

      <PageBody width="narrow">
      <PageToc
        items={[
          { id: "address", label: "Address" },
          { id: "members", label: "People" },
          ...(pendingInvitations.length > 0 ? [{ id: "pending-invitations", label: "Invitations" }] : []),
          { id: "invite", label: "Invite" },
          { id: "connect", label: "Connect" },
          { id: "limits", label: "Limits" },
          ...(canManageMembers ? [{ id: "export", label: "Export" }] : []),
          ...(isOwner ? [{ id: "danger-zone", label: "Danger" }] : []),
        ]}
      />
      <div className="space-y-10">
      {/* The slug is not cosmetic: it is the routing key for every public
          agent page, and it is globally unique, which is why the reserved-word
          list exists. A builder about to publish something should be able to
          see the address they are publishing under without reading the URL bar
          of a page they have not opened yet. */}
      <section id="address" className="scroll-mt-24">
        <SectionHeader label="Public address" />
        <Card className="p-6">
          <p className="mb-4 text-[13px] leading-relaxed text-foreground/70">
            Every agent you publish lives under this address. Anyone with the link can use
            that agent — they sign in through Stranded, not through you.
          </p>
          <p className="mb-2 text-[13px] text-muted-foreground">
            Your agents
          </p>
          <p className="mb-5 break-all font-mono text-sm">
            {connectOrigin}/{org.slug}/<span className="text-muted-foreground">&lt;agent&gt;</span>
          </p>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            The address cannot be changed after a team is created — it is what every published
            link, and every connected coding agent, already points at.
          </p>
        </Card>
      </section>
      {/* Demoted from the top of the page, and renamed. Most builders here are
          one person; a roster was never the first thing they needed to see,
          and calling it "Members" made this read as a collaboration product
          rather than as the access control it actually is.

          The copy under it says what a second person is FOR (19 Sep 2026).
          Two people co-writing one agent is not a thing this product does -
          an agent is configured by talking to it, which is one socket into
          one Durable Object - so anyone reading this as a collaboration
          feature is being set up to wonder why it is here. What it is for is
          continuity: ownership cannot be transferred (auth.ts's
          beforeUpdateMemberRole), sign-in is Google-only so there is no
          password to reset, and there is no mail provider to send a recovery
          link with. An admin is the only spare key that exists, and the
          owner/admin split already draws the right line by accident - the
          only owner-only routes in the product are the two that delete the
          team (server.ts's offboard/archive and offboard/destroy). */}
      <section id="members" className="scroll-mt-24">
        <SectionHeader label="People with access" count={org.members?.length ?? 0} />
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
            <p role="alert" className="border-t border-border px-6 py-3 text-[13px] leading-relaxed text-err">
              {removeError || roleError}
            </p>
          )}
        </Card>
        {canManageMembers && (
          <div className="mt-3 space-y-2 text-[13px] leading-relaxed text-muted-foreground">
            <p>
              A team has one owner — whoever created it — and that cannot be handed over.
              Everyone else is an admin or a member.
            </p>
            <p>
              An <strong className="font-semibold text-foreground">admin</strong> can do
              everything the owner can except delete the team. That makes them your spare
              key: sign-in here is Google-only, so if you ever lose that account, an admin
              is the only person who can keep your published agents running.
            </p>
            <p>
              A <strong className="font-semibold text-foreground">member</strong> can talk to
              your agents but cannot change them — no config, no keys, no connected accounts,
              and no customer list.
            </p>
          </div>
        )}
        {/* Shown to everyone, not just admins: how full the team is isn't
            privileged information about a team you're already in, and a
            member who can see it can ask for a seat before an admin
            discovers the cap by hitting it. */}
        {seatsCapped && (
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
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
                className="border-t border-border px-6 py-3 text-[13px] leading-relaxed text-err"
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
        <SectionHeader label="Invite someone" />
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
            {/* The role picker is two words with no explanation anywhere near
                it, and the difference between them is "can keep the business
                running if you vanish" versus "can send the agent a message".
                Say it beside the control rather than only in the section
                above, which is a scroll away once this form is in view. */}
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              {inviteRole === "admin"
                ? "An admin can do everything you can except delete the team — including your model keys and connected accounts. Invite someone at this level if you want a spare key to your live agents."
                : "A member can talk to your agents, and change nothing about them. Choose admin instead if you want someone who could keep your agents running without you."}
            </p>
            <Button type="submit">Invite</Button>
            {seatsCapped && (
              <p className="text-[13px] text-muted-foreground">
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
          {/* This is a tool for the builder, not part of what they ship - and
              its copy used to read as the product ("give your coding agent
              this team's shared memory" was the old pitch, verbatim). What it
              actually is: your own coding agent reaching into this workspace.
              Nobody using a published agent ever touches it. */}
          <p className="mb-2 text-[13px] leading-relaxed text-foreground/70">
            Reach this workspace from your own coding agent — search what you have
            loaded into an agent&rsquo;s knowledge base, see what your agents have been
            doing, and run one on demand. This is for building; it is not part of what
            the people using your agents see.
          </p>
          <p className="mb-5 text-[13px] leading-relaxed text-muted-foreground">
            Pick your tool — the steps change, the endpoint doesn&rsquo;t.
          </p>

          {/* Was a single `claude mcp add` command. The product is
              model-agnostic and MCP-agnostic and the landing page says so, but
              this screen only ever spoke to Claude Code - so a Cursor or Codex
              user looked for themselves here and were not on the page. */}
          <CodingAgentSetup url={`${connectOrigin}/api/mcp/t/${org.slug}`} />

        </Card>
      </section>

      <TeamTriggerLimit canManage={canManageMembers} />
      {/* Pivot doc §10: "Agent definitions and knowledge bases are exportable.
          User data is not. State both plainly." The Danger zone below has been
          telling people to "export anything you need first" since it shipped,
          with nothing on the other end of the sentence - the only archive that
          existed ran as part of deleting the team and went to a bucket the
          builder never saw. */}
      {canManageMembers && (
        <section id="export" className="scroll-mt-24">
          <SectionHeader label="Export" />
          <Card className="p-6">
            <p className="mb-4 text-[13px] leading-relaxed text-foreground/70">
              One JSON file with every agent on this team: its instructions, its enabled
              tools, its scheduled tasks, and every knowledge document in full — the original
              text, not the embeddings.
            </p>
            <p className="mb-5 text-[13px] leading-relaxed text-muted-foreground">
              It does not contain your end users, their conversations or their identifiers,
              and it contains no credentials of any kind — no model keys, no connected-account
              tokens, no webhook secrets. The file itself lists what it leaves out, so whoever
              opens it later does not have to guess.
            </p>
            {exportError && (
              <p
                role="alert"
                className="mb-4 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
              >
                {exportError}
              </p>
            )}
            <Button onClick={onExport} disabled={exporting}>
              {exporting ? "Building export…" : "Download export"}
            </Button>
          </Card>
        </section>
      )}

      {isOwner && (
        <section id="danger-zone" className="scroll-mt-24 border-t-2 border-err-line/30 pt-10">
          <SectionHeader label={<span className="text-err">Danger zone</span>} />
          <Card className="border-err-line p-6">
            <p className="mb-4 text-[13px] text-foreground/70">
              Permanently deletes this team: removes every member and destroys every agent,
              its memory, and its stored credentials. This cannot be undone, and nothing here
              is recoverable afterwards — download the export above first.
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
