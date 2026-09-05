"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";

const USERNAME_RE = /^[a-z0-9_-]{3,20}$/;

// Blocks the whole app for a member whose row has no username yet -
// existing members backfilled by the 0003 migration included, not just new
// signups (app-shell.tsx checks on every load, not just at onboarding).
// "Stop everything and ask right away" per the product decision: this
// renders in place of AppShell's nav/children entirely, not a dismissible
// banner, and unblocks in place (`onSet`) with no page reload once saved.
export function UsernameGate({ onSet }: { onSet: (username: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const username = value.trim().toLowerCase();
    if (!USERNAME_RE.test(username)) {
      setError("3-20 characters: lowercase letters, numbers, - or _");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/team/username", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username }),
      });
      const data = (await res.json()) as { username?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not save that username");
        return;
      }
      onSet(data.username ?? username);
    } catch {
      setError("Could not save that username - try again");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--page-bg)] px-6">
      <Card className="w-full max-w-sm p-6">
        <h1 className="mb-2 font-mono text-sm font-bold uppercase tracking-[0.2em]">Pick a username</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          Unique within this team - shown wherever your actions are attributed (activity, memory, approvals).
        </p>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Username">
            <Input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoFocus
              maxLength={20}
              autoComplete="off"
            />
          </Field>
          {error && (
            <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 font-mono text-xs leading-relaxed text-err">
              {error}
            </p>
          )}
          <Button type="submit" disabled={saving || !value.trim()} className="w-full">
            {saving ? "Saving..." : "Continue"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
