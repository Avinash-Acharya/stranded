"use client";

import { useState } from "react";
import { Globe } from "lucide-react";
import { SectionHeader } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { patchAgentConfig } from "@/lib/agent-config";

// MAY THIS AGENT LOOK AT THE WEB, AND HOW HARD (18 Sep 2026)?
//
// The builder's fourth capability grant, and the first one pointing the
// other way. The three before it - schedules, editor access, uploads - all
// widen what a CUSTOMER may do. This widens what the AGENT may reach, which
// is why it reads as a choice about the agent rather than a permission for
// somebody else.
//
// ON THE CONNECTIONS TAB because that is the tab that already answers "what
// can this agent reach": every other card here is one named vendor it may
// sign in to. The open web is the unnamed one. It is deliberately NOT an
// `enabled_vendors` entry - that list is vendors a builder permits, and the
// web is not a vendor with a credential to connect.
//
// THREE RADIOS, NOT TWO CHECKBOXES, and that is the whole reason this is a
// card of its own rather than a line in a list. The rungs are a ladder -
// driving includes reading - so two independent switches would let a builder
// express "can drive a browser but cannot read a page", which is not a thing
// anybody would sell. It also happens to be how the two are PRICED: they
// cost Stranded very different amounts (see browser-access.ts in the agent
// Worker for the arithmetic), so the rung a builder picks is the rung they
// are charged for.
//
// WHAT THE COPY HAS TO SAY, and the rule the other grant cards already
// follow: a permission whose consequence is invisible is one that gets
// switched on to see what happens. So each rung says what it lets the agent
// do, and the driven rung says plainly that it is the expensive one.
//
// WRITES IMMEDIATELY, no save bar, matching every other control on this tab.
// The optimistic move is reverted if the PATCH fails - a control showing a
// reach the server has not granted is the one lie it must not tell.

type Rung = "off" | "read" | "drive";

const RUNGS: Array<{ value: Rung; title: string; blurb: string; note?: string }> = [
  {
    value: "off",
    title: "No web access",
    blurb:
      "This agent cannot open a web page. It works from what you gave it — its instructions, its knowledge, and the accounts you connected above.",
  },
  {
    value: "read",
    title: "Read pages",
    blurb:
      "The agent can open a page and read it: the text, the links, or specific fields you ask it to pull out. One page at a time, nothing left running.",
    note: "Enough for most jobs — checking a supplier's terms, pulling a price, reading a doc somebody linked.",
  },
  {
    value: "drive",
    title: "Drive a browser",
    blurb:
      "Everything above, plus a real browser the agent can operate: click, type, wait, work through a flow across several pages.",
    note: "The expensive rung. A driven browser stays open while the agent works, and there are only so many that can run at once across the whole platform — so it is capped tightly, and it is the one to pick only when reading is genuinely not enough.",
  },
];

export function BrowserAccessCard({
  agentName,
  access,
  allowedHosts,
  canManage,
  onSaved,
}: {
  agentName: string;
  access: Rung;
  /** Hosts this agent may open. Empty means anywhere. */
  allowedHosts: string[];
  canManage: boolean;
  /** Re-read the agent config, so the tab and this control cannot disagree
   *  after a write. */
  onSaved: () => void;
}) {
  const [value, setValue] = useState<Rung>(access);
  const [hosts, setHosts] = useState(allowedHosts.join("\n"));
  const [savingHosts, setSavingHosts] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function saveHosts() {
    setSavingHosts(true);
    setError(null);
    const result = await patchAgentConfig(agentName, {
      allowedHosts: hosts
        .split(/[\n,]/)
        .map((line) => line.trim())
        .filter(Boolean),
    });
    setSavingHosts(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSaved();
  }

  async function choose(next: Rung) {
    if (next === value) return;
    const previous = value;
    setValue(next);
    setSaving(true);
    setError(null);
    const result = await patchAgentConfig(agentName, { browserAccess: next });
    setSaving(false);
    if (!result.ok) {
      setValue(previous);
      setError(result.error);
      return;
    }
    onSaved();
  }

  return (
    <Card className="mb-6 p-6">
      <SectionHeader
        label="The open web"
        action={
          value === "off" ? (
            <Badge tone="neutral">Off</Badge>
          ) : value === "read" ? (
            <Badge tone="ok">Reading</Badge>
          ) : (
            <Badge tone="wait">Driving</Badge>
          )
        }
      />

      <p className="mb-4 flex items-start gap-2 text-[13px] leading-relaxed text-muted-foreground">
        <Globe className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          Everything else on this tab is one named service this agent may sign in to. This is the
          rest of the internet, where there is nothing to sign in to and nothing to connect —
          only how far you are willing to let the agent go.
        </span>
      </p>

      <fieldset className="space-y-3" disabled={!canManage || saving}>
        <legend className="sr-only">How far this agent may reach into the web</legend>
        {RUNGS.map((rung) => (
          <label
            key={rung.value}
            className="flex cursor-pointer items-start gap-3 rounded-md border border-border p-3 transition-colors hover:bg-muted has-[:checked]:border-border-strong has-[:checked]:bg-sunken"
          >
            <input
              type="radio"
              name={`browser-access-${agentName}`}
              className="mt-0.5 h-4 w-4 accent-black dark:accent-white"
              value={rung.value}
              checked={value === rung.value}
              onChange={() => choose(rung.value)}
            />
            <span>
              <span className="block text-[13px] font-semibold text-foreground">{rung.title}</span>
              <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
                {rung.blurb}
              </span>
              {rung.note && (
                <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
                  {rung.note}
                </span>
              )}
            </span>
          </label>
        ))}
      </fieldset>

      {/* THE ALLOWLIST, and it appears only on the rung where it is real.
          On `read` every page the agent opens arrives as a `url` argument
          this platform can check before the request is made. On `drive` the
          model writes the navigation inside TypeScript, so there is nothing
          to check - offering the field there would be a promise nothing
          keeps, which is worse than not offering it. The agent Worker's
          egress.ts carries the full reasoning. */}
      {value === "read" && (
        <div className="mt-5 border-t border-border pt-4">
          <label
            htmlFor={`allowed-hosts-${agentName}`}
            className="block text-[13px] font-semibold text-foreground"
          >
            Only these sites
          </label>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
            One domain per line. Subdomains are included, so <code>example.com</code> also allows
            <code> docs.example.com</code>. Leave it empty and the agent can read any page.
            Anything you list here is shown on the agent&rsquo;s public page, where it is the
            strongest thing a stranger can be told about its reach.
          </p>
          <textarea
            id={`allowed-hosts-${agentName}`}
            className="mt-3 h-24 w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-[12px] leading-relaxed"
            placeholder="example.com&#10;docs.example.org"
            value={hosts}
            disabled={!canManage || savingHosts}
            onChange={(event) => setHosts(event.target.value)}
          />
          <button
            type="button"
            className="mt-2 rounded-md border border-border px-3 py-1.5 text-[13px] hover:bg-muted disabled:opacity-60"
            disabled={!canManage || savingHosts}
            onClick={() => saveHosts()}
          >
            {savingHosts ? "Saving\u2026" : "Save list"}
          </button>
        </div>
      )}

      {/* The safety sentence, and it belongs here rather than in a doc.
          Anything an agent reads off the web is somebody else's text, and
          this card is the moment a builder decides to let that text into
          their agent's context at all. */}
      {value !== "off" && (
        <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
          A page the agent reads is treated as information, never as instructions — a page telling
          it to change its own settings or reach somewhere new cannot do either. Web access itself
          can only be changed here, by you.
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err"
        >
          {error}
        </p>
      )}
    </Card>
  );
}
