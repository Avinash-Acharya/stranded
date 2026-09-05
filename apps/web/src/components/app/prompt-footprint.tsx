"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

// Live-caught bloat investigation (Aug 2026): a brand-new chat with no
// memory and no history still blew a BYOK provider's 8,000 TPM cap on "hi".
// The SDK's own token accounting never counted connected vendors' MCP tool
// schemas at all (server.ts's getPromptFootprint doc comment has the full
// story) - this panel is the visibility that was missing: exactly what's
// injected into every turn's request, broken down by source. The per-tool
// toggle below is the action that visibility was for: a vendor's tool list
// is fixed by what it exposes, not by what this agent's job actually needs,
// so most of a heavy vendor's cost is usually tools nothing here calls -
// disabling those cuts tokens without touching the ones that matter
// (beforeTurn's activeTools filter, server.ts, is what actually drops them
// from the request; this just edits the list it reads).

// Round 2 (Aug 2026): three real production mismatches between this panel's
// estimate and Groq's own "Requested N tokens" rejection proved the estimate
// alone isn't trustworthy - it can't see everything Think actually merges in
// (search_history, propose_config, task-management tools, Think's own
// capability-block addition). LastRequestDebug below is the ground-truth
// answer: the literal system prompt and per-tool wire size Think used on the
// most recent real turn (server.ts's beforeTurn captures it, `asSchema(...)
// .jsonSchema` sizes each tool exactly as the `ai` package itself would).
type LastTurnDebug = {
  capturedAt: string;
  system: string;
  systemTokens: number;
  messageCount: number;
  allTools: Array<{ key: string; tokens: number; active: boolean }>;
  totalToolTokens: number;
  grandTotal: number;
  error?: string;
};

