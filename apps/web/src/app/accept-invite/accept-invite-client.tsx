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
        <p className="font-mono text-sm text-gray-600">Missing invitation id.</p>
      </AuthShell>
    );
  }

  if (!session) {
    return (
      <AuthShell crossLinkHref="/login" crossLinkLabel="Log in">
        <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-gray-500">
          One step first
        </p>
        <h1 className="mb-6 font-sans text-3xl font-thin uppercase tracking-tight">
          Sign up or log in
        </h1>
        <p className="mb-6 font-mono text-sm text-gray-600">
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
    const { data, error } = await authClient.organization.acceptInvitation({
      invitationId: invitationId!,
    });
    if (error) {
      setError(error.message ?? "Could not accept invitation");
      return;
    }
    // better-auth's accept endpoint adds the membership but leaves the
    // session's active org alone, so someone who already had a team would
    // click "join" and land right back in the old one. Switch to the team
    // they just accepted - the shell's team switcher is how they get back.
    const joinedOrgId = data?.invitation?.organizationId;
    if (joinedOrgId) {
      await authClient.organization.setActive({ organizationId: joinedOrgId });
    }
    router.push("/org");
  }

  return (
    <AuthShell crossLinkHref="/login" crossLinkLabel="Log in">
      <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-gray-500">Invitation</p>
      <h1 className="mb-8 font-sans text-4xl font-thin uppercase tracking-tight">Join team</h1>
      {error && (
        <p role="alert" className="mb-4 font-mono text-xs text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <Button onClick={onAccept} className="w-full justify-center">
        Accept invitation
      </Button>
    </AuthShell>
  );
}
