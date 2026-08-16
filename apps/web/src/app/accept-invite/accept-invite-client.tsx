"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export default function AcceptInviteClient() {
  const router = useRouter();
  const params = useSearchParams();
  const invitationId = params.get("id");
  const { data: session, isPending } = authClient.useSession();
  const [error, setError] = useState<string | null>(null);

  if (isPending) return null;

  if (!invitationId) {
    return (
      <main>
        <p>Missing invitation id.</p>
      </main>
    );
  }

  if (!session) {
    return (
      <main>
        <p>Sign up or log in first, then come back to this link.</p>
        <p>
          <a href={`/signup?next=/accept-invite?id=${invitationId}`}>Sign up</a> ·{" "}
          <a href={`/login?next=/accept-invite?id=${invitationId}`}>Log in</a>
        </p>
      </main>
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
    router.push("/org");
  }

  return (
    <main>
      <h1>Join team</h1>
      {error && <p role="alert">{error}</p>}
      <button onClick={onAccept}>Accept invitation</button>
    </main>
  );
}
