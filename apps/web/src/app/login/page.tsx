"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/app/auth-shell";
import { Button } from "@/components/ui/button";
import { GoogleIcon } from "@/components/ui/google-icon";

export default function LoginPage() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onGoogleSignIn() {
    setError(null);
    setPending(true);
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: "/org",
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
