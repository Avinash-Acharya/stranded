"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/app/auth-shell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await authClient.signUp.email({ name, email, password });
    if (error) {
      setError(error.message ?? "Sign up failed");
      return;
    }
    router.push("/org/new");
  }

  return (
    <AuthShell crossLinkHref="/login" crossLinkLabel="Log in">
      <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-gray-500">Get started</p>
      <h1 className="mb-8 font-sans text-4xl font-thin uppercase tracking-tight">Sign up</h1>

      <form onSubmit={onSubmit} className="space-y-5">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label="Email">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Password">
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            required
          />
        </Field>
        {error && (
          <p role="alert" className="font-mono text-xs text-red-700">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full justify-center">
          Sign up
        </Button>
      </form>
    </AuthShell>
  );
}
