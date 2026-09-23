"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/app/auth-shell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

// The link in the reset email lands here with ?token= (auth.ts's
// sendResetPassword, redirectTo from password-auth.tsx).
export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (!token || params.get("error")) {
      setError("This link has expired. Ask for a new one from the log-in page.");
      return;
    }
    setPending(true);
    setError(null);
    const res = await authClient.resetPassword({ newPassword: password, token });
    setPending(false);
    if (res.error) setError(res.error.message ?? "That did not work. Ask for a new link.");
    else setDone(true);
  }

  return (
    <AuthShell crossLinkHref="/login" crossLinkLabel="Log in">
      <h1 className="mb-8 font-sans text-4xl font-thin uppercase tracking-tight">New password</h1>
      {done ? (
        <p className="rounded-md bg-ok-soft px-3 py-2.5 text-[14px] text-ok">Password changed. You can log in now.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="New password" hint="At least 8 characters.">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={8} required />
          </Field>
          {error && (
            <p role="alert" className="rounded-md bg-err-soft px-3 py-2 text-[13px] text-err">
              {error}
            </p>
          )}
          <Button type="submit" disabled={pending} className="w-full justify-center">
            {pending ? "Saving…" : "Save password"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
