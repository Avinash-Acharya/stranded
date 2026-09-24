"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { ThemeToggleIcon } from "@/components/app/theme-toggle";
import { AgentSetupChat } from "@/components/app/agent-setup-chat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LLM_CONFIGS_QUERY_KEY, fetchLlmConfigsList } from "@/lib/llm-configs";
import { slugCandidates } from "@/lib/team-slug";

// ONBOARDING IS TWO NAMES AND ONE CHAT (23 Sep 2026, owner's spec).
//
// One screen per name - the org and the agent - because both
// become addresses (`/<team>/<agent>`) and neither can change afterwards, so
// they are chosen before anything is addressed. Everything after that is the
// agent's own chat (agent-setup-chat.tsx): the brain, the job, connections,
// customer features, listing, test, pricing, publish.
//
// `?agent=<name>` opens the setup chat for a second agent, which
// `/agents/new` creates and then sends here, so every agent is set up the
// same way. Without it this is the team's primary agent.
//
// NAMING STILL COMES FIRST, and it has to: an agent's name is its Durable
// Object id (`${teamId}:${name}`) from the moment it is registered, so a
// rename is a move. See the history in engineering-reference.md.

function slugPreview(displayName: string): string {
  const slug = displayName
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "agent";
}

function funnel(kind: string) {
  void fetch("/api/team/funnel", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind }),
  });
}

function Loading({ text }: { text?: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--page-bg)] text-[13px] text-muted-foreground">
      <span className="motion-safe:animate-pulse">{text ?? "Loading…"}</span>
    </div>
  );
}

