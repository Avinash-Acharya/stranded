"use client";

import { useState } from "react";
import { Check, Minus } from "lucide-react";
import { AgentSaveBar, AgentTabShell } from "@/components/app/agent-tab";
import { SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { patchAgentConfig } from "@/lib/agent-config";
import { cn } from "@/lib/utils";

// How this agent will read to somebody who is not its builder.
//
// A TAB RATHER THAN A CARD, and with two things the card did not have: a
// preview and a readiness list. The card was three inputs under the sentence
// "Shown when this agent is listed on Stranded (stage 2 — not live yet).
// Optional for now", which is a sentence that makes every field beneath it
// feel optional forever. Nobody fills in a form for a page they cannot see.
//
// So the preview shows the copy in the shape a stranger meets it, and the
// checklist says plainly what is still missing - without inventing a
// submission flow or implying a date, both of which the directory page is
// under explicit instructions not to do (pivot doc §11, and that page's own
// header). Listing is not open. What a builder can do today is have the copy
// ready, and this is the page that makes that worth doing.

/** Bounds that exist so a listing stays scannable next to other listings,
 *  not because the column is narrow. Mirrored in the counters below. */
const MAX_DESCRIPTION = 280;
const MAX_CATEGORY = 40;
const MAX_PRICING_NOTE = 80;

export default function AgentListingPage() {
  return (
    <AgentTabShell
      tab="Listing"
      description="What a stranger sees before they decide to try this agent. Not published anywhere yet — the directory is not open — but this is the copy that goes with it when it is."
    >
      {(ctx) => <ListingForm key={ctx.name} {...ctx} />}
    </AgentTabShell>
  );
}

function ListingForm({
  name,
  displayName,
  canManage,
  config,
  invalidate,
}: Parameters<Parameters<typeof AgentTabShell>[0]["children"]>[0]) {
  const [category, setCategory] = useState(config.category ?? "");
  const [description, setDescription] = useState(config.description ?? "");
  const [pricingNote, setPricingNote] = useState(config.pricingNote ?? "");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    // Only the three fields this tab owns - see patchAgentConfig's note on
    // why every tab sends a partial.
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

  // What a listing needs before it is worth showing anyone. `instructions` is
  // on the list because an agent with none does nothing - a listing for it
  // would be a promise with no implementation behind it, which is the single
  // thing a directory cannot afford to carry.
  const checklist = [
    { label: "A display name", done: Boolean(displayName.trim()) },
    { label: "Instructions, so it actually does something", done: Boolean(config.instructions.trim()) },
    { label: "A category", done: Boolean(category.trim()) },
    { label: "A description", done: Boolean(description.trim()) },
    { label: "A note on what it costs", done: Boolean(pricingNote.trim()) },
  ];
  const remaining = checklist.filter((c) => !c.done).length;

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <Card className="space-y-5 p-6">
        <SectionHeader label="Listing copy" />
        <Field label="Category" hint="One or two words. What kind of job this is, not what it is called.">
          <Input
            value={category}
            onChange={(e) => setCategory(e.target.value.slice(0, MAX_CATEGORY))}
            disabled={!canManage}
            placeholder="e.g. customer support, research, coding"
          />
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
          hint="Descriptive only — Stranded doesn't process payments or enforce this. You bill your own customers through your own processor."
        >
          <Input
            value={pricingNote}
            onChange={(e) => setPricingNote(e.target.value.slice(0, MAX_PRICING_NOTE))}
            disabled={!canManage}
            placeholder="e.g. Free, or $5/mo via my own Stripe"
          />
        </Field>
      </Card>

      {/* THE PREVIEW. Deliberately plain: it is the copy in the shape a
          stranger meets it, not a mock of a directory card that does not
          exist yet. Drawing a fake marketplace tile would be promising a
          surface nobody has built. */}
      <Card className="p-6">
        <SectionHeader label="How it reads" />
        <div className="rounded-lg border border-border-strong bg-sunken p-5">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h3 className="font-sans text-lg font-bold">{displayName || name}</h3>
            {category.trim() ? (
              <Badge tone="neutral">{category.trim()}</Badge>
            ) : (
              <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground/60">
                no category
              </span>
            )}
          </div>
          <p
            className={cn(
              "text-sm leading-relaxed",
              description.trim() ? "text-foreground/80" : "text-muted-foreground/60 italic",
            )}
          >
            {description.trim() || "No description yet — a stranger would see only the name."}
          </p>
          {pricingNote.trim() && (
            <p className="mt-3 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
              {pricingNote.trim()}
            </p>
          )}
        </div>
      </Card>

      <Card className="p-6">
        <SectionHeader
          label="Before it can be listed"
          action={
            remaining === 0 ? (
              <Badge tone="ok">Ready</Badge>
            ) : (
              <Badge tone="neutral">{remaining} to go</Badge>
            )
          }
        />
        <ul className="space-y-2">
          {checklist.map((item) => (
            <li key={item.label} className="flex items-center gap-2 text-[13px]">
              {item.done ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-ok" aria-hidden />
              ) : (
                <Minus className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" aria-hidden />
              )}
              <span className={item.done ? "text-foreground/70" : "text-muted-foreground"}>
                {item.label}
              </span>
            </li>
          ))}
        </ul>
        {/* States the condition, never a date - the same rule the directory
            page itself is written under. */}
        <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
          The directory isn&apos;t open yet, and there&apos;s no queue to join — it opens when
          there is enough in it to be worth opening. Until then your agent is reachable at its own
          address, which is in the sidebar, and you can share that with anyone.
        </p>
      </Card>

      <AgentSaveBar canManage={canManage} saving={saving} saved={saved} error={saveError} />
    </form>
  );
}