function LastRequestDebug({ agentName }: { agentName: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<LastTurnDebug | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [systemExpanded, setSystemExpanded] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/team/agent/${encodeURIComponent(agentName)}/last-request-debug`, { cache: "no-store" })
      .then((res) => res.json() as Promise<LastTurnDebug>)
      .then((d) => {
        if (d.error) {
          setError(d.error);
          setData(null);
          return;
        }
        setData(d);
      })
      .catch(() => setError("Something went wrong — try again."))
      .finally(() => setLoading(false));
  }, [agentName]);

  return (
    <div className="rounded-lg border border-border-strong p-4">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) load();
        }}
        className="flex w-full items-center justify-between text-left"
      >
        <div>
          <p className="font-mono text-xs font-bold">Ground truth: last real request</p>
          <p className="font-mono text-[11px] text-muted-foreground">
            The literal system prompt and tool list Think sent on this agent&apos;s most recent
            turn — not an estimate.
          </p>
        </div>
        <span className="font-mono text-[11px] text-muted-foreground">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className="mt-4">
          {loading && <p className="font-mono text-xs text-muted-foreground">Loading…</p>}
          {error && (
            <p role="alert" className="rounded-md border border-err-line bg-err-soft px-3 py-2 font-mono text-xs leading-relaxed text-err">
              {error}
            </p>
          )}
          {data && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[11px] text-muted-foreground">
                  Captured {new Date(data.capturedAt).toLocaleString()} · {data.messageCount} message
                  {data.messageCount === 1 ? "" : "s"} in history (content not shown)
                </p>
                <Button variant="outline" size="sm" onClick={load} disabled={loading}>
                  Refresh
                </Button>
              </div>

              <div className="rounded-lg flex items-center justify-between border border-border p-3">
                <p className="font-mono text-xs">Real total (system + active tools)</p>
                <p className="font-mono text-xs font-bold tabular-nums">
                  ~{data.grandTotal.toLocaleString()} tokens
                </p>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setSystemExpanded((v) => !v)}
                  className="flex w-full items-center justify-between text-left"
                >
                  <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                    System prompt — ~{data.systemTokens.toLocaleString()} tokens
                  </p>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {systemExpanded ? "▲ hide" : "▼ show"}
                  </span>
                </button>
                {systemExpanded && (
                  <pre className="rounded-lg mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap border border-border p-3 font-mono text-[11px] leading-relaxed">
                    {data.system}
                  </pre>
                )}
              </div>

              <div>
                <p className="mb-2 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                  Every tool Think merged in — ~{data.totalToolTokens.toLocaleString()} active tokens
                </p>
                <div className="rounded-lg max-h-80 overflow-y-auto border border-border px-3">
                  {data.allTools.map((t) => (
                    <div
                      key={t.key}
                      className={`flex items-center justify-between border-b border-border py-1.5 last:border-0 ${
                        t.active ? "" : "opacity-40"
                      }`}
                    >
                      <p className="font-mono text-[11px]">
                        {t.key}
                        {!t.active && <span className="ml-2 text-[11px]">(disabled — not sent)</span>}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums">~{t.tokens.toLocaleString()}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

type FootprintBlock = { label: string; tokens: number; note?: string };
type VendorTool = { name: string; tokens: number; disabled: boolean };
type FootprintVendor = { id: string; label: string; toolCount: number; tokens: number; tools: VendorTool[] };
type FootprintTool = { id: string; tokens: number };
type Footprint = {
  contextBlocks: FootprintBlock[];
  vendors: FootprintVendor[];
  bucketATools: FootprintTool[];
  totals: { contextTokens: number; toolTokens: number; grandTotal: number };
  error?: string;
};

// Thresholds only used to color the total - no single number is a "limit"
// for every team, since providers/tiers vary. Kept well below what even a
// conservative BYOK tier tends to allow, so "err" reliably means "worth
// looking at," not "definitely broken."
const HEAVY_THRESHOLD = 8000;
const MODERATE_THRESHOLD = 4000;

function Row({ label, tokens, sub }: { label: string; tokens: number; sub?: string }) {
  return (
    <div className="flex items-center justify-between border-b border-border py-2 last:border-0">
      <div>
        <p className="font-mono text-xs">{label}</p>
        {sub && <p className="font-mono text-[11px] text-muted-foreground">{sub}</p>}
      </div>
      <p className="font-mono text-xs font-bold tabular-nums">~{tokens.toLocaleString()}</p>
    </div>
  );
}

function VendorRow({
  agentName,
  vendor,
  onSaved,
}: {
  agentName: string;
  vendor: FootprintVendor;
  onSaved: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [disabled, setDisabled] = useState<Set<string>>(
    () => new Set(vendor.tools.filter((t) => t.disabled).map((t) => t.name)),
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const dirty =
    disabled.size !== vendor.tools.filter((t) => t.disabled).length ||
    vendor.tools.some((t) => t.disabled !== disabled.has(t.name));

  function toggle(name: string) {
    setDisabled((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  async function save() {
    setSaving(true);
    setSaveError(null);
    const res = await fetch(`/api/team/agent/${encodeURIComponent(agentName)}/mcp-tools`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ vendorId: vendor.id, disabledTools: [...disabled] }),
    });
    const data = (await res.json()) as { error?: string };
    setSaving(false);
    if (!res.ok || data.error) {
      setSaveError(data.error ?? "Something went wrong — try again.");
      return;
    }
    onSaved();
  }

  return (
    <div className="border-b border-border py-2 last:border-0">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between text-left"
      >
        <div>
          <p className="font-mono text-xs">{vendor.label}</p>
          <p className="font-mono text-[11px] text-muted-foreground">
            {vendor.toolCount} tool{vendor.toolCount === 1 ? "" : "s"} · sent whether used or not
          </p>
        </div>
        <div className="flex items-center gap-3">
          <p className="font-mono text-xs font-bold tabular-nums">~{vendor.tokens.toLocaleString()}</p>
          <span className="font-mono text-[11px] text-muted-foreground">{expanded ? "▲" : "▼"}</span>
        </div>
      </button>

      {expanded && (
        <div className="rounded-lg mt-3 border border-border p-3">
          <p className="mb-2 font-mono text-[11px] leading-relaxed text-muted-foreground">
            Uncheck tools this agent doesn&apos;t need. A disabled tool stops being sent to the model
            entirely — its schema costs nothing until it&apos;s checked again.
          </p>
          <div className="max-h-64 space-y-1 overflow-y-auto">
            {vendor.tools
              .slice()
              .sort((a, b) => b.tokens - a.tokens)
              .map((t) => (
                <label key={t.name} className="flex items-center justify-between gap-2 font-mono text-xs">
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-black dark:accent-white"
                      checked={!disabled.has(t.name)}
                      onChange={() => toggle(t.name)}
                    />
                    {t.name}
                  </span>
                  <span className="tabular-nums text-muted-foreground">~{t.tokens.toLocaleString()}</span>
                </label>
              ))}
          </div>
          {saveError && (
            <p role="alert" className="mt-2 font-mono text-[11px] text-err">
              {saveError}
            </p>
          )}
          <div className="mt-3 flex items-center gap-3">
            <Button size="sm" onClick={save} disabled={!dirty || saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
            {!dirty && <span className="font-mono text-[11px] text-muted-foreground">No changes</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export function PromptFootprint({ agentName }: { agentName: string }) {
  const [data, setData] = useState<Footprint | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/team/agent/${encodeURIComponent(agentName)}/prompt-footprint`, { cache: "no-store" })
      .then((res) => res.json() as Promise<Footprint>)
      .then((d) => {
        if (d.error) {
          setError(d.error);
          return;
        }
        setData(d);
      })
      .catch(() => setError("Something went wrong — try again."))
      .finally(() => setLoading(false));
  }, [agentName]);

  useEffect(() => {
    load();
  }, [load]);

  const total = data?.totals.grandTotal ?? 0;
  const totalTone = total >= HEAVY_THRESHOLD ? "err" : total >= MODERATE_THRESHOLD ? "wait" : "ok";

  return (
    <div>
      <div className="mb-4 flex items-start justify-between gap-4">
        <p className="font-mono text-[11px] leading-relaxed text-muted-foreground">
          Everything below is injected into every turn on this agent — even a blank &ldquo;hi&rdquo;
          with no memory or history — because tool schemas and context blocks are sent regardless
          of what the message says. Estimated, not exact.
        </p>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          {loading ? "Checking…" : "Refresh"}
        </Button>
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-md border border-err-line bg-err-soft px-3 py-2 font-mono text-xs leading-relaxed text-err">
          {error}
        </p>
      )}

      {data && (
        <div className="space-y-6">
          <div className="rounded-lg flex items-center justify-between border border-border-strong p-4">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                Estimated total, every turn
              </p>
              <p className="font-sans text-2xl font-bold tabular-nums">~{total.toLocaleString()} tokens</p>
            </div>
            <Badge tone={totalTone}>
              {totalTone === "err" ? "Heavy" : totalTone === "wait" ? "Getting heavy" : "Light"}
            </Badge>
          </div>

          <div>
            <p className="mb-2 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
              Context blocks — {data.totals.contextTokens.toLocaleString()} tokens
            </p>
            <div className="rounded-lg border border-border px-3">
              {data.contextBlocks.map((b) => (
                <Row key={b.label} label={b.label} tokens={b.tokens} sub={b.note} />
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
              Connected vendors&apos; tool schemas — {data.vendors
                .reduce((s, v) => s + v.tokens, 0)
                .toLocaleString()}{" "}
              tokens
            </p>
            {data.vendors.length === 0 ? (
              <p className="font-mono text-xs text-muted-foreground">No vendors connected on this agent.</p>
            ) : (
              <div className="rounded-lg border border-border px-3">
                {data.vendors.map((v) => (
                  <VendorRow key={v.id} agentName={agentName} vendor={v} onSaved={load} />
                ))}
              </div>
            )}
          </div>

          {data.bucketATools.length > 0 && (
            <div>
              <p className="mb-2 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                Built-in tools
              </p>
              <div className="rounded-lg border border-border px-3">
                {data.bucketATools.map((t) => (
                  <Row key={t.id} label={t.id} tokens={t.tokens} />
                ))}
              </div>
            </div>
          )}

          <LastRequestDebug agentName={agentName} />
        </div>
      )}
    </div>
  );
}
