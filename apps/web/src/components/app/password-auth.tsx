"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

// Email + password, under the Google button (owner, 23 Sep 2026). A new
// account cannot sign in until it clicks the link we mail it (auth.ts,
// requireEmailVerification), so "check your email" is the end of sign-up.

export function PasswordAuth({ mode, callbackURL }: { mode: "signup" | "login"; callbackURL: string }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const res =
      mode === "signup"
        ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password, callbackURL })
        : await authClient.signIn.email({ email: email.trim(), password, callbackURL });
    setPending(false);
    if (res.error) {
      if (res.error.status === 403) {
        setSent("We sent you a new confirmation link. Open it, then log in.");
        return;
      }
      setError(res.error.message ?? "That did not work. Try again.");
      return;
    }
    if (mode === "signup") setSent(`We sent a link to ${email.trim()}. Open it to finish signing up.`);
    else window.location.href = callbackURL;
  }

  async function forgot() {
    if (!email.trim()) {
      setError("Type your email first.");
      return;
    }
    setError(null);
    const res = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: "/reset-password" });
    if (res.error) setError(res.error.message ?? "That did not work. Try again.");
    else setSent(`If ${email.trim()} has an account, a reset link is on its way.`);
  }

  if (sent) {
    return <p className="rounded-md bg-ok-soft px-3 py-2.5 text-[14px] leading-relaxed text-ok">{sent}</p>;
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {mode === "signup" && (
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
        </Field>
      )}
      <Field label="Email">
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
      </Field>
      <Field label="Password" hint={mode === "signup" ? "At least 8 characters." : undefined}>
        <Input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          minLength={8}
          required
        />
      </Field>
      {error && (
        <p role="alert" className="rounded-md bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-full justify-center">
        {pending ? "One moment…" : mode === "signup" ? "Sign up" : "Log in"}
      </Button>
      {mode === "login" && (
        <button type="button" onClick={forgot} className="text-[13px] text-muted-foreground underline underline-offset-2 hover:text-foreground">
          Forgot password?
        </button>
      )}
    </form>
  );
}

export function OrDivider() {
  return (
    <div className="my-5 flex items-center gap-3 text-[12px] text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      or
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
