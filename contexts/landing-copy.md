# Landing page copy — stranded.page/

Every word on `/`, in page order, with the file each block lives in. Edit here,
tell me which heading changed, and I will carry it into the component.
Anything marked **derived** is read from code at render time and must be
changed at its source, not here.

Page title: `Stranded — sell your AI agent, not your weekend`
Meta description: `Host your AI agent and get sign-in, a paywall, a per-customer dashboard and a credential vault with it. Bring your own model key, your own MCP servers and your own payment gateway — we take no cut.`
(`apps/web/src/app/page.tsx`)

The order is the argument: **act one** sells the value (hero, demo, skip),
**act two** sells the machinery (model, pricing, build, triggers, connect, cta).

**Every section opens the same way** (22 Sep 2026): `SectionHead` in
`HarmonyComponents.tsx` — a 1px square, a mono eyebrow, an optional display
headline, an optional light lead. There were two hand-rolled spellings of that
block with different margins and breakpoints; there is one now, and a new
section uses it rather than a fourth variant.

---

## 1. Navbar
`components/landing/Navbar.tsx`

Links: `See it` (#demo) · `Why` (#skip) · `Build` (#build) · `Triggers` (#triggers) · `Connect` (#connect) · `Pricing` (#pricing) · `Directory` (/directory) · `Docs` (/docs)

Signed out: `Log in` · button `Sign up`
Signed in: button `Open app`

`Features` (#features) is gone with the section it pointed at — see §6.

---

## 2. Hero
`components/landing/HeroSection.tsx`

Badge: `Open beta`

Glyph row: three **LiveBlobatar** faces at 56px (72px from `md`), on real
`agentSeed` addresses, drifting 8px on `.hero-float` with a different delay and
duration each.

**They wear the old shapes** (22 Sep 2026): triangle, boxy, round, in that
order, pinned through `SHAPE_TRAIT` in `components/ui/blobatar.tsx`. blobatar's
vocabulary contains all three, so the row is still the product's own face and
still the three silhouettes the page has always opened on. Pinning a shape is
the landing page's privilege alone — anywhere a face stands for a real team,
agent or person it comes entirely from the seed.

Headline — two lines, nothing rotates:

> STRANDED
> _AGENTS_

Sub-paragraph (**bold** = highlighted with `<Mark>`):

> Build and list your commercial vertical AI agents **with no code** while you keep **100% of the revenue**.

One sentence, not two. The half that listed sign-in, a paywall, a dashboard,
the model key and the gateway is act one's job — the window two screens down
*shows* the first three and §4 prices them.

Buttons: `Start free` (/signup) · `See what your customer gets ↓` (#demo)

Footnote strip:

> Bring your own model · Your own MCP servers · Your own payment gateway

---

## 3. Customer demo — the self-playing window
`components/landing/CustomerDemoSection.tsx` · anchor `#demo`

The section runs at `max-w-7xl` rather than the page's `max-w-6xl`, the window
takes `2fr` of the split beside the captions, and the frame is `26rem` tall
(`34rem` from `md`). It is the one block on the page meant to be looked at
rather than read.

Eyebrow: `What your customer sees`
Lead: `You write the agent. Everything else in this window already exists.`

### Inside the window

URL chip: `stranded.page/dashboard/a/northwind/lease-review/chat`

Sidebar heading `Your agents`, three rows:

| Agent | Operator |
| --- | --- |
| Lease review | Northwind Legal |
| Inbox triage | Northwind Legal |
| Weekly digest | Cadence Ops |

Signed-in-as row: `you@yourcustomer.com`
Meter chip: `18 runs left`, dropping to `17 runs left` once the run settles.

Customer message:

> Which of my leases renew before the 30th?

Stage line while working, 1.3s apart:
`Reading your Google Drive` → `Opening 4 documents` → `Checking renewal dates`

Agent answer, typed out (`**` = bold):

> Two of them. **Harbour Street** auto-renews on the 27th unless you give notice by the 22nd, and **Unit 3, Waterside** renews on the 29th at the higher rate. I have drafted the notice for Harbour Street - say the word and I will send it.

Composer placeholder: `Message Lease review...`

### The three captions beside it

**A caption narrates the window. It does not argue** (22 Sep 2026). These were
three paragraphs making the same three points §4 makes at length — their
sign-in, their vault, your processor, in that order, in both places, one scroll
apart. They say what is on screen at this second now; the cost of building any
of it belongs to §4 and only to §4.

Each lights up while the moment it describes plays.

1. **Their sign-in, not yours** — Signed in as themselves, looking at every agent they bought - from you and from anyone else.
2. **Their accounts, their data** — It is reading their Drive, on a token in **a per-customer vault you never see and never hold**.
3. **Your price, your processor** — One run came off their balance. What they paid for it never passed through us.

### The number strip, under the window

Four cells. Every value is a fact another surface already commits to, so none
of it can drift alone. No projection, no benchmark, no customer count.

| | |
| --- | --- |
| `100%` | of the revenue is yours |
| `0%` | taken by us, on any plan |
| `7` | ways to wake an agent |
| `0` | lines of code you write |

Disclaimer under the window: `Illustration - a real screen, an invented conversation`

---

## 4. What you are not building
`components/landing/ValueSection.tsx` · anchor `#skip`

Eyebrow: `What you are not building`
Lead: `The agent was the interesting part. This is the two months after it.`

**The week strip** (22 Sep 2026): eight cells, `W1`–`W8`, with an accent rule
struck through them and `Eight weeks · none of them yours` beside it. Every
other section on the page has something to look at and this one had four
paragraphs and a button — which is also the block the notes already flagged as
where a reader gives up. Eight because the four cells below are two weeks each
and a reader counts them.

Each cell carries a lucide glyph beside its week label — `LogIn`, `Receipt`,
`LayoutDashboard`, `KeyRound` — naming which system it is about before the
prose does.

**Week 1-2 — Sign-in, for their customers**
Google sign-in, sessions, an account page, and the part nobody budgets for: one customer's conversation, memory and files kept away from every other customer's.

**Week 3-4 — A paywall you can change your mind about**
Tiers, a checkout link, a webhook that survives a retry, renewals matched to the right person, and a meter that refuses politely when it runs out.

**Week 5-6 — A dashboard per customer**
Their runs, their balance, their connected accounts, their schedule. The screen you would still be styling a month after the agent worked.

**Week 7-8 — A vault for other people's accounts**
OAuth against a dozen vendors, tokens encrypted per customer, refreshes, revocations, and the audit trail you will want the first time somebody asks what the agent touched.

Closing cell:

> You have an agent that works. The distance to a customer paying for it is a weekend.

Buttons: `Start free` (/signup) · `How it works ↓` (#model)

---

## 5. Bring your own everything
`components/landing/ThreeLinesSection.tsx` · anchor `#model`

Eyebrow: `Bring your own everything`
Lead: `Everyone else meters because something underneath them meters them.`

Each line carries a glyph: `KeyRound`, `Plug`, `Gauge`.

01 **We don't buy your tokens.** — You bring your own model key.
02 **We don't rent your connections.** — You connect to your tools directly.
03 **So there's nothing to meter.** — No units underneath us means no units on top of you. _(the conclusion, so it carries the accent colour)_

Spanning cell:

> A harness, not a toolbox
> We run the runtime. You bring the capabilities.
> Sign-in, metering, durable runs, knowledge, schedules, approvals and the vault are ours, because every agent needs the same ones. What yours can actually reach arrives over MCP on your own keys - so the list of tools is yours, and it never waits on us to add one.

"knowledge", not "memory" (22 Sep 2026) — the per-agent knowledge base is the
store this product keeps.

The comped-Pro offer does not appear on `/` at all now: it was in this section,
then only in §10's footnote, and that footnote came out on 22 Sep 2026. **The
Terms are the one place it is stated.**

---

## 5b. What Stranded costs
`components/landing/PricingSection.tsx` · anchor `#pricing`

Sits immediately after §5 and nowhere else: §5 ends on "there's nothing to
meter", which is the question this is the answer to.

Eyebrow: `What Stranded costs`
Lead: `One number. No tiers, no seats, no minimum.`

**The conclusion leads** (22 Sep 2026). It used to close the block, under the
price and three facts, which is the wrong order for the one thing a visitor is
afraid of — that a price exists before a customer does.

> Nothing up front
> You pay nothing until somebody turns up.
> The bill is a count of people, so a month with no customers has no bill - and the included runs cover the months you spend building. Nobody buys capacity here and hopes to fill it. A cost only exists once a customer does, which is the same customer paying you, in full, on your own gateway.

Then two cells. `01` is the number, at display size, accent colour, with the
unit tiny beside it:

> **$2**  `/ active user / month`
> Counted once for each person who actually ran your agent that month. Not per seat, not per token, not per tool you connect.

`02` is the allowance, set as a claim rather than a footnote, glyph `Boxes`:

> **10,000 runs a month**, included on every team.
> A run is one turn in which your agent actually used a tool - a question answered in words alone is free. Two agents on a ten-minute schedule, running all month, still sit inside this. Past it, $0.01 a run.

**Two cells came out on 22 Sep 2026**, neither for space:

- *"$5 in the wallet on day one"* — the page does not offer a credit any more.
  `WELCOME_CREDIT_CENTS` still exists and new teams still get it, so while that
  stays true the offer belongs somewhere a signed-up builder reads.
- *"0% of what your customers pay you"* — the page's fourth telling of one
  fact. The hero says it, the captions say it, the number strip says it twice.

**The unit is RUNS and may not be written as hours.** `consumeRun` in the agent
Worker decrements once per turn that used a tool; nothing anywhere measures a
customer's hours. Changing the unit is a change to `lib/pricing.ts` and
`billable-runs.ts` first, and this sentence follows it.

Add-ons row, two cells:

> **Code execution** — `Add-on`. Your agent writes a program and runs it in a real container - not a calculator, not a snippet evaluator. It bills for every second the container is awake, so it is granted per team on request rather than left running for everyone. Ask and it is yours.
> **Browser access** — `Included`. Read a page as markdown, pull fields out of it, screenshot it - or let the agent drive a real Chrome through a sign-in and a form. Two rungs, switched on per agent, no add-on.

**Every number in this section is imported from `lib/pricing.ts`, never typed.**

**"Active", never "paying".** Money never flows through Stranded, so whether a
builder got paid is not a fact we can observe - everything we know about it
arrives from a webhook that builder configured on an account they own. The
section may not soften the word to make the sentence nicer; the bill would
then say something the page does not.

**"Nothing until somebody turns up", never "nothing until you get paid".** The
first is structural and true: the bill is a count of people. The second is a
promise about the builder's revenue, which we cannot see and therefore cannot
condition a price on.

---

## 6. Capabilities — REMOVED (22 Sep 2026)

Eleven tiles, five of them carrying their own artwork, opening on "Durable
memory" — a feature the product stopped keeping at the pivot — and going on to
list five agents per team, one team's isolated memory, and chatting to any of
them in the browser. It was the pre-pivot product's whole argument, restated as
a grid, two screens below a hero that now sells something else.

What it got right is said elsewhere already: BYOK and MCP in §5, the vault and
the per-customer isolation in §4, approvals and handoff in §8, the terminal in
§9. The `#features` anchor went with it, out of the navbar and the footer —
a nav link to a section that does not exist is a scroll to nowhere.

---

## 7. How you make one
`components/landing/BuilderSection.tsx` · anchor `#build`

Eyebrow: `How you make one`
Headline: `Describe it once. / It configures itself.`

Paragraph:

> Paste your model key, then tell it what you need in **plain English**. It comes back with its own name, schedule and the tools it wants — you read the proposal and **click Create**. That is the whole form, and every line of it stays editable afterwards.

"There is no form to fill in first" was not true (22 Sep 2026) — a builder
pastes a model key before anything can be drafted, and a page that promises no
setup and then asks for some has spent the credit it was buying.

### The looping demo

Prompt line: `what do you need this agent to do?`
Typed: `check our github issues each morning and flag anything that looks like a regression`
Then: `reading your tools · drafting a configuration`

Card header: `Proposed configuration` → `Agent`; status `draft` → `live`

| | |
| --- | --- |
| name | issue_triage |
| model | your key · anthropic |
| wakes | every day · 09:00 |
| tools | github · your mcp server |
| listed | engineering · public directory |

The last row was `memory / shared with the team` until 22 Sep 2026. Team memory
is not what this keeps, and every agent made here is listed as the last step of
both creation flows — so the row now shows a real thing the proposal produces.

Button: `Create agent` → `Running · nothing else to set up`

---

## 8. Triggers
`components/landing/TriggersSection.tsx` · anchor `#triggers`

Eyebrow: `What wakes an agent`
Headline: `Seven ways in. / One agent behind them.`

"One agent", not "one memory" (22 Sep 2026): the seven doors open onto the same
agent, on the same instructions, tools and knowledge base.

1. **Schedule** — nightly, hourly, every 10 min
2. **Webhook** — the one you already point somewhere
3. **Email** — forward it a thread, CC it on one
4. **Slack** — mention it, or DM it
5. **MCP call** — your coding agent hands off a job
6. **A person** — chat, or a message in the app
7. **An approval** — the run resumes where it parked

Eighth cell, inverted:

> Two nobody else has
> Another AI can wake your agent, and an approval is itself a trigger — a run parks for days, then picks up where it stopped.

**The comparison table and the band under it came out on 22 Sep 2026.** Four
rows of "your workflow today" against "the same trigger on Stranded", and a
closing band promising judgement plus one memory underneath. Both addressed a
reader who runs Zapier and is being talked out of it — the internal-tools buyer
this page had before the pivot, not somebody choosing where to *sell* an agent.
The last row of the table and the last line of the band also both sold team
memory.

---

## 9. Connect
`components/landing/ConnectSection.tsx` · anchor `#connect`

Eyebrow: `How it reaches you`
Headline: `You don't come to us. / We show up in your terminal.`

Paragraph:

> One line, once, into the terminal you already have open. **Every agent on your team** and **the knowledge you loaded into it** turn up as tools in that session.

Client row: Claude Code · Cursor · Codex · `+ anything that speaks MCP`

Terminal block:

```
$ claude mcp add stranded --transport http
    https://stranded.page/api/mcp/t/acme

✓ connected · 3 agents
✓ search_knowledge · get_activity · run_agent · get_task
```

**No team memory anywhere in this block** (22 Sep 2026). Both the paragraph and
the terminal promised it, and the endpoint stopped offering it the day before
(`mcp-server.ts`). The four tools are named rather than counted, so a reader
can check the promise against the thing.

The `BYOK for inference · Nothing rented for tools · No markup on either` strip
under the terminal is gone — §5 is three cells of exactly that.

---

## 10. Closing CTA
`components/landing/CtaSection.tsx`

Glyph row: the same three blobatars as the hero, at 48px (60px from `md`), on
the same seeds, in the same order, with the same pinned shapes.

Headline: `Your agent works. / Now let it get paid.`
Paragraph: `The agent on your laptop is already good enough for somebody to pay for.`
Buttons: `Start free` (/signup) · `Log in` (/login)

The old paragraph described a schedule ("one evening between the agent on your
laptop and the first invoice"); this one describes the reader. The comped-Pro
footnote under the buttons is gone — see §5.

---

## 11. Footer
`components/landing/Footer.tsx`

Wordmark headline: `Persistent / by design`

**Product**: See it · Triggers · Connect · Directory · Pricing · Contact
**Learn**: Docs · FAQ · Blog
**Account**: Log in · Sign up
Bottom: `© 2026 Stranded. All rights reserved.` · Privacy Policy · Terms of Service

---

## Copy rules that govern edits here

- Value before machinery. Act one may not grow a feature list; act two may not grow a sales line.
- **One block owns one argument.** The demo captions narrate, §4 prices, §5b
  explains the price. When two blocks make the same point one scroll apart, the
  page is arguing with itself about which one the reader should believe.
- Every section opens with `SectionHead`. A new spelling of that block is a
  fourth variant of something that took two rounds to get down to one.
- No pricing TABLE anywhere on `/`, and there are no tiers to put in one.
  §5b is the one place the price appears, it is one number, and every figure
  in it is imported from `lib/pricing.ts`.
- Never write "DIY" near §5. The phrase is "bring your own everything".
- Mono uppercase is for eyebrows, labels, chips and code — never a sentence of prose.
- A number in a headline is counted from data, never typed.
- The demo conversation is invented and has to keep saying so.
- A number on the page is one another surface already commits to. Never a
  projection, a benchmark or a customer count.
- The glyph rows in the hero and the CTA are the same three seeds and the same
  three pinned shapes. Change one and change the other, or the page opens and
  closes on two products.
- `/` is a harness pitch: we ship runtime primitives, the builder brings
  capabilities over MCP on their own keys. Never write a line that implies we
  add integrations.
- **Nothing on `/` may name team memory.** It is not what this product keeps.
  The per-agent knowledge base is.
