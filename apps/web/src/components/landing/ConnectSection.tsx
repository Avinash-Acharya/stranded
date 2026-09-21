"use client";

import { BrandMark, type BrandMarkName } from "@/components/ui/brand-mark";
import { Mark, Reveal } from "./HarmonyComponents";

// The real endpoint, not a mockup. This block previously showed
// `mcp.stranded.example/mcp/t/acme` — a host that does not exist and a path
// that was never routed — which meant the one concrete promise on the page
// ("one endpoint") was the one thing on it a visitor could not act on. Both
// halves are now real: the host is wrangler.jsonc's production
// BETTER_AUTH_URL, and the path is the route that serves it
// (app/api/mcp/t/[team]). `acme` stays illustrative — it stands in for the
// visitor's own team slug, which the app shows them on /org once they have
// one.
//
// Hardcoded rather than read from an env var on purpose: this is marketing
// copy in a statically-rendered section, and a wrong-but-visible literal is
// easier to catch in review than an undefined that renders as blank.
// The clients a visitor scans for. They used to be three words inside the
// paragraph below; the paragraph now makes the argument and the marks do
// the recognising, which is the same trade the coding-agent picker in the
// app makes. The trailing line is what stops the row reading as a
// supported-clients list - anything that speaks MCP works, and a list
// implies the ones not on it do not.
const CLIENTS: [BrandMarkName, string][] = [
  ["claude", "Claude Code"],
  ["cursor", "Cursor"],
  ["codex", "Codex"],
];

const MCP_HOST = "stranded.page";
const MCP_PATH = "/api/mcp/t/acme";

// This section lost its OUT column in Sep 2026. It listed open server / your
// own token / OAuth beside a paragraph about the tool layer — the same three
// rows, in the same order, that the "Any MCP server" tile in the capability
// grid now carries two screens above. Where two elements make the same point,
// the stronger one stays and the other goes; the grid tile is stronger because
// it sits with the other ten capabilities. What is left here is the half the
// grid cannot say: the command you actually type, and the fact that adoption
// costs one line in a terminal you already have open.
export function ConnectSection() {
  return (
    <section
      id="connect"
      className="border-b border-ink/15 bg-[var(--page-bg)] px-4 py-20 text-ink sm:px-6 md:py-28 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-10 md:grid-cols-2 md:items-center md:gap-16">
          <Reveal>
            <div className="mb-4 flex items-center gap-3">
              <span className="h-1 w-1 bg-ink" />
              <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink/60">
                How it reaches you
              </span>
            </div>

            <h2 className="mb-6 text-4xl font-thin uppercase leading-[0.95] tracking-tight md:text-6xl">
              You don&rsquo;t come to us.
              <br />
              <span className="font-normal italic">We show up in your terminal.</span>
            </h2>

            <p className="max-w-md text-base font-light leading-relaxed text-ink/65 md:text-lg">
              One line, once, into the terminal you already have open.{" "}
              <Mark>Your team&rsquo;s memory</Mark> and <Mark>every agent it runs</Mark> turn
              up as tools in that session.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3">
              {CLIENTS.map(([brand, label]) => (
                <span key={brand} className="flex items-center gap-2">
                  <BrandMark brand={brand} className="h-4 w-4" />
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink/55">
                    {label}
                  </span>
                </span>
              ))}
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink/30">
                + anything that speaks MCP
              </span>
            </div>
          </Reveal>

          {/* min-w-0: a grid item defaults to min-width:auto, which lets the
              <pre> push the column past the viewport instead of letting its
              overflow-x-auto wrapper scroll. */}
          <Reveal delay={150} className="min-w-0">
            <div className="overflow-x-auto rounded-lg border border-ink/15 bg-band p-5 font-mono text-[11px] leading-relaxed text-band-foreground md:p-7 md:text-xs">
              <pre className="whitespace-pre">
                <span className="text-band-foreground/40">$ </span>claude mcp add stranded
                --transport http
                {"\n"}
                <span className="text-band-foreground/40">{"    "}</span>https://{MCP_HOST}
                {MCP_PATH}
                {"\n\n"}
                <span className="text-band-foreground/50">
                  ✓ connected · team memory attached
                </span>
                {"\n"}
                <span className="text-band-foreground/50">✓ 3 agents · 29 tools available</span>
              </pre>
            </div>

            <p className="mt-4 text-center font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground md:text-[11px]">
              BYOK for inference <span className="mx-2 text-ink/25">·</span> Nothing rented for
              tools <span className="mx-2 text-ink/25">·</span> No markup on either
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
