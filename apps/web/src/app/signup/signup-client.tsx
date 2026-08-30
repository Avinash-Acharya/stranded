"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/app/auth-shell";
import { Button } from "@/components/ui/button";
import { GoogleIcon } from "@/components/ui/google-icon";

// Only a same-origin relative path is ever honored - see login-client.tsx's
// copy of this same check.
function safeNext(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

export default function SignupClient() {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onGoogleSignIn() {
    setError(null);
    setPending(true);
    const { error } = await authClient.signIn.social({
      provider: "google",
      // A brand-new Google account normally lands on team creation and an
      // existing one lands on /org (which redirects to /org/new itself if
      // it turns out they have none) - but an accept-invite link
      // (accept-invite-client.tsx's ?next=/accept-invite?id=...) means
      // *either* kind of account is joining an existing team, not creating
      // one, so next overrides both destinations when present.
      newUserCallbackURL: next ?? "/org/new",
      callbackURL: next ?? "/org",
    });
    if (error) {
      setError(error.message ?? "Sign up failed");
      setPending(false);
    }
  }

  return (
    <AuthShell crossLinkHref="/login" crossLinkLabel="Log in">
      <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-gray-500">Get started</p>
      <h1 className="mb-8 font-sans text-4xl font-thin uppercase tracking-tight">Sign up</h1>

      {error && (
        <p role="alert" className="mb-4 font-mono text-xs text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        className="w-full justify-center gap-3"
        disabled={pending}
        onClick={onGoogleSignIn}
      >
        <GoogleIcon className="size-4" />
        {pending ? "Redirecting…" : "Continue with Google"}
      </Button>
    </AuthShell>
  );
}
