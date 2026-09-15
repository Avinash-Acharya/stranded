"use client";

import { useEffect, useState } from "react";
import {
  VendorConnections,
  type RecommendedConnection,
} from "@/components/app/vendor-connections";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";

// Extracted from onboarding/page.tsx's "connect" step (was inlined, hardcoded
// to PRIMARY_AGENT_NAME): reads back what a just-confirmed propose_config
// actually named in `tools`/`recommendedConnections`, then offers exactly
// those - never the full bucket-A catalog, never a vendor the chat step
// didn't ask for. Now parameterized by `agentName` so the same step also
// closes out the "+ New agent" wizard (agents/page.tsx), not only onboarding.

// The bucket-A catalog entry shape GET /api/team/connections returns -
// mirrors apps/web/src/app/connections/page.tsx's own BucketAEntry (page-
// local, not a shared type, same convention every other response shape in
// this app already follows).
type BucketAEntry = {
  id: string;
  label: string;
  fields: string[];
  connected: boolean;
  details: Record<string, string> | null;
  warning: string | null;
};

export function AgentConnectStep({
  agentName,
  onDone,
  onToolKeySaved,
}: {
  agentName: string;
  /** Fires on both "Continue" (nothing left to connect) and "Skip for now" -
   *  this step never blocks a caller's wizard from finishing. */
  onDone: () => void;
  /** Onboarding's own funnel event ("tool_key_pasted") - optional so the
   *  "+ New agent" wizard, which tracks no funnel here, doesn't need a
   *  no-op. */
  onToolKeySaved?: () => void;
}) {
  const [neededTools, setNeededTools] = useState<BucketAEntry[]>([]);
  // The vendor half of the same question. Read back from the agent's stored
  // config rather than held from the chat step's own confirm-card payload,
  // so a refresh (or an OAuth round-trip out to a vendor and back) doesn't
  // drop it and leave this step showing a cold catalog.
  const [neededConnections, setNeededConnections] = useState<RecommendedConnection[]>([]);
  const [connectLoading, setConnectLoading] = useState(true);
  const [toolFormValues, setToolFormValues] = useState<Record<string, Record<string, string>>>({});
  const [toolError, setToolError] = useState<Record<string, string>>({});
  const [toolSubmitting, setToolSubmitting] = useState<string | null>(null);

  function setToolField(providerId: string, field: string, value: string) {
    setToolFormValues((prev) => ({ ...prev, [providerId]: { ...prev[providerId], [field]: value } }));
  }

  useEffect(() => {
    setConnectLoading(true);
    (async () => {
      const [configRes, connectionsRes] = await Promise.all([
        fetch(`/api/team/agent/${encodeURIComponent(agentName)}/config`),
        fetch("/api/team/connections"),
      ]);
      const config = (await configRes.json().catch(() => ({}))) as {
        tools?: string[];
        recommendedConnections?: RecommendedConnection[];
      };
      const connections = (await connectionsRes.json().catch(() => ({}))) as {
        bucketA?: BucketAEntry[];
      };
      const wantedIds = new Set(config.tools ?? []);
      setNeededTools((connections.bucketA ?? []).filter((p) => wantedIds.has(p.id) && !p.connected));
      setNeededConnections(config.recommendedConnections ?? []);
      setConnectLoading(false);
    })();
  }, [agentName]);

  async function onSubmitToolKey(provider: BucketAEntry, e: React.FormEvent) {
    e.preventDefault();
    setToolError((prev) => ({ ...prev, [provider.id]: "" }));
    setToolSubmitting(provider.id);
    const values = toolFormValues[provider.id] ?? {};
    const res = await fetch("/api/team/credential", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider: provider.id, ...values }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    setToolSubmitting(null);
    if (!res.ok || !data.ok) {
      setToolError((prev) => ({ ...prev, [provider.id]: data.error ?? "request failed" }));
      return;
    }
    onToolKeySaved?.();
    setNeededTools((prev) => prev.filter((p) => p.id !== provider.id));
  }

  return (
    <Card className="p-6 sm:p-8">
      <h2 className="mb-2 font-sans text-2xl font-thin uppercase tracking-tight">
        Connect what it needs <span className="italic">(optional)</span>
      </h2>
      <p className="mb-6 text-[13px] leading-relaxed text-muted-foreground">
        {connectLoading
          ? "Checking what's needed…"
          : neededTools.length + neededConnections.length > 0
            ? "Your agent asked for these. Connect them one at a time — each is saved as you go, and you can add more with +."
            : "Nothing needs connecting for what you described. You can add connections any time from this agent's page."}
      </p>

      <div className="space-y-5">
        {neededTools.map((provider) => (
          <div key={provider.id} className="rounded-lg border border-border p-4">
            <p className="mb-3 font-sans text-base font-bold">{provider.label}</p>
            {provider.warning && (
              <p className="rounded-lg mb-3 border border-border bg-foreground/[0.03] px-3 py-2 text-[13px] leading-relaxed text-foreground/70">
                {provider.warning}
              </p>
            )}
            <form onSubmit={(e) => onSubmitToolKey(provider, e)} className="space-y-3">
              {provider.fields.map((field) => (
                <Field key={field} label={field}>
                  <Input
                    type={/token|password|secret/i.test(field) ? "password" : "text"}
                    placeholder={provider.id === "imap" && field === "port" ? "993" : undefined}
                    value={toolFormValues[provider.id]?.[field] ?? ""}
                    onChange={(e) => setToolField(provider.id, field, e.target.value)}
                    required
                  />
                </Field>
              ))}
              {toolError[provider.id] && (
                <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 text-[13px] leading-relaxed text-err">
                  {toolError[provider.id]}
                </p>
              )}
              <Button
                type="submit"
                disabled={toolSubmitting === provider.id}
                className="w-full justify-center"
              >
                {toolSubmitting === provider.id ? "Checking…" : `Save ${provider.label} key`}
              </Button>
            </form>
          </div>
        ))}
      </div>

      {/* One-click vendors first when the chat named one, the paste-a-URL
          form behind a "+" so connections are added and saved one at a time.
          Only rendered once the read above has settled, so a recommendation
          never flashes as "not one-click" while the catalog is still
          loading. */}
      {!connectLoading && (
        <div className="mt-8 border-t border-border pt-6">
          <VendorConnections
            agentName={agentName}
            canManage
            recommended={neededConnections}
            collapsibleCustomForm
          />
        </div>
      )}

      <div className="mt-8 flex items-center justify-between border-t border-border pt-4">
        <button
          onClick={onDone}
          className="font-mono text-xs uppercase tracking-widest text-muted-foreground underline-offset-4 hover:underline"
        >
          {neededTools.length + neededConnections.length > 0 ? "Skip for now" : "Continue"}
        </button>
        {/* This agent's own Connections tab, not the org-wide page: what a
            person leaving this step wants is the rest of THIS agent's wiring,
            and `/connections` is model keys now. */}
        <LinkButton
          href={`/agents/${encodeURIComponent(agentName)}/connections`}
          variant="ghost"
          size="sm"
        >
          All connections →
        </LinkButton>
      </div>
    </Card>
  );
}
