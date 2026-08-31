"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import {
  BODY_MAX,
  TITLE_MAX,
  type FeedbackKind,
  type FeedbackSort,
} from "@/lib/feedback";
import { cn } from "@/lib/utils";

type Post = {
  id: string;
  kind: string;
  title: string;
  body: string;
  status: string;
  createdAt: number;
  authorName: string | null;
  authorId: string;
  score: number;
  myVote: number;
};

const STATUS_TONE: Record<string, "ok" | "wait" | "err" | "neutral"> = {
  shipped: "ok",
  planned: "wait",
  declined: "err",
  open: "neutral",
};

function timeAgo(ms: number): string {
  const seconds = Math.max(1, Math.round((Date.now() - ms) / 1000));
  const units: [number, string][] = [
    [60, "s"],
    [60, "m"],
    [24, "h"],
    [365, "d"],
  ];
  let value = seconds;
  let label = "s";
  for (const [step, next] of units) {
    if (value < step) break;
    value = Math.round(value / step);
    label = next;
  }
  return `${value}${label} ago`;
}

export function FeedbackBoard({ appUrl }: { appUrl: string }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<FeedbackSort>("top");
  const [kindFilter, setKindFilter] = useState<FeedbackKind | "">("");

  const [composerOpen, setComposerOpen] = useState(false);
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Every vote in flight, so a double-click can't send two requests for the
  // same post - the unique index would keep the data honest either way, but
  // the second response would arrive with a stale count and flicker the UI.
  const [voting, setVoting] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setError(null);
    const params = new URLSearchParams({ sort });
    if (kindFilter) params.set("kind", kindFilter);
    try {
      const res = await fetch(`/api/feedback?${params}`, { cache: "no-store" });
      if (res.status === 401) {
        setUnauthenticated(true);
        setPosts([]);
        return;
      }
      const data = (await res.json()) as { posts?: Post[]; error?: string };
      if (data.error) {
        setError(data.error);
        return;
      }
      setUnauthenticated(false);
      setPosts(data.posts ?? []);
    } catch {
      setError("Could not load the board — try again.");
    }
  }, [sort, kindFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function vote(post: Post, value: 1 | -1) {
    if (voting.has(post.id)) return;
    setVoting((prev) => new Set(prev).add(post.id));
    // Optimistic: the arithmetic here mirrors resolveVote's three cases
    // (cast / flip / withdraw), so the number moves the moment you click and
    // the reload below only ever confirms it.
    const previous = post.myVote === 0 ? null : post.myVote > 0 ? 1 : -1;
    const nextVote = previous === value ? 0 : value;
    setPosts(
      (prev) =>
        prev?.map((p) =>
          p.id === post.id ? { ...p, myVote: nextVote, score: p.score - post.myVote + nextVote } : p,
        ) ?? null,
    );
    try {
      const res = await fetch(`/api/feedback/${post.id}/vote`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ value }),
      });
      if (!res.ok) await load();
    } catch {
      // Put the real numbers back rather than leaving an optimistic guess on
      // screen for the rest of the session.
      await load();
    } finally {
      setVoting((prev) => {
        const next = new Set(prev);
        next.delete(post.id);
        return next;
      });
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, title, body }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setSubmitError(data.error ?? "Could not post that — try again.");
        return;
      }
      setTitle("");
      setBody("");
      setComposerOpen(false);
      await load();
    } catch {
      setSubmitError("Could not post that — try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b-2 border-foreground">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-5 sm:px-6">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              Stranded
            </p>
            <h1 className="font-sans text-2xl font-thin uppercase tracking-tight">Feedback</h1>
          </div>
          {/* Absolute, not "/": from this hostname a bare path would resolve
              against the board, not the app. */}
          <a
            href={appUrl || "/"}
            className="font-mono text-xs uppercase tracking-widest underline-offset-4 hover:underline"
          >
            ← Back to app
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        {unauthenticated ? (
          <Card className="p-6 text-center">
            <p className="mb-4 font-mono text-sm text-muted-foreground">
              The board is for Stranded users — sign in to read it, post, and vote.
            </p>
            <a
              href={`${appUrl}/login`}
              className="inline-flex items-center justify-center gap-2 border border-primary bg-primary px-8 py-4 font-mono text-sm uppercase tracking-widest text-primary-foreground hover:opacity-85"
            >
              Sign in
            </a>
          </Card>
        ) : (
          <>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {(["top", "new"] as const).map((s) => (
                  <Button
                    key={s}
                    size="sm"
                    variant={sort === s ? "default" : "outline"}
                    onClick={() => setSort(s)}
                  >
                    {s === "top" ? "Most wanted" : "Newest"}
                  </Button>
                ))}
                <Select
                  className="w-auto"
                  value={kindFilter}
                  onChange={(e) => setKindFilter(e.target.value as FeedbackKind | "")}
                  aria-label="Filter by kind"
                >
                  <option value="">All</option>
                  <option value="bug">Bugs</option>
                  <option value="feature">Features</option>
                </Select>
              </div>
              <Button size="sm" onClick={() => setComposerOpen((open) => !open)}>
                {composerOpen ? "Cancel" : "+ New post"}
              </Button>
            </div>

            {composerOpen && (
              <Card className="mb-6 p-5">
                <form onSubmit={submit} className="space-y-4">
                  <div className="flex gap-2">
                    {(["bug", "feature"] as const).map((k) => (
                      <Button
                        key={k}
                        type="button"
                        size="sm"
                        variant={kind === k ? "default" : "outline"}
                        onClick={() => setKind(k)}
                      >
                        {k === "bug" ? "Bug" : "Feature request"}
                      </Button>
                    ))}
                  </div>
                  <Field label="title">
                    <Input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      maxLength={TITLE_MAX}
                      placeholder={
                        kind === "bug"
                          ? "What went wrong, in one line"
                          : "What you want to be able to do"
                      }
                      required
                    />
                  </Field>
                  <Field label="details (optional)">
                    <textarea
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      maxLength={BODY_MAX}
                      rows={5}
                      className="w-full border-2 border-input bg-card px-3 py-2 font-mono text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
                      placeholder={
                        kind === "bug"
                          ? "What you did, what happened, what you expected instead."
                          : "What problem it would solve for you."
                      }
                    />
                  </Field>
                  {submitError && (
                    <p role="alert" className="font-mono text-xs text-red-700 dark:text-red-400">
                      {submitError}
                    </p>
                  )}
                  <Button type="submit" size="sm" disabled={submitting}>
                    {submitting ? "Posting…" : "Post"}
                  </Button>
                </form>
              </Card>
            )}

            {error && (
              <p role="alert" className="mb-4 font-mono text-xs text-red-700 dark:text-red-400">
                {error}
              </p>
            )}

            {posts === null && (
              <p className="font-mono text-sm text-muted-foreground">Loading…</p>
            )}

            {posts !== null && posts.length === 0 && !error && (
              <Card className="p-6 text-center">
                <p className="font-mono text-sm text-muted-foreground">
                  Nothing here yet. If something is broken or missing, this is the place to say so.
                </p>
              </Card>
            )}

            <div className="space-y-3">
              {(posts ?? []).map((post) => (
                <Card key={post.id} className="flex gap-4 p-4">
                  <div className="flex shrink-0 flex-col items-center gap-1 pt-1">
                    <button
                      type="button"
                      aria-label="Upvote"
                      aria-pressed={post.myVote > 0}
                      disabled={voting.has(post.id)}
                      onClick={() => void vote(post, 1)}
                      className={cn(
                        "flex h-6 w-6 items-center justify-center border transition-colors",
                        post.myVote > 0
                          ? "border-foreground bg-foreground text-background"
                          : "border-foreground/25 hover:bg-foreground hover:text-background",
                      )}
                    >
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                    <span className="font-mono text-sm font-bold tabular-nums">{post.score}</span>
                    <button
                      type="button"
                      aria-label="Downvote"
                      aria-pressed={post.myVote < 0}
                      disabled={voting.has(post.id)}
                      onClick={() => void vote(post, -1)}
                      className={cn(
                        "flex h-6 w-6 items-center justify-center border transition-colors",
                        post.myVote < 0
                          ? "border-foreground bg-foreground text-background"
                          : "border-foreground/25 hover:bg-foreground hover:text-background",
                      )}
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <Badge tone={post.kind === "bug" ? "err" : "neutral"}>
                        {post.kind === "bug" ? "Bug" : "Feature"}
                      </Badge>
                      {post.status !== "open" && (
                        <Badge tone={STATUS_TONE[post.status] ?? "neutral"}>{post.status}</Badge>
                      )}
                    </div>
                    <p className="font-sans text-base font-bold leading-snug">{post.title}</p>
                    {post.body && (
                      <p className="mt-1 whitespace-pre-wrap font-mono text-xs leading-relaxed text-foreground/70">
                        {post.body}
                      </p>
                    )}
                    <p className="mt-2 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                      {post.authorName ?? "someone"} · {timeAgo(post.createdAt)}
                    </p>
                  </div>
                </Card>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
