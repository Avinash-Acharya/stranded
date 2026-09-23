"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// The last card on the account page. Two presses and a typed word, because
// this is the one control in the product that cannot be undone.
export function DeleteAccount() {
  const [armed, setArmed] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/me/account", { method: "DELETE" });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setError(body.error ?? "Could not delete your account.");
      setBusy(false);
      return;
    }
    window.location.href = "/";
  }

  return (
    <Card className="border-err-line p-5">
      <p className="text-[13px] font-semibold text-foreground">Delete your account</p>
      <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
        Deletes your conversations with every agent, the accounts you connected to them, your
        reviews and your sign-in. It cannot be undone. Access you granted at Google or another
        service is removed from Stranded, but revoke it there too if you want the grant itself gone.
      </p>
      {!armed ? (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setArmed(true)}>
          Delete account…
        </Button>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder='Type "delete"'
            aria-label='Type "delete" to confirm'
            className="h-8 rounded-md border border-border bg-card px-2 text-[13px] outline-none focus:border-foreground"
          />
          <Button size="sm" disabled={typed !== "delete" || busy} onClick={run}>
            {busy ? "Deleting…" : "Delete everything"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setArmed(false)}>
            Cancel
          </Button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-[13px] text-err">{error}</p>}
    </Card>
  );
}
