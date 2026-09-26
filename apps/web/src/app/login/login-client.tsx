"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/app/auth-shell";
import { Button } from "@/components/ui/button";
import { GoogleIcon } from "@/components/ui/google-icon";
import { safeNext } from "@/lib/safe-next";
import { OrDivider, PasswordAuth } from "@/components/app/password-auth";

export default function LoginClient() {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  // `?error=` is better-auth's, from a failed Google callback (auth.ts,
  // onAPIError). Only the code is shown, never echoed free text.
  const [error, setError] = useState<string | null>(() => {
    const code = params.get("error");
    if (!code) return null;
    if (code.startsWith("state_")) return "That sign-in link expired or was already used. Try again.";
    if (code === "access_denied") return "Google sign-in was cancelled.";
    return "Google sign-in failed. Try again.";
  });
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
      // `/overview` since the agent list retired (15 Sep 2026). It used to be
      // `/agents`, which is now a redirect that has to resolve a team and its
      // agents client-side before it can move - a bounce through a loading
      // screen as the first thing a returning user sees.
      callbackURL: next ?? "/overview",
    });
    if (error) {
      setError(error.message ?? "Log in failed");
      setPending(false);
    }
    // On success better-auth redirects the browser to Google - nothing left
    // to do here.
  }

  return (
    <AuthShell crossLinkHref={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"} crossLinkLabel="Sign up">
      <p className="mb-1 text-[13px] text-muted-foreground">Welcome back</p>
      <h1 className="mb-8 font-sans text-4xl font-thin uppercase tracking-tight">Log in</h1>

      {error && (
        <p role="alert" className="mb-4 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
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
      <OrDivider />
      <PasswordAuth mode="login" callbackURL={next ?? "/overview"} />
    </AuthShell>
  );
}
