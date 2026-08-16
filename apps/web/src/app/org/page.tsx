"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { TeamNav } from "../team-nav";

export default function OrgPage() {
  const router = useRouter();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const { data: org, isPending: orgPending, refetch } = authClient.useActiveOrganization();
  const { data: orgs, isPending: orgsPending } = authClient.useListOrganizations();
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"member" | "admin">("member");
  const [inviteResult, setInviteResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    setInviteResult(`/accept-invite?id=${data.id}`);
    setInviteEmail("");
    void refetch();
  }

  if (orgPending || (!org && orgsPending)) return <p>Loading…</p>;

  if (!org) {
    // Block 10: a returning login with exactly one team already gets it
    // activated server-side (auth.ts's databaseHooks) before this page ever
    // renders - reaching here with orgs.length === 1 means a session
    // created before that fix shipped, which self-heals on next login, not
    // worth a third branch for. Only a real choice (2+) gets a picker.
    if (orgs && orgs.length > 1) {
      return (
        <main>
          <TeamNav />
          <p>Pick a team:</p>
          <ul>
            {orgs.map((o) => (
              <li key={o.id}>
                <button
                  onClick={async () => {
                    await authClient.organization.setActive({ organizationId: o.id });
                    void refetch();
                  }}
                >
                  {o.name}
                </button>
              </li>
            ))}
          </ul>
        </main>
      );
    }
    return (
      <main>
        <TeamNav />
        <p>No active team yet.</p>
        <a href="/org/new">Create one</a>
      </main>
    );
  }

  return (
    <main>
      <TeamNav />
      <h1>{org.name}</h1>

      <h2>Members</h2>
      <ul>
        {org.members?.map((m) => (
          <li key={m.id}>
            {m.user?.email ?? m.userId} — {m.role}
          </li>
        ))}
      </ul>

      {org.invitations && org.invitations.length > 0 && (
        <>
          <h2>Pending invitations</h2>
          <ul>
            {org.invitations
              .filter((i) => i.status === "pending")
              .map((i) => (
                <li key={i.id}>
                  {i.email} — {i.role ?? "member"}
                </li>
              ))}
          </ul>
        </>
      )}

      <h2>Invite a member</h2>
      <form onSubmit={onInvite}>
        <div>
          <label>
            Email
            <input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              required
            />
          </label>
        </div>
        <div>
          <label>
            Role
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as "member" | "admin")}
            >
              <option value="member">member</option>
              <option value="admin">admin</option>
            </select>
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <button type="submit">Invite</button>
      </form>
      {inviteResult && (
        <p>
          Invite link (dev only — real send is logged server-side too): {inviteResult}
        </p>
      )}
    </main>
  );
}
