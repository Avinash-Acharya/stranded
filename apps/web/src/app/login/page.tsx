"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/app/auth-shell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await authClient.signIn.email({ email, password });
    if (error) {
      setError(error.message ?? "Log in failed");
      return;
    }
    router.push("/org");
  }

  return (
    <AuthShell crossLinkHref="/signup" crossLinkLabel="Sign up">
      <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-gray-500">Welcome back</p>
      <h1 className="mb-8 font-sans text-4xl font-thin uppercase tracking-tight">Log in</h1>

      <form onSubmit={onSubmit} className="space-y-5">
        <Field label="Email">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Password">
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        {error && (
          <p role="alert" className="font-mono text-xs text-red-700">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full justify-center">
          Log in
        </Button>
      </form>
    </AuthShell>
  );
}
