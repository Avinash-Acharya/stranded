"use client";

import { BrandMark, type BrandMarkName } from "@/components/ui/brand-mark";
import { Mark, Reveal, SectionHead } from "./HarmonyComponents";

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

// This section lost its OUT column in Sep 2026 - open server / your own
// token / OAuth, beside a paragraph about the tool layer. What is left is the
// half that block could not say: the command you actually type, and the fact
// that adoption costs one line in a terminal you already have open.
//
// AND IT STOPPED OFFERING TEAM MEMORY (22 Sep 2026). The paragraph and the
// terminal both promised "your team's memory" as the thing that turns up in
// the session, which was the pre-pivot product - `/memory` came off the
// sidebar when the app was rebuilt around one agent at a time. What the
// endpoint actually serves is four tools over this team's agents, and they
// are named here rather than counted: `mcp-server.ts` registers exactly
// these, so a reader can check the promise against the thing.
export function ConnectSection() {
  return (
    <section
      id="connect"
      className="border-b border-ink/15 bg-[var(--page-bg)] px-4 py-20 text-ink sm:px-6 md:py-28 lg:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-10 md:grid-cols-2 md:items-center md:gap-16">
          <Reveal>
            <SectionHead
              eyebrow="How it reaches you"
              headline={
                <>
                  You don&rsquo;t come to us.
                  <br />
                  <span className="font-normal italic">We show up in your terminal.</span>
                </>
              }
              lead={
                <>
                  One line, once, into the terminal you already have open.{" "}
                  <Mark>Every agent on your team</Mark> and{" "}
                  <Mark>the knowledge you loaded into it</Mark> turn up as tools in that
                  session.
                </>
              }
            />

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
                <span className="text-band-foreground/50">✓ connected · 3 agents</span>
                {"\n"}
                <span className="text-band-foreground/50">
                  ✓ search_knowledge · get_activity · run_agent · get_task
                </span>
              </pre>
            </div>

          </Reveal>
        </div>
      </div>
    </section>
  );
}
