"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/app/auth-shell";
import { Button } from "@/components/ui/button";
import { GoogleIcon } from "@/components/ui/google-icon";
import { safeNext } from "@/lib/safe-next";
import { OrDivider, PasswordAuth } from "@/components/app/password-auth";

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
      newUserCallbackURL: next ?? "/onboarding",
      callbackURL: next ?? "/overview",
    });
    if (error) {
      setError(error.message ?? "Sign up failed");
      setPending(false);
    }
  }

  return (
    <AuthShell crossLinkHref={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} crossLinkLabel="Log in">
      <p className="mb-1 text-[13px] text-muted-foreground">Get started</p>
      <h1 className="mb-8 font-sans text-4xl font-thin uppercase tracking-tight">Sign up</h1>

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
      <PasswordAuth mode="signup" callbackURL={next ?? "/onboarding"} />
    </AuthShell>
  );
}
