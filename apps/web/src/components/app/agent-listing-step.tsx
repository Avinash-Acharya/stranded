"use client";

import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";

// LISTING IS NOT OPTIONAL ANY MORE (21 Sep 2026).
//
// Every agent made here gets a public listing, and this is where its words
// are settled - the last step of onboarding, before "Meet your agent". The
// agent drafts, the builder edits, and the submit is what publishes. There is
// no skip link on this card and that is the whole point of it: a directory
// that fills only when somebody remembers to go and press Publish on a tab
// they have never opened is a directory that stays empty, and an empty
// directory reads as a dead platform to the next person who arrives.
//
// WHAT THE BUILDER IS AGREEING TO IS SAID ON THE CARD, in the sentence above
// the button and again in the Terms. Publishing by default is a real change
// in what this product does with somebody's work, and a change like that
// which is only discoverable afterwards is the kind people are right to be
// angry about. So the address is printed in full, before they submit, and
// "you can unlist it whenever you like" is stated where they can act on it -
// unlisting is one button on the Listing tab.
//
// THE DRAFT IS NEVER A BLOCKER. `draftListing` on the agent side cannot
// throw: no model key, a provider outage, a refusal and a malformed answer
// all come back as the agent's own purpose with two empty boxes. So this card
// shows a form either way, and the only thing a failed draft costs is that
// the builder writes the sentence themselves.

const MAX_CATEGORY = 40;
const MAX_DESCRIPTION = 280;
const MAX_PRICING_NOTE = 80;

type Draft = { category: string; description: string; pricingNote: string };

export function AgentListingStep({
  agentName,
  onDone,
}: {
  agentName: string;
  onDone: () => void;
}) {
  const { data: org } = authClient.useActiveOrganization();
  const [drafting, setDrafting] = useState(true);
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [pricingNote, setPricingNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!agentName) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/team/agent/${encodeURIComponent(agentName)}/listing-draft`,
          { method: "POST" },
        );
        const body = (await res.json()) as { draft?: Draft };
        if (cancelled || !body.draft) return;
        // Only ever FILLS a box, never clears one. The request is slow enough
        // that somebody can start typing before it lands, and a draft that
        // wipes what they wrote is worse than no draft at all.
        setCategory((v) => v || body.draft!.category);
        setDescription((v) => v || body.draft!.description);
        setPricingNote((v) => v || body.draft!.pricingNote);
      } catch {
        // Deliberately silent. The form below works without a draft, and an
        // error box on a step nobody can skip only tells them they are stuck
        // when they are not.
      } finally {
        if (!cancelled) setDrafting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [agentName]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      // The copy first, then the publish. Two calls because they are two
      // stores - the words live on the team registry, the listing is a row in
      // D1 - and the publish SNAPSHOTS the words, so it has to run second or
      // it would snapshot whatever was there before this edit.
      const patch = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/config`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          category: category.trim(),
          description: description.trim(),
          pricingNote: pricingNote.trim(),
        }),
      });
      if (!patch.ok) {
        const body = (await patch.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "Could not save your listing.");
      }
      const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/listing`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        // No demo. There is nothing to record yet - the builder has not used
        // their own agent as a customer, which is the only way a demo can be
        // made. The Listing tab asks for one later.
        body: JSON.stringify({}),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok || body.error) throw new Error(body.error ?? "Could not publish your listing.");
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish your listing.");
    } finally {
      setSubmitting(false);
    }
  }

  const address = org?.slug
    ? `stranded.page/${org.slug}/${agentName}`
    : `stranded.page/‹your-org›/${agentName}`;
  const ready = category.trim().length > 0 && description.trim().length > 0;

  return (
    <Card className="p-6 sm:p-8">
      <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
        Its listing
      </h2>
      <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
        Your agent wrote this about itself. Change anything that is wrong — these are the
        words a stranger reads in the directory before deciding to use it.
      </p>

      <form onSubmit={onSubmit} className="space-y-5">
        <Field
          label="Category"
          hint="One or two words. What kind of job this is, not what it is called."
        >
          <Input
            value={category}
            onChange={(e) => setCategory(e.target.value.slice(0, MAX_CATEGORY))}
            placeholder={drafting ? "Writing…" : "e.g. customer support, research, coding"}
          />
        </Field>

        <Field
          label="Description"
          hint={`What it does, for someone who isn't you. ${description.length}/${MAX_DESCRIPTION}`}
        >
          <Textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, MAX_DESCRIPTION))}
            placeholder={
              drafting
                ? "Writing…"
                : "Triages inbound support email, answers what it can from your docs, and escalates the rest with a summary."
            }
          />
        </Field>

        <Field
          label="What it costs"
          hint="A sentence, not a price. Real tiers live on the Pricing tab later, and those are the ones we count. Leave it blank if it is free for now."
        >
          <Input
            value={pricingNote}
            onChange={(e) => setPricingNote(e.target.value.slice(0, MAX_PRICING_NOTE))}
            placeholder={drafting ? "Writing…" : "e.g. Free while I am testing it"}
          />
        </Field>

        {/* The consequence, in full, above the button that causes it. */}
        <div className="rounded-lg border border-border bg-foreground/[0.03] p-4">
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            This publishes your agent to the public directory at{" "}
            <span className="font-mono text-[12px] text-foreground">{address}</span>. Its
            instructions and the tools it can reach are shown there too, so anyone deciding
            whether to trust it can see what it does. Your customers&apos; conversations are
            never part of a listing. You can change the words or unlist it at any time from
            the agent&apos;s Listing tab.
          </p>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
          >
            {error}
          </p>
        )}

        {/* No skip link, deliberately - see this file's header. The button is
            disabled until the two fields a listing cannot be read without are
            filled, rather than letting the submit fail on the server's own
            copy gate and reporting it as an error. */}
        <Button
          type="submit"
          disabled={submitting || !ready}
          className="w-full justify-center"
        >
          {submitting ? "Publishing…" : "Publish and continue"}
        </Button>
      </form>
    </Card>
  );
}
