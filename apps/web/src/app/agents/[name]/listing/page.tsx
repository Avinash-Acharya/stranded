"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, ExternalLink, Minus } from "lucide-react";
import { AgentSaveBar, AgentTabShell } from "@/components/app/agent-tab";
import { SectionHeader } from "@/components/app/app-shell";
import { ChatMarkdown } from "@/components/app/chat-markdown";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { ShareButton } from "@/components/app/share-agent";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { LISTING_CATEGORIES, listedCategory } from "@/lib/listing-categories";
import { Skeleton } from "@/components/ui/skeleton";
import { patchAgentConfig } from "@/lib/agent-config";
import { agentTabHref } from "@/lib/agent-nav";
import { MAX_DEMO_TURNS, type TranscriptTurn } from "@/lib/listing-demo";
import type { PublicListing } from "@/lib/listings";
import { cn } from "@/lib/utils";

// HOW THIS AGENT READS TO SOMEBODY WHO IS NOT ITS BUILDER - and, since
// 17 Sep 2026, the button that makes that page exist.
//
// This tab used to be three text inputs and a preview of a page that did not
// exist. It does now: `/<team>/<agent>` is the agent's listing, and
// `/directory` is the index over every published one. So the tab's job changed
// from "have the copy ready" to "publish it", and the shape of the page
// follows the order the work actually happens in: write the copy, record a
// demo, press the button.
//
// THE DEMO IS THE PART WORTH BEING STUBBORN ABOUT. It is not a textarea, and
// the text is not sent from this page. The builder opens their own agent the
// way a customer does - same URL, same sign-in, same connected accounts - has
// a real conversation, and then picks which of those messages to show. The
// server re-reads the transcript and slices it by id, so a published demo can
// only ever be words the agent actually produced (lib/listing-demo.ts). What
// that costs a builder is walking their own onboarding once before they can
// sell. What it buys everyone else is a directory where every demo is real.

const MAX_DESCRIPTION = 280;
const MAX_CATEGORY = 40;
const MAX_PRICING_NOTE = 80;

type ListingResponse = {
  teamSlug: string;
  listing: PublicListing | null;
  transcript: TranscriptTurn[];
  transcriptError: string | null;
  /** How many live tiers the Pricing tab holds. A listing needs a price from
   *  one place or the other, never both. */
  planCount?: number;
  error?: string;
};

function listingQueryKey(name: string) {
  return ["agent-listing", name] as const;
}

async function fetchListing(name: string): Promise<ListingResponse> {
  const res = await fetch(`/api/team/agent/${encodeURIComponent(name)}/listing`);
  const data = (await res.json()) as ListingResponse;
  if (data.error) throw new Error(data.error);
  return data;
}

export default function AgentListingPage() {
  return (
    <AgentTabShell
      tab="Listing"
      description="What a stranger sees before they decide to try this agent — and the button that puts it in the directory."
    >
      {(ctx) => <ListingTab key={ctx.name} {...ctx} />}
    </AgentTabShell>
  );
}

