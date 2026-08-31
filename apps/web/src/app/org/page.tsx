"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { AppShell, PageBody, PageHeader, SectionHeader } from "@/components/app/app-shell";
import { AuthShell } from "@/components/app/auth-shell";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Select } from "@/components/ui/input";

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

  useEffect(() => {
    return () => {
      if (copyResetTimer.current) clearTimeout(copyResetTimer.current);
    };
  }, []);

  // Login always lands on /org regardless of whether this team ever
  // finished onboarding (login/page.tsx's callbackURL is a fixed "/org") -
  // signing out mid-onboarding and back in previously stranded a team here
  // with no way back into the flow short of manually retyping /onboarding.
  // "Onboarding incomplete" has no dedicated flag (no D1 column for it), so
  // this reuses the same signal every other page already treats as "not set
  // up yet" (agents/memory/activity's own "No agents yet - Add your keys"
  // links): zero registered agents. Only checked for owner/admin - a plain
  // member can't complete "Meet your agent" either way (POST
  // /api/team/agent/primary is owner/admin-gated server-side), so bouncing
  // one into a flow they can't finish would just trade one dead end for
  // another.
  const role = org?.members?.find((m) => m.userId === session?.user?.id)?.role;
  const canOnboard = role === "owner" || role === "admin";
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  useEffect(() => {
    if (!org || !canOnboard) {
      setOnboardingChecked(true);
      return;
    }
    let cancelled = false;
    fetch("/api/team/agents")
      .then((res) => res.json() as Promise<{ agents?: unknown[] }>)
      .then((data) => {
        if (!cancelled) setNeedsOnboarding((data.agents?.length ?? 0) === 0);
      })
      .catch(() => {
        // Best-effort - a failed check just leaves the team page showing,
        // same as any other page's own /api/team/agents fetch failing.
      })
      .finally(() => {
        if (!cancelled) setOnboardingChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, [org, canOnboard]);

  useEffect(() => {
    if (onboardingChecked && needsOnboarding) router.push("/onboarding");
  }, [onboardingChecked, needsOnboarding, router]);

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

  if (orgPending || (!org && orgsPending) || (org && canOnboard && !onboardingChecked) || needsOnboarding) {
    return (
      <AppShell>
        <p className="font-mono text-sm text-muted-foreground">Loading…</p>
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
        <AuthShell crossLinkHref="/login" crossLinkLabel="Log in">
          <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
            {orgs.length > 1 ? "Multiple teams" : "Your teams"}
          </p>
          <h1 className="mb-6 font-sans text-3xl font-thin uppercase tracking-tight">
            Pick a team
          </h1>
          <div className="space-y-3">
            {orgs.map((o) => (
              <button
                key={o.id}
                onClick={async () => {
                  await authClient.organization.setActive({ organizationId: o.id });
                  void refetch();
                }}
                className="block w-full border-2 border-foreground bg-card px-4 py-3 text-left font-mono text-sm uppercase tracking-widest transition-colors hover:bg-foreground hover:text-background"
              >
                {o.name}
              </button>
            ))}
          </div>
        </AuthShell>
      );
    }
    return (
      <AuthShell crossLinkHref="/login" crossLinkLabel="Log in">
        <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
          Almost there
        </p>
        <h1 className="mb-6 font-sans text-3xl font-thin uppercase tracking-tight">
          No active team yet
        </h1>
        <LinkButton href="/org/new" className="w-full justify-center">
          Create one
        </LinkButton>
      </AuthShell>
    );
  }

  const pendingInvitations = org.invitations?.filter((i) => i.status === "pending") ?? [];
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
      <div className="space-y-10">
      <section>
        <SectionHeader label="Members" count={org.members?.length ?? 0} />
        <Card>
          <ul className="divide-y divide-foreground/10">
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
                            variant="outline"
                            size="sm"
                            className="border-red-700 dark:border-red-400 text-red-700 dark:text-red-400 hover:bg-red-700 dark:hover:bg-red-500 hover:text-background"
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
            <p role="alert" className="border-t border-foreground/10 px-6 py-3 font-mono text-xs text-red-700 dark:text-red-400">
              {removeError || roleError}
            </p>
          )}
        </Card>
        {canManageMembers && (
          <p className="mt-3 font-mono text-[11px] text-muted-foreground">
            A team has one owner — whoever created it. Everyone else is an admin or a member.
          </p>
        )}
      </section>

      {pendingInvitations.length > 0 && (
        <section>
          <SectionHeader label="Pending invitations" count={pendingInvitations.length} />
          <Card>
            <ul className="divide-y divide-foreground/10">
              {pendingInvitations.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-4 px-6 py-3">
                  <span className="truncate font-mono text-sm">{i.email}</span>
                  <div className="flex shrink-0 items-center gap-3">
                    <Badge tone="wait">{i.role ?? "member"}</Badge>
                    <button
                      onClick={() => onCopyInvite(i.id)}
                      aria-label={`Copy invite link for ${i.email}`}
                      title="Copy invite link"
                      className="flex h-7 w-7 items-center justify-center border border-foreground/25 transition-colors hover:bg-foreground hover:text-background"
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
                className="border-t border-foreground/10 px-6 py-3 font-mono text-xs text-red-700 dark:text-red-400"
              >
                {copyError}
              </p>
            )}
          </Card>
          <p className="mt-3 font-mono text-[11px] text-muted-foreground">
            No mail is sent yet — copy the link and send it to them yourself. It stops working
            once they join.
          </p>
        </section>
      )}

      <section>
        <SectionHeader label="Invite a member" />
        <Card className="p-6">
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
              <p role="alert" className="font-mono text-xs text-red-700 dark:text-red-400">
                {error}
              </p>
            )}
            <Button type="submit">Invite</Button>
          </form>
          {inviteResult && (
            <p className="mt-4 border-t border-foreground/10 pt-4 font-mono text-xs text-muted-foreground">
              Invited {inviteResult} — copy their link from Pending invitations above.
            </p>
          )}
        </Card>
      </section>

      {/* Until now the MCP endpoint existed but was undiscoverable - the only
          place its URL appeared anywhere was a hardcoded fake host on the
          landing page. A product whose whole pitch is "one endpoint" has to
          show that endpoint to the people who bought it. */}
      <section>
        <SectionHeader label="Connect your terminal" />
        <Card className="p-6">
          <p className="mb-4 font-mono text-xs text-foreground/70">
            Run this in any project to give Claude Code, Cursor, or Codex this team&rsquo;s shared
            memory. Each member runs it themselves and keeps their own permissions.
          </p>
          <div className="flex items-start gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto whitespace-pre border-2 border-foreground bg-foreground/5 p-3 font-mono text-xs">
              {connectCommand}
            </code>
            <button
              type="button"
              onClick={onCopyConnect}
              aria-label="Copy connect command"
              title="Copy connect command"
              className="flex h-9 w-9 shrink-0 items-center justify-center border border-foreground/25 transition-colors hover:bg-foreground hover:text-background"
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
            <p role="alert" className="mt-3 font-mono text-xs text-red-700 dark:text-red-400">
              {connectCopyError}
            </p>
          )}
        </Card>
      </section>

      {isOwner && (
        <section className="border-t-2 border-red-700 dark:border-red-400/30 pt-10">
          <SectionHeader label={<span className="text-red-700 dark:text-red-400">Danger zone</span>} />
          <Card className="border-red-700 dark:border-red-400 p-6">
            <p className="mb-4 font-mono text-xs text-foreground/70">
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
              <p role="alert" className="mt-3 font-mono text-xs text-red-700 dark:text-red-400">
                {offboardError}
              </p>
            )}
            <Button
              variant="outline"
              className="mt-4 border-red-700 dark:border-red-400 text-red-700 dark:text-red-400 hover:bg-red-700 dark:hover:bg-red-500 hover:text-background"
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
