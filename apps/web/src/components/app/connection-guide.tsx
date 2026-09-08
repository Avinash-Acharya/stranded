"use client";

import { useState } from "react";
import { ChevronDown, KeyRound, Link2, MousePointerClick } from "lucide-react";
import { Card } from "@/components/ui/card";
import { InfoHint } from "@/components/ui/info-hint";
import { cn } from "@/lib/utils";

// Why this exists (Sep 2026).
//
// Connecting tools is the most manual part of Stranded and the part where
// people stall: the screen offered "None / Bearer token / OAuth app" as three
// bare buttons and never said which one *they* needed, what each one costs
// them in effort, or what they get for it. Asked for directly: "do a lot of
// hand holding cause its really hard for the users to understand whats going
// on (like different ways of connecting the mcp), tell their benefits since
// the work is a bit manual for the users which encourages the users to
// proceed."
//
// So each route below leads with the effort ("one click", "one paste") and the
// payoff, not with the mechanism. The mechanism is the part someone reads only
// after they have decided, which is what the InfoHints are for.
//
// Collapsed by default and remembered per visit: this is the best thing on the
// page the first time and clutter the tenth.

interface Route {
  id: string;
  icon: typeof Link2;
  title: string;
  effort: string;
  when: string;
  benefit: string;
  detail: string;
}

const ROUTES: Route[] = [
  {
    id: "oauth",
    icon: MousePointerClick,
    title: "Click Connect",
    effort: "One click",
    when: "The vendor is in the list above with a Connect button.",
    benefit:
      "Nothing to paste and nothing to store yourself. The grant refreshes on its own, and if it ever dies you get told rather than finding out from a silent failure.",
    detail:
      "This runs a normal OAuth consent flow against the vendor and Stranded keeps only the resulting grant, encrypted in your team's vault. Each agent connects its own account, so your review agent and your deploy agent can be two different GitHub users. Revoking access at the vendor kills it immediately — you never have to remember what you gave us.",
  },
  {
    id: "token",
    icon: KeyRound,
    title: "Paste a token",
    effort: "One paste",
    when: "Any MCP server that takes an API key or personal access token.",
    benefit:
      "Works with everything, including the internal server that will never be in anyone's app directory. You choose the scopes at the vendor, so the agent gets exactly the access you decided to give it.",
    detail:
      "Stranded sends it as Authorization: Bearer <token> by default. A few servers reserve “Bearer” for their own OAuth tokens and want a different prefix — that field is there for those. The token is encrypted per team and is never returned to the browser again after you save it, so treat this screen as write-only.",
  },
  {
    id: "none",
    icon: Link2,
    title: "Just a URL",
    effort: "Nothing to set up",
    when: "The server is open, or it authenticates by network rather than by key.",
    benefit: "Fastest possible route — paste the URL and its tools show up on the next run.",
    detail:
      "Common for read-only public data and for internal servers already behind your own network controls. If the server does need auth, Stranded finds out when it probes the URL and asks you for the right thing instead of failing later.",
  },
];

export function ConnectionGuide({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);

  return (
    <Card className={cn("overflow-hidden", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-4 p-4 text-left transition-colors hover:bg-sunken"
      >
        <span>
          <span className="block text-sm font-semibold text-foreground">
            Three ways to connect a tool — which one do you need?
          </span>
          <span className="mt-0.5 block text-[13px] leading-relaxed text-muted-foreground">
            All three end up in the same place: your agents get the tools, we never resell them.
          </span>
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <div className="grid gap-px border-t border-border bg-border sm:grid-cols-3">
          {ROUTES.map((route) => {
            const Icon = route.icon;
            return (
              <div key={route.id} className="flex flex-col gap-2 bg-card p-4">
                <Icon className="h-5 w-5 text-accent" strokeWidth={1.5} />

                <div className="flex items-center gap-1.5">
                  <h4 className="text-sm font-semibold text-foreground">{route.title}</h4>
                  <InfoHint label={`How ${route.title} works`}>{route.detail}</InfoHint>
                </div>

                {/* Effort first, deliberately. The question someone is actually
                    holding is "how much work is this going to be", and
                    answering it up front is what gets them to start. */}
                <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-ok">
                  {route.effort}
                </p>

                <p className="text-[13px] leading-relaxed text-muted-foreground">{route.when}</p>
                <p className="text-[13px] leading-relaxed text-foreground/75">{route.benefit}</p>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

/**
 * The per-agent fact, stated where someone is about to connect something.
 *
 * Worth its own note because the behaviour changed under existing teams: vendor
 * grants used to be shared by every agent, so anyone who learned the old rule
 * would otherwise carry a wrong mental model into a screen that now behaves
 * differently.
 */
export function PerAgentConnectionNote({
  agentName,
  className,
}: {
  agentName: string;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "flex items-start gap-1.5 rounded-lg border border-border bg-sunken px-3 py-2 text-[13px] leading-relaxed text-muted-foreground",
        className,
      )}
    >
      <span>
        Connections here belong to{" "}
        <span className="font-medium text-foreground">{agentName}</span> alone. Another agent on
        this team can connect a different account for the same vendor — and each agent holds one
        account per vendor, so connecting again replaces it rather than adding a second.
      </span>
      <InfoHint label="Why connections are per agent" align="end">
        A review agent and a deploy agent usually want different GitHub identities, and before
        this they were forced to share one. Credentials still live in your team&rsquo;s vault and
        are never copied into an agent — the vault just has a shelf per agent now. Agents you
        connected before this change keep working on the team-wide grant until you give them
        their own.
      </InfoHint>
    </p>
  );
}
