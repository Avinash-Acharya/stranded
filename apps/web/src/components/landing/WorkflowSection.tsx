"use client";

import { Reveal } from "./HarmonyComponents";

const ACCENT = "var(--accent)";

// Left column is the workflow someone already runs; right is the same trigger
// on Stranded. Cloudflare's own framing is the source of the distinction — a
// workflow is linear and deterministic and runs to completion, an agent is
// non-linear and decides its own steps
// (developers.cloudflare.com/agents/concepts/workflows + /what-are-agents).
//
// Row order is closed and deliberate. Cost goes first: event-triggered work is
// the worst thing to buy on a meter, because the customer does not control how
// often the events fire, and it is the best thing to buy flat for exactly the
// same reason. That is the strongest pricing argument on the page and it is
// wasted at the bottom of a table. The row after it concedes that nothing you
// already built has to change, so everything below reads as addition rather
// than a rewrite.
//
// Cut from six rows to four (Sep 2026) - nobody reads row five of a table
// making one point. "Runs the steps you defined" folded into the trigger row,
// and durable retries moved to the feature deck, which has a whole card for it.
const CHANGES: [string, string][] = [
  [
    "Costs you per fire — and you don't pick how often events fire",
    "Costs the same in a quiet week and a bad one",
  ],
  ["Fires on your trigger, runs your steps", "Same trigger, same steps"],
  ["Breaks when the input doesn't match", "Handles the case you didn't plan for"],
  ["Forgets everything between runs", "Remembers what your team decided last time"],
];

// All seven triggers that exist in the code, and as of 6 Sep 2026 all seven
// work in production. Email and Slack were the last two: each needed a manual
// step outside the repo - the zone's Email Routing catch-all repointed at
// `stranded-agent`, and a production Slack app with its own Request URL and
// its own three secrets.
//
// This list went to seven a few hours before either was true, deliberately
// and with the risk stated, and was then made true the same day. The rule it
// overrode still governs an eighth trigger: a channel goes on this page when
// it is verified end to end, not when it compiles. The version of this
// comment before that said email was "deliberately absent" - that was the
// rule doing its job, after the page claimed email for two deploys because
// nobody noticed.
//
// Still unverified at the time of writing: a real message actually crossing
// MX -> Worker -> onEmail -> a turn. The routing rule is right; nobody has
// watched an email go all the way through.
const TRIGGERS: [string, string][] = [
  ["Schedule", "nightly, hourly, every 15 min"],
  ["Webhook", "the one you already point somewhere"],
  ["Email", "forward it a thread, CC it on one"],
  ["Slack", "mention it, or DM it"],
  ["MCP call", "your coding agent hands off a job"],
  ["A person", "chat, or a message in the app"],
  ["An approval", "the run resumes where it parked"],
];

/** The pause a workflow tool does not really have: a gate with a person behind it. */
function ApprovalGate() {
  return (
    <div className="w-full">
      <div className="border border-ink bg-paper md:shadow-[8px_8px_0_0_var(--brut-shadow)]">
        <div className="border-b border-ink px-4 py-3 font-mono text-[10px] uppercase tracking-[0.2em] text-ink/50 md:px-5">
          Agent wants to
        </div>

        <div className="px-4 py-6 md:px-5 md:py-8">
          <p className="font-mono text-lg leading-tight md:text-2xl">refund INV-2291</p>
          <p className="mt-1 font-mono text-2xl font-bold md:text-4xl">$5,140.00</p>

          <div className="mt-6 flex gap-3">
            <span className="border border-ink bg-ink px-5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.15em] text-paper">
              Approve
            </span>
            <span className="border border-ink px-5 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.15em]">
              Deny
            </span>
          </div>
        </div>

        <div className="border-t border-ink px-4 py-3 font-mono text-[10px] uppercase tracking-[0.12em] text-ink/40 md:px-5">
          waiting 6d · nothing is running · $0.00
        </div>
      </div>

      <p className="mt-4 text-sm font-light leading-snug text-ink/60 md:text-base">
        Anyone can pop a confirm dialog. Knowing whether{" "}
        <span className="italic text-ink">this</span> person may approve $5,140 — and holding the
        run for six days until they answer — is the part that matters.
      </p>
    </div>
  );
}

