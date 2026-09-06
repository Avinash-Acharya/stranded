"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AuthShell } from "@/components/app/auth-shell";
import { Button, LinkButton } from "@/components/ui/button";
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
  // The switcher already hides "New team" from anyone who has used their one
  // create, but this page is a plain URL - so it asks the same question
  // itself rather than letting someone fill in a form that can only be
  // refused on submit. null = not answered yet; the form stays hidden until
  // it is, since flashing a form and then replacing it reads as a glitch.
  const [canCreate, setCanCreate] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/team/can-create")
      .then(async (res) => {
        // Only a 200 carries an answer. Reading `canCreate` off a non-ok body
        // defaulted it to false, so a 401 - the route's own answer for "no
        // session yet" - rendered "You already have a team" at someone who
        // has none, which is both wrong and a dead end.
        if (!res.ok) return { canCreate: true };
        return (await res.json()) as { canCreate?: boolean };
      })
      .then((data) => {
        if (!cancelled) setCanCreate(data.canCreate ?? true);
      })
      .catch(() => {
        // Fail open here, unlike the switcher: this page was navigated to
        // deliberately, and the create hook is the real enforcement - a
        // network hiccup shouldn't strand someone who is entitled to create.
        if (!cancelled) setCanCreate(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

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

  // This page is only ever reached with a session, so the corner offers the
  // way out of the account rather than the way into it - see auth-shell.tsx.
  async function onSignOut() {
    await authClient.signOut();
    router.push("/login");
  }

  if (canCreate === null) return null;

  if (canCreate === false) {
    return (
      <AuthShell crossLinkLabel="Sign out" onCrossLinkClick={onSignOut}>
        <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
          One team per person
        </p>
        <h1 className="mb-6 font-sans text-3xl font-thin uppercase tracking-tight">
          You already have a team
        </h1>
        <p className="mb-8 font-mono text-sm text-muted-foreground">
          Each account creates one team. You can still be invited into as many others as you
          like — ask an owner to send you an invite.
        </p>
        <LinkButton href="/org" className="w-full justify-center">
          Back to your team
        </LinkButton>
      </AuthShell>
    );
  }

  return (
    <AuthShell crossLinkLabel="Sign out" onCrossLinkClick={onSignOut}>
      <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">One more thing</p>
      <h1 className="mb-8 font-sans text-4xl font-thin uppercase tracking-tight">Create a team</h1>

      <form onSubmit={onSubmit} className="space-y-5">
        <Field label="Team name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        {error && (
          <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 font-mono text-xs leading-relaxed text-err">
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
