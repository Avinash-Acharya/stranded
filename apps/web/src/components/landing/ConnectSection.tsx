"use client";

import { Reveal } from "./HarmonyComponents";

// The real endpoint, not a mockup. This block previously showed
// `mcp.stranded.example/mcp/t/acme` - a host that does not exist and a path
// that was never routed - which meant the one concrete promise on the page
// ("one endpoint") was the one thing on it a visitor could not act on. Both
// halves are now real: the host is wrangler.jsonc's production
// BETTER_AUTH_URL, and the path is the route that serves it
// (app/api/mcp/t/[team]). `acme` stays illustrative - it stands in for the
// visitor's own team slug, which the app shows them on /org once they have
// one.
//
// Hardcoded rather than read from an env var on purpose: this is marketing
// copy in a statically-rendered section, and a wrong-but-visible literal is
// easier to catch in review than an undefined that renders as blank.
const MCP_HOST = "stranded.page";
const MCP_PATH = "/api/mcp/t/acme";

export function ConnectSection() {
  return (
    <section className="border-b border-ink bg-[var(--page-bg)] px-4 py-24 text-ink sm:px-6 md:py-40 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <div className="mb-4 flex items-center gap-3">
            <span className="h-1 w-1 bg-ink" />
            <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink/60">
              How it reaches you
            </span>
          </div>

          {/* One step down from the other section headlines: this line is much
              longer and orphans its last word at 7xl. */}
          <h2 className="mb-10 max-w-5xl text-4xl font-thin uppercase leading-[0.95] tracking-tight md:mb-16 md:text-6xl">
            You don&rsquo;t come to us.
            <br />
            <span className="font-normal italic">We show up in your terminal.</span>
          </h2>
        </Reveal>

        <Reveal delay={150}>
          <div className="grid border border-ink md:grid-cols-2">
            {/* IN — the distribution thesis. Not a tool catalog.
                min-w-0: a grid item defaults to min-width:auto, which lets the
                <pre> below push the column past the viewport instead of letting
                its overflow-x-auto wrapper scroll. */}
            <div className="flex min-w-0 flex-col gap-6 bg-paper p-6 md:p-10">
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-4xl font-black leading-none tracking-tighter md:text-5xl">
                  IN
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink/40">
                  one endpoint
                </span>
              </div>

              <div className="overflow-x-auto border border-ink bg-band p-4 font-mono text-[11px] leading-relaxed text-band-foreground md:p-5 md:text-xs">
                <pre className="whitespace-pre">
                  <span className="text-band-foreground/40">$ </span>claude mcp add stranded --transport http
                  {"\n"}
                  <span className="text-band-foreground/40">{"    "}</span>https://{MCP_HOST}
                  {MCP_PATH}
                  {"\n\n"}
                  <span className="text-band-foreground/50">✓ connected · team memory attached</span>
                </pre>
              </div>

              <p className="text-base font-light leading-relaxed text-ink/70 md:text-lg">
                Claude Code, Cursor, Codex — anything that speaks MCP. Your team&rsquo;s memory shows
                up as tools in the terminal you already have open.
              </p>
            </div>

            {/* OUT — bring your own servers. No logo wall, no integration count. */}
            <div className="flex min-w-0 flex-col gap-6 border-t border-ink bg-paper p-6 md:border-l md:border-t-0 md:p-10">
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-4xl font-black leading-none tracking-tighter md:text-5xl">
                  OUT
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink/40">
                  your servers
                </span>
              </div>

              <div className="border border-ink">
                {[
                  ["Open server", "paste a URL"],
                  ["Your own token", "paste a URL and a token"],
                  ["OAuth", "click Connect"],
                ].map(([what, how]) => (
                  <div
                    key={what}
                    className="flex items-baseline justify-between gap-4 border-b border-ink px-4 py-3.5 font-mono text-[11px] last:border-b-0 md:px-5"
                  >
                    <span className="font-bold uppercase tracking-[0.12em]">{what}</span>
                    <span className="text-right text-ink/45">{how}</span>
                  </div>
                ))}
              </div>

              <p className="text-base font-light leading-relaxed text-ink/70 md:text-lg">
                That&rsquo;s the whole tool layer. Nothing rented, nothing resold, and no per-call
                meter running underneath a price we published.
              </p>

              <p className="font-mono text-sm font-bold uppercase tracking-[0.15em]">
                Works with any MCP server.
              </p>
            </div>
          </div>
        </Reveal>

        <Reveal delay={300}>
          <p className="mt-8 text-center font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground md:text-[11px]">
            BYOK for inference <span className="mx-2 text-ink/25">·</span> Nothing rented for tools
            <span className="mx-2 text-ink/25">·</span> No markup on either
          </p>
        </Reveal>
      </div>
    </section>
  );
}
