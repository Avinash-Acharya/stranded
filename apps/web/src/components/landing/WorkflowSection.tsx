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

// The mocked approval card that used to sit beside the trigger list is gone
// (Sep 2026). It was a fabricated screenshot of a $5,140 refund plus 40 words
// explaining it, to make a point the trigger list already makes in six: an
// approval is itself a trigger, and a parked run costs nothing. A diagram
// earns its space by saying something the copy cannot; that one restated it.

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

          {/* Was two paragraphs of ~110 words, then one of ~55. The meter
              paragraph went entirely: it is row one of the table below, and
              making the same point twice in twenty lines is the padding this
              page was cut for. */}
          <p className="mb-10 max-w-2xl text-lg font-light leading-relaxed text-ink/70 md:mb-12 md:text-xl">
            Keep the trigger. Replace what happens after it: an agent reads what actually arrived
            instead of replaying steps someone hardcoded in March, and stops for a person before
            anything with consequences.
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
          <div className="mt-10 md:mt-16">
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
        </Reveal>

        {/* The centred "use a workflow tool, we start at 'it depends'" line
            stood here and said what the band below says twenty pixels later.
            The band is the stronger of the two, so the paragraph went. */}
      </div>

      {/* One of three inverted bands on the page. These are what give the
          mix-blend-difference navbar something to invert against. */}
      <div className="bg-band px-6 py-16 text-band-foreground md:px-12 md:py-20">
        <div className="mx-auto max-w-4xl">
          <Reveal>
            {/* font-light, not font-thin: reversed out of black, a 100-weight
                sans loses its strokes and picks up heavy subpixel colour
                fringing at this size. Light-on-dark needs the optical weight
                back. Still true after the Lato -> Inter swap (Sep 2026) -
                Inter's thin is if anything finer. */}
            <p className="text-2xl font-light leading-snug md:text-4xl">
              Deterministic where you want it.{" "}
              <span className="font-normal italic">Judgement where you need it.</span>
            </p>
            {/* The two definitional lines above this one ("a workflow is
                linear", "an agent is non-linear") taught a taxonomy nobody
                came here to learn. Only the line that says what you get
                survives. */}
            <p className="mt-8 font-mono text-[11px] uppercase leading-relaxed tracking-[0.2em] text-band-foreground/65 md:text-xs">
              Stranded runs both — one flat price, one memory underneath.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
