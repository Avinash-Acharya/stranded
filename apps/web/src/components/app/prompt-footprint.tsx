"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

// Live-caught bloat investigation (Aug 2026): a brand-new chat with no
// memory and no history still blew a BYOK provider's 8,000 TPM cap on "hi".
// The SDK's own token accounting never counted connected vendors' MCP tool
// schemas at all (server.ts's getPromptFootprint doc comment has the full
// story) - this panel is the visibility that was missing: exactly what's
// injected into every turn's request, broken down by source, so a human can
// see which vendor is actually worth its token cost and disable the rest
// without guessing.

type FootprintBlock = { label: string; tokens: number; note?: string };
type FootprintVendor = { id: string; label: string; toolCount: number; tokens: number };
type FootprintTool = { id: string; tokens: number };
type Footprint = {
  contextBlocks: FootprintBlock[];
  vendors: FootprintVendor[];
  bucketATools: FootprintTool[];
  totals: { contextTokens: number; toolTokens: number; grandTotal: number };
  error?: string;
};

// Groq's on-demand tier's own documented ceiling (the wall this was built
// to explain) - used only to color the total, not as a universal constant;
// a team on a different provider/tier may never hit it at all.
const KNOWN_TPM_WALL = 8000;

function Row({ label, tokens, sub }: { label: string; tokens: number; sub?: string }) {
  return (
    <div className="flex items-center justify-between border-b border-black/10 py-2 last:border-0">
      <div>
        <p className="font-mono text-xs">{label}</p>
        {sub && <p className="font-mono text-[10px] text-gray-500">{sub}</p>}
      </div>
      <p className="font-mono text-xs font-bold tabular-nums">~{tokens.toLocaleString()}</p>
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
  const totalTone = total >= KNOWN_TPM_WALL ? "err" : total >= KNOWN_TPM_WALL / 2 ? "wait" : "ok";

  return (
    <div>
      <div className="mb-4 flex items-start justify-between gap-4">
        <p className="font-mono text-[11px] leading-relaxed text-gray-500">
          Everything below is injected into every turn on this agent — even a blank &ldquo;hi&rdquo;
          with no memory or history — because tool schemas and context blocks are sent regardless
          of what the message says. Estimated, not exact.
        </p>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          {loading ? "Checking…" : "Refresh"}
        </Button>
      </div>

      {error && (
        <p role="alert" className="mb-4 font-mono text-xs text-red-700">
          {error}
        </p>
      )}

      {data && (
        <div className="space-y-6">
          <div className="flex items-center justify-between border-2 border-black p-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-widest text-gray-500">
                Estimated total, every turn
              </p>
              <p className="font-sans text-2xl font-bold tabular-nums">~{total.toLocaleString()} tokens</p>
            </div>
            <Badge tone={totalTone}>
              {totalTone === "err"
                ? `Over ${KNOWN_TPM_WALL.toLocaleString()} TPM`
                : totalTone === "wait"
                  ? "Getting heavy"
                  : "Light"}
            </Badge>
          </div>

          <div>
            <p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-gray-500">
              Context blocks — {data.totals.contextTokens.toLocaleString()} tokens
            </p>
            <div className="border border-black/10 px-3">
              {data.contextBlocks.map((b) => (
                <Row key={b.label} label={b.label} tokens={b.tokens} sub={b.note} />
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-gray-500">
              Connected vendors&apos; tool schemas — {data.vendors
                .reduce((s, v) => s + v.tokens, 0)
                .toLocaleString()}{" "}
              tokens
            </p>
            {data.vendors.length === 0 ? (
              <p className="font-mono text-xs text-gray-500">No vendors connected on this agent.</p>
            ) : (
              <div className="border border-black/10 px-3">
                {data.vendors.map((v) => (
                  <Row
                    key={v.id}
                    label={v.label}
                    tokens={v.tokens}
                    sub={`${v.toolCount} tool${v.toolCount === 1 ? "" : "s"} · sent whether used or not`}
                  />
                ))}
              </div>
            )}
          </div>

          {data.bucketATools.length > 0 && (
            <div>
              <p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-gray-500">
                Built-in tools
              </p>
              <div className="border border-black/10 px-3">
                {data.bucketATools.map((t) => (
                  <Row key={t.id} label={t.id} tokens={t.tokens} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
