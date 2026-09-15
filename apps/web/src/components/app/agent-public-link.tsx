"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// WHERE THIS AGENT ACTUALLY LIVES.
//
// The pivot (14 Sep 2026) made a published agent the product: it gets a page
// at /<team-slug>/<agent> that anyone can open, end users sign in through
// Stranded, and that relationship is the whole basis of the marketplace. The
// routing, the end-user auth and the public page all shipped - and the builder
// was never shown the URL. Nowhere in the app did the address of the thing
// they had just built appear. You had to know the shape of it and type it.
//
// That is the clearest symptom of an app still laid out for the product this
// used to be, where an agent was an internal worker for the team that made it
// and there was no outside to point at.
//
// SHOWN TO EVERYONE, NOT JUST OWNER/ADMIN. A plain member can already read
// this agent's config, and the link is public by construction - gating it
// would hide a fact about the world, not protect anything.
//
// The origin comes from the browser at render rather than a build-time env
// var, the same reasoning /org's invite and MCP links already use: the link
// then points at the host the person is actually looking at, so a preview
// deploy shows a preview link instead of confidently naming production.
export function AgentPublicLink({ agentName }: { agentName: string }) {
  const { data: org } = authClient.useActiveOrganization();
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Read in an effect, not during render: window does not exist in the SSR
  // pass, and a URL that appears only after hydration is better than one that
  // makes the first paint throw.
  useEffect(() => {
    setOrigin(window.location.origin);
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  if (!org?.slug) return null;

  const path = `/${org.slug}/${encodeURIComponent(agentName)}`;
  const url = origin ? `${origin}${path}` : path;

  async function onCopy() {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard access can be refused outright (insecure context, browser
      // permission). Say so rather than flashing a tick that lies.
      setCopyError("Couldn't copy — your browser blocked clipboard access.");
      return;
    }
    setCopied(true);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Card className="p-6">
      <p className="mb-1 font-mono text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
        Live at
      </p>
      <p className="mb-4 break-all font-mono text-sm">{url}</p>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" type="button" onClick={onCopy}>
          {copied ? (
            <Check className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          ) : (
            <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          )}
          {copied ? "Copied" : "Copy link"}
        </Button>
        <a
          href={path}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center font-mono text-[11px] uppercase tracking-widest text-muted-foreground transition-colors hover:text-foreground"
        >
          Open it
          <ExternalLink className="ml-1.5 h-3.5 w-3.5" aria-hidden />
        </a>
      </div>
      {copyError && (
        <p role="alert" className="mb-3 text-[13px] leading-relaxed text-err">
          {copyError}
        </p>
      )}
      {/* Said plainly because it is the surprising part: there is no publish
          switch, so this page is reachable the moment the agent exists. A
          builder who assumes otherwise finds out from a stranger. */}
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Anyone with this link can use this agent. They sign in through Stranded, and what
        they say to it never reaches your other agents — each person gets their own
        instance of this one, reading the same instructions and the same knowledge base.
      </p>
    </Card>
  );
}
