"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";

// LEAVING A REVIEW, FROM THE PUBLIC PAGE (22 Sep 2026).
//
// THE ONLY CLIENT ISLAND IN AN OTHERWISE SERVER-RENDERED PAGE, and it stays
// that way deliberately: the reviews themselves are rendered on the server so
// a visitor who is not signed in - which is most of them, on a directory -
// reads them with no JavaScript at all. This is the write half, and it
// renders NOTHING until the read says this person may use it.
//
// "MAY" IS NOT DECIDED HERE. `/api/me/reviews` asks the operator's own TeamDO
// whether this person has actually run the agent. A hidden form is not a
// permission (the same lesson `end_user_uploads` learned about a hidden
// paperclip) - the POST re-checks, so the worst a tampered client can do is
// get a 403.
//
// SAYING NOTHING RATHER THAN SAYING NO. A stranger reading a listing is not
// shown a greyed-out "you cannot review this" - that is the
// disabled-control-as-upsell the customer sidebar already refuses to draw.
// They see the reviews and nothing else.

type OwnReview = { rating: number; body: string | null; authorName: string };
type Eligibility = {
  eligible: boolean;
  own: OwnReview | null;
  suggestedName: string | null;
  error?: string;
};

export function AgentReviewForm({ team, agent }: { team: string; agent: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const queryKey = ["agent-review-mine", team, agent] as const;

  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<Eligibility> => {
      const res = await fetch(
        `/api/me/reviews?team=${encodeURIComponent(team)}&agent=${encodeURIComponent(agent)}`,
      );
      // 401 and 404 are the ordinary answers for "not signed in" and "not a
      // customer of this team". Neither is an error worth a retry or a
      // message; both mean this island draws nothing.
      if (!res.ok) return { eligible: false, own: null, suggestedName: null };
      return (await res.json()) as Eligibility;
    },
    retry: false,
  });

  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [authorName, setAuthorName] = useState("");

  // Prefill once the read lands, and only from it - a later refetch must not
  // stamp on words somebody is in the middle of typing.
  useEffect(() => {
    const data = query.data;
    if (!data) return;
    setRating(data.own?.rating ?? 0);
    setBody(data.own?.body ?? "");
    setAuthorName(data.own?.authorName ?? data.suggestedName ?? "");
  }, [query.data]);

  const save = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/me/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ team, agent, rating, body, authorName }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok || payload.error) throw new Error(payload.error ?? "That did not go through.");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      // The list above this form is server-rendered, so a saved review is
      // invisible until the server renders again. `router.refresh()` is what
      // makes posting feel like posting rather than like nothing happening.
      router.refresh();
    },
  });

  const remove = useMutation({
    mutationFn: async () => {
      await fetch(
        `/api/me/reviews?team=${encodeURIComponent(team)}&agent=${encodeURIComponent(agent)}`,
        { method: "DELETE" },
      );
    },
    onSuccess: () => {
      setRating(0);
      setBody("");
      void queryClient.invalidateQueries({ queryKey });
      router.refresh();
    },
  });

  if (!query.data?.eligible) return null;
  const existing = query.data.own;

  return (
    <div className="mt-8 rounded-lg border border-border bg-paper p-5">
      <h3 className="text-[15px] font-medium text-foreground">
        {existing ? "Your review" : "You have used this agent — say how it went"}
      </h3>

      <div className="mt-4 flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            aria-label={`${value} out of 5`}
            aria-pressed={rating === value}
            onClick={() => setRating(value)}
            className="rounded-md p-1 text-accent transition-opacity hover:opacity-80"
          >
            <Star
              className="h-6 w-6"
              strokeWidth={1.5}
              fill={value <= rating ? "currentColor" : "none"}
            />
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        <Field
          label="Shown as"
          // The consent, said at the moment it applies rather than in a
          // policy page. See `agentReview.authorName`: this is a copy the
          // author typed, which is what keeps /privacy's promise true - we
          // never hand the operator a name, the reviewer publishes one.
          hint="This name is published with your review. Change it to whatever you want shown."
        >
          <Input
            value={authorName}
            maxLength={40}
            onChange={(event) => setAuthorName(event.target.value)}
          />
        </Field>
        <Field label="What happened" hint="Optional. A rating on its own is a review too.">
          <Textarea
            value={body}
            rows={4}
            maxLength={1500}
            placeholder="What did you use it for, and did it work?"
            onChange={(event) => setBody(event.target.value)}
          />
        </Field>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          disabled={rating === 0 || save.isPending}
          onClick={() => save.mutate()}
        >
          {existing ? "Update review" : "Post review"}
        </Button>
        {existing && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Withdraw
          </Button>
        )}
      </div>

      {save.error && (
        <p role="alert" className="mt-3 text-[13px] leading-relaxed text-err">
          {(save.error as Error).message}
        </p>
      )}
    </div>
  );
}
