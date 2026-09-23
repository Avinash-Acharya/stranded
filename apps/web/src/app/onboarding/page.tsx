"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { AppShell } from "@/components/app/app-shell";
import { AgentSetupChat } from "@/components/app/agent-setup-chat";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { LLM_CONFIGS_QUERY_KEY, fetchLlmConfigsList } from "@/lib/llm-configs";
import { slugCandidates } from "@/lib/team-slug";

// ONBOARDING IS ONE FORM AND ONE CHAT (23 Sep 2026, owner's spec).
//
// The only form asks for two names - the team and the agent - because both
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

export default function OnboardingPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const { data: org, isPending: orgPending } = authClient.useActiveOrganization();

  const [agent, setAgent] = useState<{ name: string; title: string } | null>(null);
  const [looking, setLooking] = useState(true);
  const [teamName, setTeamName] = useState("");
  const [agentName, setAgentName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        if (cancelled) return;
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
        if (!created) throw new Error(lastError ?? "Could not create your team.");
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
      setAgent({ name: data.name, title: data.displayName || agentName.trim() || data.name });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong - try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (isPending) return null;
  if (!session) {
    router.push("/login");
    return null;
  }
  if (orgPending || looking || (org && llmConfigs.isPending)) return null;

  if (agent) {
    return (
      <AppShell agent={agent.name} bleed>
        <AgentSetupChat
          key={agent.name}
          agentName={agent.name}
          title={agent.title}
          needsBrain={(llmConfigs.data?.length ?? 0) === 0}
        />
      </AppShell>
    );
  }

  return (
    <AppShell hideNav>
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4">
        <h1 className="text-3xl font-light tracking-tight text-foreground">Let&apos;s make your agent</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
          Two names, then your agent takes it from here. Together they become its address, and neither can be
          changed later - pick ones you are happy to hand out.
        </p>
        <form onSubmit={onSubmit} className="mt-8 space-y-5">
          {!org && (
            <Field label="Your team or company" hint="Shown to your customers as the maker of this agent.">
              <Input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Acme" required autoFocus />
            </Field>
          )}
          <Field
            label="Your agent"
            hint={
              agentName.trim()
                ? `It will live at stranded.page/${org?.slug ?? (slugCandidates(teamName)[0] || "your-team")}/${slugPreview(agentName)}`
                : "Letters and numbers; spaces become hyphens."
            }
          >
            <Input
              value={agentName}
              onChange={(e) => setAgentName(e.target.value)}
              placeholder="Support triage"
              required
              autoFocus={!!org}
            />
          </Field>
          {error && (
            <p role="alert" className="rounded-md bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
              {error}
            </p>
          )}
          <Button type="submit" disabled={submitting} className="w-full justify-center">
            {submitting ? "Bringing it to life…" : "Bring it to life"}
          </Button>
        </form>
      </div>
    </AppShell>
  );
}
