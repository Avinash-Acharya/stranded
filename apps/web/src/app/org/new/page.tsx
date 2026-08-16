"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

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
    <main>
      <h1>Create a team</h1>
      <form onSubmit={onSubmit}>
        <div>
          <label>
            Team name
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <button type="submit">Create team</button>
      </form>
    </main>
  );
}
