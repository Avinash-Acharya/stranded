"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/app/auth-shell";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

function slugify(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export default function NewOrgPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { data, error } = await authClient.organization.create({
      name,
      slug: slugify(name),
    });
    if (error || !data) {
      setError(error?.message ?? "Could not create organization");
      return;
    }
    // better-auth does not auto-activate a newly created org in the session.
    await authClient.organization.setActive({ organizationId: data.id });
    // Block 9's activation funnel counts "signup" per-team (fired here, at
    // team creation) rather than per-account - every other funnel step is
    // already per-team, and there's no active org yet at raw account signup
    // for this event to attach to. Best-effort: onboarding still works if
    // this fails, so it's not awaited-and-blocking.
    void fetch("/api/team/funnel", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "signup" }),
    });
    router.push("/onboarding");
  }

  return (
    <AuthShell crossLinkHref="/login" crossLinkLabel="Log in">
      <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-gray-500">One more thing</p>
      <h1 className="mb-8 font-sans text-4xl font-thin uppercase tracking-tight">Create a team</h1>

      <form onSubmit={onSubmit} className="space-y-5">
        <Field label="Team name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        {error && (
          <p role="alert" className="font-mono text-xs text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full justify-center">
          Create team
        </Button>
      </form>
    </AuthShell>
  );
}
