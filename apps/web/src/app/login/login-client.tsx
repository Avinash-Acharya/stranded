"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/app/auth-shell";
import { Button } from "@/components/ui/button";
import { GoogleIcon } from "@/components/ui/google-icon";

// Only a same-origin relative path is ever honored - "next" comes from the
// URL, so treating it as a trusted redirect target without this check would
// be an open redirect (e.g. next=//evil.example).
function safeNext(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

export default function LoginClient() {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onGoogleSignIn() {
    setError(null);
    setPending(true);
    const { error } = await authClient.signIn.social({
      provider: "google",
      // An accept-invite link sends an unauthenticated visitor here with
      // ?next=/accept-invite?id=... (accept-invite-client.tsx) - without
      // forwarding it, a returning user (who already has exactly one team)
      // lands back on /org, which auth.ts's session-create hook
      // auto-activates to *that* team, silently dropping the invite they
      // came here to accept.
      callbackURL: next ?? "/org",
    });
    if (error) {
      setError(error.message ?? "Log in failed");
      setPending(false);
    }
    // On success better-auth redirects the browser to Google - nothing left
    // to do here.
  }

  return (
    <AuthShell crossLinkHref="/signup" crossLinkLabel="Sign up">
      <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-gray-500">Welcome back</p>
      <h1 className="mb-8 font-sans text-4xl font-thin uppercase tracking-tight">Log in</h1>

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