function ListingTab({
  name,
  displayName,
  canManage,
  config,
  invalidate,
}: Parameters<Parameters<typeof AgentTabShell>[0]["children"]>[0]) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [category, setCategory] = useState(listedCategory(config.category));
  const [description, setDescription] = useState(config.description ?? "");
  const [pricingNote, setPricingNote] = useState(config.pricingNote ?? "");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);

  // The agent drafts its own listing the first time this tab opens empty
  // (25 Sep 2026: the draft used to be a setup-chat card; the listing is now
  // part of the go-live checklist). Fills only boxes still empty.
  useEffect(() => {
    if (!canManage || config.description) return;
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/team/agent/${encodeURIComponent(name)}/listing-draft`, { method: "POST" }).catch(() => null);
      const body = (await res?.json().catch(() => ({}))) as
        | { draft?: { category: string; description: string; pricingNote: string } }
        | undefined;
      const d = body?.draft;
      if (cancelled || !d) return;
      setCategory((v) => v || listedCategory(d.category));
      setDescription((v) => v || d.description);
      setPricingNote((v) => v || d.pricingNote);
    })();
    return () => {
      cancelled = true;
    };
  }, [name, canManage, config.description]);

  const listingQuery = useQuery({
    queryKey: listingQueryKey(name),
    queryFn: () => fetchListing(name),
  });

  const publish = useMutation({
    mutationFn: async (input: {
      published?: boolean;
      draft?: boolean;
      demoMessageIds?: string[];
    }) => {
      const res = await fetch(`/api/team/agent/${encodeURIComponent(name)}/listing`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      // A first publish pays Stranded's wallet first (listing route, 28 Sep
      // 2026). The demo picked here is kept as a draft, then the checkout
      // page takes the payment and publishes.
      if (res.status === 402 && input.published) {
        await fetch(`/api/team/agent/${encodeURIComponent(name)}/listing`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ draft: true, demoMessageIds: input.demoMessageIds }),
        });
        router.push(agentTabHref(name, "go-live"));
        return {};
      }
      if (!res.ok || body.error) throw new Error(body.error ?? "That did not work.");
      return body;
    },
    onSuccess: () => {
      setPicked([]);
      void queryClient.invalidateQueries({ queryKey: listingQueryKey(name) });
    },
  });

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    // Only the three fields this tab owns - see patchAgentConfig's note on why
    // every tab sends a partial.
    const result = await patchAgentConfig(name, {
      category: category.trim() || null,
      description: description.trim() || null,
      pricingNote: pricingNote.trim() || null,
    });
    setSaving(false);
    if (!result.ok) {
      setSaveError(result.error);
      return;
    }
    setSaved(true);
    invalidate();
  }

  const data = listingQuery.data;
  const listing = data?.listing ?? null;
  const published = Boolean(listing?.publishedAt);
  const transcript = data?.transcript ?? [];
  const publicHref = data ? `/${data.teamSlug}/${name}` : null;

  // A demo can be carried over: re-publishing after an edit should not make
  // somebody re-pick the same six messages. Picking nothing means "keep what
  // is already published", and the button says so.
  const reusingDemo = picked.length === 0 && (listing?.demo.length ?? 0) > 0;
  const demoIds = reusingDemo ? listing!.demo.map((t) => t.id) : picked;

  // WHAT THE PUBLIC PAGE IS STILL SHOWING, versus what this agent's registry
  // now says.
  //
  // A published listing is a SNAPSHOT, and that is deliberate: it should say
  // what its builder decided it would say, not change under a customer because
  // somebody edited a field. What was missing is the other half of that
  // bargain - the tab showed the new copy in the form, the badge said Live, and
  // nothing anywhere admitted the two had drifted apart. So a builder could
  // "fix" their description, see it on screen, and never learn that strangers
  // were still reading the old one.
  //
  // Compared against the SAVED config rather than the form state, because an
  // unsaved edit is not drift - it is a save waiting to happen, and the save
  // bar already says so.
  const drifted = published
    ? (
        [
          ["display name", displayName, listing!.displayName],
          ["category", config.category ?? null, listing!.category],
          ["description", config.description ?? null, listing!.summary],
          ["pricing note", config.pricingNote ?? null, listing!.pricingNote],
        ] as const
      )
        .filter(([, saved, snapshot]) => (saved ?? "") !== (snapshot ?? ""))
        .map(([label]) => label)
    : [];

  const checklist = [
    { label: "A display name", done: Boolean(displayName.trim()) },
    {
      label: "Instructions, so it actually does something",
      done: Boolean(config.instructions.trim()),
    },
    { label: "A category", done: Boolean(category.trim()) },
    { label: "A description", done: Boolean(description.trim()) },
    {
      label: "A price — a tier, or a note here",
      done: Boolean(pricingNote.trim()) || (listingQuery.data?.planCount ?? 0) > 0,
    },
    {
      // OPTIONAL SINCE 21 SEP 2026, and it has to be. Publishing happens at
      // the end of onboarding now, when there is no conversation to record -
      // the builder has not been a customer of themselves yet - so a demo
      // cannot be a condition of listing without making the mandatory step
      // impossible. It stays on the list because a listing with one is worth
      // more than a listing without, and the server takes it on exactly the
      // same terms as before: ids in, text out, never a word from the browser.
      label: "A recorded conversation to show",
      done: demoIds.length > 0,
      optional: true,
    },
  ];
  const remaining = checklist.filter((c) => !c.done && !c.optional).length;

  return (
    <div className="space-y-6">
      <form onSubmit={onSubmit} className="space-y-6">
        <Card className="space-y-5 p-6">
          <SectionHeader label="Listing copy" />
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value)} disabled={!canManage}>
              <option value="">Choose a category</option>
              {LISTING_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Description"
            hint={`What this agent does, for someone who isn't you. ${description.length}/${MAX_DESCRIPTION}`}
          >
            <Textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, MAX_DESCRIPTION))}
              disabled={!canManage}
              placeholder="Triages inbound support email, answers what it can from your docs, and escalates the rest with a summary."
            />
          </Field>
          <Field
            label="Pricing note"
            hint="A sentence, not a price. Real tiers — what a payment buys and how many runs it grants — live on the Pricing tab, and those are the ones we count."
          >
            <Input
              value={pricingNote}
              onChange={(e) => setPricingNote(e.target.value.slice(0, MAX_PRICING_NOTE))}
              disabled={!canManage}
              placeholder="e.g. Free, or $5/mo via my own Stripe"
            />
          </Field>
        </Card>
        <AgentSaveBar canManage={canManage} saving={saving} saved={saved} error={saveError} />
      </form>

      {/* ------------------------------------------------------------ demo */}
      <Card className="p-6">
        <SectionHeader
          label="The demo"
          action={
            listing && listing.demo.length > 0 ? (
              <Badge tone="ok">{listing.demo.length} messages recorded</Badge>
            ) : (
              <Badge tone="neutral">Nothing recorded</Badge>
            )
          }
        />
        <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
          A listing shows a real conversation, not one you write. Open your agent the way a
          customer does — connect the accounts you ask them for, and make it actually work — then
          pick the messages worth showing. We record the words; you choose which ones.
        </p>

        {listingQuery.isPending && <Skeleton className="h-32 w-full" />}

        {data?.transcriptError && (
          <div className="rounded-lg border border-dashed border-border-strong bg-sunken px-5 py-6 text-center">
            <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
              {data.transcriptError}
            </p>
            {publicHref && (
              <LinkButton href={`/dashboard/a/${data.teamSlug}/${name}/chat`} size="sm">
                <ExternalLink className="h-3.5 w-3.5" />
                Open it as a customer
              </LinkButton>
            )}
          </div>
        )}

        {data && !data.transcriptError && transcript.length === 0 && (
          <div className="rounded-lg border border-dashed border-border-strong bg-sunken px-5 py-6 text-center">
            <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">
              You have opened this agent as a customer but not said anything to it yet.
            </p>
            <LinkButton href={`/dashboard/a/${data.teamSlug}/${name}/chat`} size="sm">
              <ExternalLink className="h-3.5 w-3.5" />
              Go and have a conversation
            </LinkButton>
          </div>
        )}

        {transcript.length > 0 && (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] text-muted-foreground">
                {picked.length === 0
                  ? reusingDemo
                    ? "Keeping the recorded demo"
                    : "Pick the messages to show"
                  : `${picked.length} of ${MAX_DEMO_TURNS} picked`}
              </p>
              {picked.length > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setPicked([])}>
                  Clear
                </Button>
              )}
            </div>
            <div className="max-h-[28rem] space-y-2 overflow-y-auto rounded-lg border border-border bg-sunken p-3">
              {transcript.map((turn) => {
                const on = picked.includes(turn.id);
                return (
                  <button
                    key={turn.id}
                    type="button"
                    disabled={!canManage}
                    onClick={() =>
                      setPicked((prev) =>
                        prev.includes(turn.id)
                          ? prev.filter((id) => id !== turn.id)
                          : [...prev, turn.id],
                      )
                    }
                    className={cn(
                      "flex w-full gap-3 rounded-md border p-3 text-left transition-colors",
                      on
                        ? "border-foreground bg-card"
                        : "border-transparent hover:border-border hover:bg-card",
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border",
                        on ? "border-foreground bg-foreground text-background" : "border-border-strong",
                      )}
                    >
                      {on && <Check className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="mb-1 block text-[12px] text-muted-foreground">
                        {turn.role === "user" ? "You asked" : "It answered"}
                      </span>
                      <span className="block text-[13px] leading-relaxed text-foreground/80">
                        {turn.text.length > 240 ? `${turn.text.slice(0, 240)}…` : turn.text}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {listing && listing.demo.length > 0 && (
          <div className="mt-6">
            <SectionHeader label={published ? "What is published now" : "The demo in your draft"} />
            <div className="space-y-3 rounded-lg border border-border-strong bg-sunken p-4">
              {listing.demo.map((turn) => (
                <div key={turn.id} className={turn.role === "user" ? "text-right" : "text-left"}>
                  <div
                    className={
                      turn.role === "user"
                        ? "inline-block max-w-[85%] rounded-md bg-foreground px-3 py-2 text-left text-[13px] leading-relaxed text-background"
                        : "inline-block max-w-[85%] rounded-md border border-border bg-card px-3 py-2 text-[13px] leading-relaxed"
                    }
                  >
                    <ChatMarkdown text={turn.text} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* --------------------------------------------------------- publish */}
      <Card className="p-6">
        <SectionHeader
          label={published ? "Published" : "Before it can be listed"}
          action={
            published ? (
              <Badge tone="ok" dot>
                Live
              </Badge>
            ) : remaining === 0 ? (
              <Badge tone="ok">Ready</Badge>
            ) : (
              <Badge tone="neutral">{remaining} to go</Badge>
            )
          }
        />
        <ul className="mb-5 space-y-2">
          {checklist.map((item) => (
            <li key={item.label} className="flex items-center gap-2 text-[13px]">
              {item.done ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-ok" aria-hidden />
              ) : (
                <Minus className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" aria-hidden />
              )}
              <span className={item.done ? "text-foreground/70" : "text-muted-foreground"}>
                {item.label}
                {item.optional && !item.done && (
                  <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                    optional
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>

        {/* SAID BEFORE THE BUTTON, NOT AFTER (21 Sep 2026). Publishing puts a
            machine-generated list of what the agent reaches, and who runs each
            server, on its public page. The instructions were published in full
            too until 30 Sep 2026 (owner): they are not any more, and this says
            so, because a builder who read the old sentence may still think
            they are. */}
        <p className="mb-4 rounded-md border border-border bg-sunken px-3 py-2 text-[13px] leading-relaxed text-muted-foreground">
          Publishing also puts a list of what your agent connects to on its public page, and
          which of those servers you run yourself. That list is read from the agent, not
          written here, and it is what a stranger weighs before signing in. Your{" "}
          <strong className="font-medium">instructions</strong>, scheduled-task prompts and
          anything you have pasted as a credential are never published or shown to customers.
        </p>

        {drifted.length > 0 && (
          <p className="mb-4 flex items-start gap-2 rounded-md border border-warn-line bg-warn-soft px-3 py-2 text-[13px] leading-relaxed text-warn">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              Your listing is behind. The public page still shows the old{" "}
              {drifted.length === 1
                ? drifted[0]
                : `${drifted.slice(0, -1).join(", ")} and ${drifted[drifted.length - 1]}`}
              . Update the listing to push {drifted.length === 1 ? "it" : "them"} live.
            </span>
          </p>
        )}

        {publish.error && (
          <p
            role="alert"
            className="mb-4 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
          >
            {publish.error instanceof Error ? publish.error.message : "That did not work."}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            disabled={!canManage || remaining > 0 || publish.isPending}
            onClick={() => publish.mutate({ published: true, demoMessageIds: demoIds })}
          >
            {published ? "Update the listing" : "Publish it"}
          </Button>
          {/* Before it is live, a builder can still see it - as the REAL page,
              the same component a stranger gets, with a banner saying nobody
              else can load it. A mock drawn here would be a preview of a
              different page, which is exactly what the old copy-preview card
              on this tab was. Saving the draft is what gives the page
              something to read, so it is its own step rather than a hidden
              side effect of pressing a link. */}
          {!published && (
            <Button
              type="button"
              variant="outline"
              disabled={!canManage || publish.isPending}
              onClick={() => publish.mutate({ draft: true, demoMessageIds: demoIds })}
            >
              Save draft
            </Button>
          )}
          {!published && listing && publicHref && (
            <LinkButton href={`${publicHref}?preview=1`} variant="ghost" size="sm">
              <ExternalLink className="h-3.5 w-3.5" />
              Preview it
            </LinkButton>
          )}
          {published && (
            <>
              {publicHref && (
                <LinkButton href={publicHref} variant="outline" size="sm">
                  <ExternalLink className="h-3.5 w-3.5" />
                  View it
                </LinkButton>
              )}
              {publicHref && (
                <ShareButton
                  url={`${typeof window === "undefined" ? "" : window.location.origin}${publicHref}`}
                  text={`I built ${listing?.displayName ?? name} - try it here:`}
                  imageSrc={`${publicHref}/opengraph-image/card`}
                />
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!canManage || publish.isPending}
                onClick={() => publish.mutate({ published: false })}
              >
                Take it down
              </Button>
            </>
          )}
        </div>

        {/* Publishing governs the DIRECTORY, never access. Said here because
            the word "publish" implies otherwise, and a builder taking a
            listing down would reasonably fear they had just cut off the
            customers they already have. */}
        <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
          {published
            ? "Listed in the directory and readable by anyone at its own address. Taking it down removes it from both — it does not switch the agent off, and the people already using it keep it."
            : "Publishing puts this agent in the directory and turns its address into a page a stranger can read. It changes nothing about who may use it: that address already works for anyone you send it to."}
        </p>
      </Card>
    </div>
  );
}
