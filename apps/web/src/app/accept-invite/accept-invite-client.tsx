"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/app/auth-shell";
import { Button, LinkButton } from "@/components/ui/button";

export default function AcceptInviteClient() {
  const router = useRouter();
  const params = useSearchParams();
  const invitationId = params.get("id");
  const { data: session, isPending } = authClient.useSession();
  const [error, setError] = useState<string | null>(null);

  if (isPending) return null;

  if (!invitationId) {
    return (
      <AuthShell crossLinkHref="/login" crossLinkLabel="Log in">
        <p className="text-[13px] leading-relaxed text-muted-foreground">Missing invitation id.</p>
      </AuthShell>
    );
  }

  if (!session) {
    return (
      <AuthShell crossLinkHref="/login" crossLinkLabel="Log in">
        <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
          One step first
        </p>
        <h1 className="mb-6 font-sans text-3xl font-thin uppercase tracking-tight">
          Sign up or log in
        </h1>
        <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
          Then come back to this link to join the team.
        </p>
        <div className="flex gap-3">
          <LinkButton
            href={`/signup?next=/accept-invite?id=${invitationId}`}
            className="flex-1 justify-center"
          >
            Sign up
          </LinkButton>
          <LinkButton
            href={`/login?next=/accept-invite?id=${invitationId}`}
            variant="outline"
            className="flex-1 justify-center"
          >
            Log in
          </LinkButton>
        </div>
      </AuthShell>
    );
  }

  async function onAccept() {
    setError(null);
    const { error } = await authClient.organization.acceptInvitation({
      invitationId: invitationId!,
    });
    if (error) {
      setError(error.message ?? "Could not accept invitation");
      return;
    }
    // No setActive needed here: better-auth's accept endpoint already writes
    // activeOrganizationId onto the session itself (crud-invites.mjs calls
    // adapter.setActiveOrganization after creating the member), so someone
    // who already had a team lands in the one they just joined, not the old
    // one. The shell's team switcher is how they get back.
    router.push("/org");
  }

  return (
    <AuthShell crossLinkHref="/login" crossLinkLabel="Log in">
      <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">Invitation</p>
      <h1 className="mb-8 font-sans text-4xl font-thin uppercase tracking-tight">Join team</h1>
      {error && (
        <p role="alert" className="mb-4 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
          {error}
        </p>
      )}
      <Button onClick={onAccept} className="w-full justify-center">
        Accept invitation
      </Button>
    </AuthShell>
  );
}