export default function OnboardingPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();

  const [agent, setAgent] = useState<{ name: string; title: string } | null>(null);
  const [looking, setLooking] = useState(true);
  const [teamName, setTeamName] = useState("");
  const [orgNamed, setOrgNamed] = useState(false);
  const [agentName, setAgentName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only an agent named on this screen is born; reopening setup is not a birth.
  const [born, setBorn] = useState(false);
  // Set for the whole of onSubmit. Creating the org changes `org`, which
  // re-runs the lookup below - and that lookup finding the agent the POST just
  // made opened the chat before `born` was set, so there was no birth
  // (24 Sep 2026). While naming, the submit alone decides the agent.
  const naming = useRef(false);

  const llmConfigs = useQuery({
    queryKey: LLM_CONFIGS_QUERY_KEY,
    queryFn: fetchLlmConfigsList,
    enabled: !!org,
  });

  // Which agent this is about: the one named in the URL, else the team's
  // primary, else none yet (the form). Read from the registry rather than
  // remembered in the browser - the agent's existence is a server fact.
  useEffect(() => {
    if (orgPending) return;
    if (!org) {
      setLooking(false);
      return;
    }
    let cancelled = false;
    const wanted = new URLSearchParams(window.location.search).get("agent");
    fetch("/api/team/agents")
      .then((res) => res.json() as Promise<{ agents?: { name: string; displayName?: string; isPrimary: boolean }[] }>)
      .then((data) => {
        if (cancelled || naming.current) return;
        const found =
          (wanted ? data.agents?.find((a) => a.name === wanted) : undefined) ??
          data.agents?.find((a) => a.isPrimary);
        if (found) setAgent({ name: found.name, title: found.displayName || found.name });
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLooking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [org, orgPending]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    naming.current = true;
    setSubmitting(true);
    setError(null);
    try {
      if (!org) {
        let created: { id: string } | null = null;
        let lastError: string | null = null;
        for (const slug of slugCandidates(teamName)) {
          const { data, error } = await authClient.organization.create({ name: teamName.trim(), slug });
          if (data && !error) {
            created = data;
            break;
          }
          lastError = error?.message ?? null;
          if ((error as { code?: string } | null)?.code !== "ORGANIZATION_ALREADY_EXISTS") break;
        }
        if (!created) {
          setOrgNamed(false);
          throw new Error(lastError ?? "Could not create your org.");
        }
        await authClient.organization.setActive({ organizationId: created.id });
        funnel("signup");
      }
      const res = await fetch("/api/team/agent/primary", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ displayName: agentName.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { name?: string; displayName?: string; error?: string };
      if (!res.ok || !data.name) throw new Error(data.error ?? "Could not create your agent - try again.");
      setBorn(true);
      setAgent({ name: data.name, title: data.displayName || agentName.trim() || data.name });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong - try again.");
    } finally {
      naming.current = false;
      setSubmitting(false);
    }
  }

  if (isPending) return <Loading />;
  if (!session) {
    router.push("/login");
    return null;
  }
  // Never a blank screen (24 Sep 2026): creating the org re-fetches the
  // session's org and then the team's keys, and that second of nothing read
  // as broken. A just-named agent gets its own line, since it is about to be
  // born on this spot (agent-setup-chat.tsx, `birth`).
  if (orgPending || looking || (org && llmConfigs.isPending)) {
    // The face is born in the chat's own overlay; an empty ground until then,
    // so nothing is drawn only to be swapped for it.
    if (born) return <div className="min-h-dvh bg-[var(--page-bg)]" />;
    return <Loading />;
  }

  // No sidebar and no top bar anywhere in onboarding (owner, 23 Sep 2026):
  // nothing to wander off to until the agent is live. The theme toggle stays,
  // as it does on every page.
  if (agent) {
    return (
      <div className="min-h-dvh bg-[var(--page-bg)] text-foreground">
        <ThemeToggleIcon className="fixed right-3 top-3 z-30" />
        <AgentSetupChat
          key={agent.name}
          agentName={agent.name}
          title={agent.title}
          needsBrain={(llmConfigs.data?.length ?? 0) === 0}
          birth={born}
        />
      </div>
    );
  }

  // One question per screen: the org's name (only when there is no org yet),
  // then the agent's.
  const askingOrg = !org && !orgNamed;
  const orgSlug = org?.slug ?? (slugCandidates(teamName)[0] || "your-org");
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--page-bg)] px-4 text-foreground">
      <ThemeToggleIcon className="fixed right-3 top-3" />
      <form
        key={askingOrg ? "org" : "agent"}
        onSubmit={askingOrg ? (e) => { e.preventDefault(); if (teamName.trim()) setOrgNamed(true); } : onSubmit}
        className="w-full max-w-sm motion-safe:animate-[fade-up_300ms_ease-out]"
      >
        <p className="mb-2 text-[13px] text-muted-foreground">{!org ? (askingOrg ? "1 of 2" : "2 of 2") : "New agent"}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{askingOrg ? "Name your org" : "Name your agent"}</h1>
        {askingOrg ? (
          <Input
            className="mt-6"
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            placeholder="Acme"
            aria-label="Org name"
            required
            autoFocus
          />
        ) : (
          <>
            <Input
              className="mt-6"
              value={agentName}
              onChange={(e) => setAgentName(e.target.value)}
              placeholder="Support triage"
              aria-label="Agent name"
              required
              autoFocus
            />
            <p className="mt-2 font-mono text-[12px] text-muted-foreground">
              stranded.page/{orgSlug}/{agentName.trim() ? slugPreview(agentName) : "…"}
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="mt-4 rounded-md bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
            {error}
          </p>
        )}
        <div className="mt-6 flex items-center gap-3">
          {!org && !askingOrg && (
            <Button type="button" variant="outline" onClick={() => { setOrgNamed(false); setError(null); }}>
              Back
            </Button>
          )}
          <Button type="submit" disabled={submitting} className="flex-1 justify-center">
            {askingOrg ? "Continue" : submitting ? "Creating…" : "Create agent"}
          </Button>
        </div>
      </form>
      <style>{`@keyframes fade-up{0%{opacity:0;transform:translateY(8px)}100%{opacity:1;transform:none}}`}</style>
    </div>
  );
}