export function WorkflowSection() {
  return (
    <section id="workflows" className="border-b border-ink bg-[var(--page-bg)] text-ink">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28 lg:px-8">
        <Reveal>
          <div className="mb-4 flex items-center gap-3">
            <span className="h-1 w-1 bg-ink" />
            <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-ink/60">
              Already building workflows?
            </span>
          </div>

          <h2 className="mb-6 max-w-3xl text-5xl font-thin uppercase leading-[0.95] tracking-tight md:mb-10 md:text-7xl">
            Keep your trigger.
            <br />
            <span className="font-normal italic">Change what happens next.</span>
          </h2>

          {/* Was two paragraphs of ~110 words. The trigger stays, the next
              second changes, and it costs the same either way - that is the
              whole argument and it does not need the long version. */}
          <p className="mb-10 max-w-2xl text-lg font-light leading-relaxed text-ink/70 md:mb-12 md:text-xl">
            Your trigger stays exactly as you built it. What changes is the next second: instead of
            replaying steps someone hardcoded in March, an agent reads what actually arrived and
            stops for a person before anything with consequences.
          </p>

          <p className="mb-10 max-w-2xl text-lg font-light leading-relaxed text-ink/70 md:mb-12 md:text-xl">
            <span className="text-ink">
              Event-triggered work is the worst thing in the world to buy on a meter.
            </span>{" "}
            A bad week is when the events fire hardest, and you don&rsquo;t get a say in it.
          </p>
        </Reveal>

        <Reveal delay={150}>
          <div className="border border-ink bg-paper">
            <div className="hidden grid-cols-2 border-b border-ink font-mono text-[10px] uppercase tracking-[0.2em] md:grid">
              <span className="border-r border-ink px-5 py-3 text-ink/40">Your workflow today</span>
              <span className="bg-band px-5 py-3 text-band-foreground">
                The same trigger on Stranded
              </span>
            </div>

            {CHANGES.map(([before, after]) => (
              <div key={after} className="grid border-b border-ink last:border-b-0 md:grid-cols-2">
                <div className="border-b border-ink/15 px-5 py-4 md:border-b-0 md:border-r md:border-ink">
                  <span className="mb-1 block font-mono text-[9px] uppercase tracking-[0.2em] text-ink/30 md:hidden">
                    Today
                  </span>
                  <p className="text-base font-light leading-snug text-ink/45">{before}</p>
                </div>
                <div className="px-5 py-4">
                  <span
                    className="mb-1 block font-mono text-[9px] uppercase tracking-[0.2em] md:hidden"
                    style={{ color: ACCENT }}
                  >
                    On Stranded
                  </span>
                  <p className="text-base font-light leading-snug text-ink md:text-lg">{after}</p>
                </div>
              </div>
            ))}
          </div>
        </Reveal>

        <Reveal delay={250}>
          <div className="mt-10 grid gap-10 md:mt-16 md:grid-cols-2 md:gap-12">
            <div>
              <p className="mb-5 font-mono text-[10px] uppercase tracking-[0.2em] text-ink/50">
                Seven things can wake an agent
              </p>

              <div className="border border-ink bg-paper">
                {TRIGGERS.map(([name, how]) => (
                  <div
                    key={name}
                    className="flex items-baseline justify-between gap-4 border-b border-ink px-4 py-3.5 font-mono text-[11px] last:border-b-0 md:px-5"
                  >
                    <span className="font-bold uppercase tracking-[0.12em]">{name}</span>
                    <span className="text-right text-ink/45">{how}</span>
                  </div>
                ))}
              </div>

              <p className="mt-4 text-sm font-light leading-relaxed text-ink/60 md:text-base">
                Two of those nobody else has:{" "}
                <span className="text-ink">another AI can wake your agent</span>, and{" "}
                <span className="text-ink">an approval is itself a trigger</span> — a run parks for
                days waiting on a person, then picks up where it stopped.
              </p>
            </div>

            <ApprovalGate />
          </div>
        </Reveal>

        <Reveal delay={350}>
          <p className="mx-auto mt-14 max-w-3xl text-center text-lg font-light leading-relaxed text-ink/70 md:mt-20 md:text-xl">
            Need a fixed sequence with no judgement in it? Use a workflow tool.{" "}
            <span className="italic text-ink">
              The moment a step needs &ldquo;it depends&rdquo; — that&rsquo;s the wall, and
              that&rsquo;s where we start.
            </span>
          </p>
        </Reveal>
      </div>

      {/* One of three inverted bands on the page. These are what give the
          mix-blend-difference navbar something to invert against. */}
      <div className="bg-band px-6 py-16 text-band-foreground md:px-12 md:py-20">
        <div className="mx-auto max-w-4xl">
          <Reveal>
            {/* font-light, not font-thin: reversed out of black, 100-weight Lato
                loses its strokes and picks up heavy subpixel colour fringing at
                this size. Light-on-dark needs the optical weight back. */}
            <p className="text-2xl font-light leading-snug md:text-4xl">
              Deterministic where you want it.{" "}
              <span className="font-normal italic">Judgement where you need it.</span>
            </p>
            <p className="mt-8 font-mono text-[11px] uppercase leading-relaxed tracking-[0.2em] text-band-foreground/65 md:text-xs">
              A workflow is linear. It runs to completion.
              <br />
              An agent is non-linear. It decides its own steps and wakes on events.
              <br />
              Stranded runs both — one flat price, one memory underneath.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
