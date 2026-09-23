"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

// The builder's reply box under a review on their own public listing
// (23 Sep 2026). Drawn only for an owner/admin of the team that owns the
// listing - the route says so, and the same route is what enforces it.
export function ReviewReply({
  team,
  agent,
  reviewId,
  existing,
}: {
  team: string;
  agent: string;
  reviewId: string;
  existing: string | null;
}) {
  const router = useRouter();
  const [canReply, setCanReply] = useState(false);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(existing ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/team/agent/${encodeURIComponent(agent)}/reviews?team=${encodeURIComponent(team)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ canReply?: boolean }>) : { canReply: false }))
      .then((b: { canReply?: boolean }) => live && setCanReply(b.canReply === true))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [team, agent]);

  if (!canReply) return null;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1.5 text-[12px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        {existing ? "Edit your reply" : "Reply"}
      </button>
    );
  }
  async function save() {
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/team/agent/${encodeURIComponent(agent)}/reviews`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ team, reviewId, reply: text }),
    });
    setSaving(false);
    if (!res.ok) {
      const b = (await res.json().catch(() => ({}))) as { error?: string };
      setError(b.error ?? "Could not save the reply.");
      return;
    }
    setOpen(false);
    router.refresh();
  }
  return (
    <div className="mt-2 max-w-2xl">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={2000}
        placeholder="Your public reply. The reviewer is notified."
        className="w-full rounded-md border border-border bg-card px-3 py-2 text-[14px] leading-relaxed outline-none focus:border-foreground"
      />
      {error && <p className="mt-1 text-[13px] text-err">{error}</p>}
      <div className="mt-2 flex gap-2">
        <Button size="sm" disabled={saving} onClick={save}>
          {saving ? "Saving…" : "Post reply"}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
