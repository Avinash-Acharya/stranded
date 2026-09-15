"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeToggleIcon } from "@/components/app/theme-toggle";
import { Field, Input, Select } from "@/components/ui/input";
import {
  BODY_MAX,
  CONNECTION_TURNAROUND,
  FEEDBACK_KINDS,
  FEEDBACK_KIND_LABEL,
  TITLE_MAX,
  backToAppUrl,
  parseKindFilter,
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

const KIND_TONE: Record<FeedbackKind, "ok" | "wait" | "err" | "neutral"> = {
  bug: "err",
  feature: "neutral",
  connection: "wait",
};

// What the composer asks for, per kind. A connection request that only says
// "Linear" is not actionable - which account, to do what - so its prompts ask
// for the tool by name and for the job it is meant to do, which is also the
// only way to tell a two-hour integration from a two-week one.
const KIND_PROMPTS: Record<FeedbackKind, { title: string; body: string }> = {
  bug: {
    title: "What went wrong, in one line",
    body: "What you did, what happened, what you expected instead.",
  },
  feature: {
    title: "What you want to be able to do",
    body: "What problem it would solve for you.",
  },
  connection: {
    title: "Which tool should Stranded connect to?",
    body: "What you would want an agent to do with it - read issues, post updates, search docs.",
  },
};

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

  // Where "Back to app" goes. Computed from ?from= (see the effect below)
  // rather than being the app's bare origin, which on production is the
  // marketing landing page - see backToAppUrl for why that read as a logout.
  const [backHref, setBackHref] = useState(() => backToAppUrl(appUrl, null));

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

  // The board is opened from inside the app with two things attached: where
  // the person came from (?from=, so leaving returns them there) and, for the
  // "Request a connection" buttons on the Connections screens, which kind to
  // compose (?kind=connection). That is what lets a connection request be a
  // one-click affordance wherever the missing tool was noticed, without a
  // second form, a second table or a second inbox existing anywhere.
  //
  // Read once from window.location rather than through useSearchParams: these
  // are an opening state, not something to re-render on, and this page is
  // reached on a second hostname via a config rewrite (next.config.ts).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setBackHref(backToAppUrl(appUrl, params.get("from")));
    const requested = parseKindFilter(params.get("kind"));
    if (requested) {
      setKind(requested);
      setComposerOpen(true);
    }
  }, [appUrl]);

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
      <header className="border-b border-border-strong">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-5 sm:px-6">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
              Stranded
            </p>
            <h1 className="font-sans text-2xl font-thin uppercase tracking-tight">Feedback</h1>
          </div>
          {/* Absolute, and specific: from this hostname a bare path would
              resolve against the board rather than the app, and the app's
              bare origin is the marketing landing page. backToAppUrl turns
              ?from= into the page this visit actually started on. */}
          <div className="flex items-center gap-4">
            <a
              href={backHref}
              className="font-mono text-xs uppercase tracking-widest underline-offset-4 hover:underline"
            >
              ← Back to app
            </a>
            <ThemeToggleIcon />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        {unauthenticated ? (
          <Card className="p-6 text-center">
            <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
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
                  <option value="connection">Connections</option>
                </Select>
              </div>
              <Button size="sm" onClick={() => setComposerOpen((open) => !open)}>
                {composerOpen ? "Cancel" : "+ New post"}
              </Button>
            </div>

            {composerOpen && (
              <Card className="mb-6 p-5">
                <form onSubmit={submit} className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {FEEDBACK_KINDS.map((k) => (
                      <Button
                        key={k}
                        type="button"
                        size="sm"
                        variant={kind === k ? "default" : "outline"}
                        onClick={() => setKind(k)}
                      >
                        {k === "bug"
                          ? "Bug"
                          : k === "feature"
                            ? "Feature request"
                            : "Connection request"}
                      </Button>
                    ))}
                  </div>
                  {/* The promise, restated where the request is actually being
                      written rather than only on the button that led here -
                      somebody who picked "Connection" inside the composer
                      never passed that button. */}
                  {kind === "connection" && (
                    <p className="rounded-lg border border-border bg-foreground/[0.03] px-3 py-2 text-[13px] leading-relaxed text-foreground/70">
                      Name the tool and we will add it within {CONNECTION_TURNAROUND}.
                    </p>
                  )}
                  <Field label="title">
                    <Input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      maxLength={TITLE_MAX}
                      placeholder={KIND_PROMPTS[kind].title}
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
                      placeholder={KIND_PROMPTS[kind].body}
                    />
                  </Field>
                  {submitError && (
                    <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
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
              <p role="alert" className="mb-4 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                {error}
              </p>
            )}

            {posts === null && (
              <div className="space-y-3" role="status" aria-label="Loading">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Card key={i} className="flex gap-4 p-4">
                    <div className="flex shrink-0 flex-col items-center gap-1.5 pt-1">
                      <Skeleton className="h-6 w-6" />
                      <Skeleton className="h-3 w-4" />
                      <Skeleton className="h-6 w-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <Skeleton className="mb-2 h-4 w-16" />
                      <Skeleton className="mb-2 h-4 w-2/3" />
                      <Skeleton className="h-3 w-1/3" />
                    </div>
                  </Card>
                ))}
              </div>
            )}

            {posts !== null && posts.length === 0 && !error && (
              <Card className="p-6 text-center">
                <p className="text-sm text-muted-foreground">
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
                          : "border-border-strong hover:bg-foreground hover:text-background",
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
                          : "border-border-strong hover:bg-foreground hover:text-background",
                      )}
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      {/* Looked up with a fallback rather than indexed
                          blindly: `kind` is a text column, so a row written by
                          a build other than this one still has to render. */}
                      <Badge tone={KIND_TONE[post.kind as FeedbackKind] ?? "neutral"}>
                        {FEEDBACK_KIND_LABEL[post.kind as FeedbackKind] ?? post.kind}
                      </Badge>
                      {post.status !== "open" && (
                        <Badge tone={STATUS_TONE[post.status] ?? "neutral"}>{post.status}</Badge>
                      )}
                    </div>
                    <p className="font-sans text-base font-bold leading-snug">{post.title}</p>
                    {post.body && (
                      <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/70">
                        {post.body}
                      </p>
                    )}
                    <p className="mt-2 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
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
