# Landing page copy — stranded.page/

Every word on `/`, in page order, with the file each block lives in. Edit here,
tell me which heading changed, and I will carry it into the component.
Anything marked **derived** is read from code at render time and must be
changed at its source, not here.

Page title: `Stranded — sell your AI agent, not your weekend`
Meta description: `Host your AI agent and get sign-in, a paywall, a per-customer dashboard and a credential vault with it. Bring your own model key, your own MCP servers and your own payment gateway — we take no cut.`
(`apps/web/src/app/page.tsx`)

The order is the argument: **act one** sells the value (hero, demo, skip),
**act two** sells the machinery (model, features, build, triggers, connect, cta).

---

## 1. Navbar
`components/landing/Navbar.tsx`

Links: `See it` (#demo) · `Features` (#features) · `Build` (#build) · `Triggers` (#triggers) · `Connect` (#connect) · `Pricing` (#pricing) · `Directory` (/directory) · `Docs` (/docs)

Signed out: `Log in` · button `Sign up`
Signed in: button `Open app`

---

## 2. Hero
`components/landing/HeroSection.tsx`

Badge: `Open beta`

Glyph row: three **LiveBlobatar** faces at 56px (72px from `md`), on real
`agentSeed` addresses, drifting 8px on `.hero-float` with a different delay and
duration each. The lucide triangle/square/circle that used to sit here is gone
from the hero and from the closing CTA, which carries the same three faces.

Headline — two lines, nothing rotates:

> STRANDED
> _AGENTS_

Sub-paragraph (**bold** = highlighted with `<Mark>`):

> Build and list your commercial vertical AI agents **with no code** - and keep **100% of the revenue**. Every one of them gets sign-in, a paywall and a dashboard for each customer, on your own model key and through your own payment gateway.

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

Each lights up while the moment it describes plays.

1. **Their sign-in, not yours** — Your customer gets an account, a dashboard, and every agent they bought from you on one page. You wrote none of it.
2. **Their accounts, their data** — They connect their own Drive, their own inbox, their own calendar. The tokens sit in a per-customer vault that you never see and never hold.
3. **Your price, your processor** — A run is metered against what they bought from you. The money lands in your own gateway - we never touch it. **You keep 100% of the revenue**, because our cut is **0%**.

### The number strip, under the window

Four cells. Every value is a fact another surface already commits to, so none
of it can drift alone. No projection, no benchmark, no customer count.

| | |
| --- | --- |
| `100%` | of the revenue is yours |
| `0%` | taken by us, on any plan |
| `7` | ways to wake an agent |
| `0` | lines of billing code you write |

Disclaimer under the window: `Illustration - a real screen, an invented conversation`

---

## 4. What you are not building
`components/landing/ValueSection.tsx` · anchor `#skip`

Eyebrow: `What you are not building`
Lead: `The agent was the interesting part. This is the two months after it.`

Each cell carries a lucide glyph beside its week label — `LogIn`, `Receipt`,
`LayoutDashboard`, `KeyRound` — naming which system it is about before the
prose does. This block is four dense paragraphs in a row and is where a reader
gives up.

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
> Sign-in, metering, durable runs, memory, schedules, approvals and the vault are ours, because every agent needs the same ones. What yours can actually reach arrives over MCP on your own keys - so the list of tools is yours, and it never waits on us to add one.

The comped-Pro block that used to sit here (a date, a tier, two ceilings, read
from `lib/free-pro.ts`) is gone from this section. The **Terms** still state
the offer and §10's footnote still prints the date — that footnote is the only
place on `/` the offer appears now.

---

## 5b. What Stranded costs
`components/landing/PricingSection.tsx` · anchor `#pricing`

Sits immediately after §5 and nowhere else: §5 ends on "there's nothing to
meter", which is the question this is the answer to.

Eyebrow: `What Stranded costs`
Lead: `One number. No tiers, no seats, no minimum.`

The number, at display size, accent colour, with the unit tiny beside it:

> **$2**  `/ active user / month`
> Counted once for each person who actually ran your agent that month. Not per seat, not per token, not per tool you connect.

Three facts beside it, glyphs `Boxes`, `Gift`, `Globe`:

01 **10,000 runs a month, included** — Then $0.01 a run. Two agents on a tight schedule sit inside it, so most months never reach this line at all.
02 **$5 in the wallet on day one** — Credit, not a trial. It is spent the same way every later dollar is, and nothing expires it.
03 **0% of what your customers pay you** — They pay you through your own processor. We hold no key to it, take no cut, and never see the money.

Spanning conclusion:

> Nothing up front
> You pay nothing until somebody turns up.
> The bill is a count of people, so a month with no customers has no bill - and the included runs cover the months you spend building. Nobody buys capacity here and hopes to fill it. A cost only exists once a customer does, which is the same customer paying you, in full, on your own gateway.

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

## 6. Capabilities
`components/landing/CapabilitiesSection.tsx` · anchor `#features`

Eyebrow: `The whole product`
Headline: `Eleven things. / One screen.` — **derived**: the number word is counted from the tile list, never typed.

Rule: a glyph, a title of two to four words, one sentence. A tile that needs a
paragraph is a wrong tile.

01 **Durable memory** — What an agent learns **outlives the run that learned it**, and every agent you run reads the same store. Facts, not transcripts — each carrying who decided it, when, and on which run.
02 **It keeps working** — Hand off the forty-minute job and close the laptop. The run **outlives the session that started it**, and reports back when it lands.
03 **Your model, your key** — Expensive model on the hard job, cheap one on the daily digest.
04 **Any MCP server** — Not the integrations we picked — the ones you already use.
05 **Hands for the long job** — Claude Code, Cursor and Codex hand work off over one MCP url.
06 **Approvals** — A run stops before anything with consequences, waits days on a person, then picks up exactly where it parked.
07 **Everything written down** — Every run, tool call and failure lands in one activity log — including the ones that used to fail quietly.
08 **A fleet, not a bot** — Five agents per team, each with its own prompt, model, schedule and slice of the tools.
09 **Chat with any of them** — Open an agent in the browser and talk to it. Same memory, same tools, same permissions.
10 **Keys in a vault** — Model keys and tool tokens are encrypted per team, and never copied into an agent.
11 **A team, not a login** — Invite the people you work with. One team's memory is one isolated store — nothing crosses between them.

### Artwork inside five of the tiles

**01, memory rows**
- Refunds over $500 need Dana's sign-off — `dana · 12 aug · agent: support`
- Staging DB is read-only since the migration — `priya · 03 sep · agent: migrations`
- Ship notes go in the release thread, not email — `sam · 06 sep · agent: releases`
- Note: `+ four write rules keep it from filling up with noise`

**02, the clock**
`09:12  handed off · agent "migrations"` / `09:12  you closed the terminal` (struck through) / `09:27  waiting on the staging snapshot` / `09:41  still running · 29 min in` / `09:53  done · 2 warnings, reported back`
Note: `+ nothing to keep open · nothing to babysit`

**03, providers** — Anthropic `your key` / OpenAI `your key` / OpenRouter `your key` / OpenAI-compatible `your endpoint`
Note: `+ no markup · nothing held behind a tier`
Providers only, never a model id — an id is stale the week after it ships.

**04, MCP** — Open server `paste a URL` / Your own token `a URL and a token` / OAuth `click Connect` / acme-internal `in no app directory`
Note: `+ connected once · available to every agent`

**05, handoff**
`you › claude code: port billing off the old schema` / `claude code › stranded: run the dry-run` / `stranded: queued · close the terminal` / `stranded › claude code: clean. 2 warnings.`
Note: `+ one url · no agent to build first`

---

## 7. How you make one
`components/landing/BuilderSection.tsx` · anchor `#build`

Eyebrow: `How you make one`
Headline: `Describe it once. / It configures itself.`

Paragraph:

> Tell it what you need in **plain English**. It comes back with its own name, model, schedule and the tools it wants — you read the proposal and **click Create**. There is no form to fill in first, and every line of it stays editable afterwards.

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
| memory | shared with the team |

Button: `Create agent` → `Running · nothing else to set up`

---

## 8. Triggers
`components/landing/TriggersSection.tsx` · anchor `#triggers`

Eyebrow: `What wakes an agent`
Headline: `Seven ways in. / One memory behind them.`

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

### The comparison table

Eyebrow: `Already building workflows?`
Lead: `Keep your trigger. Change what happens after it.`

| Your workflow today | The same trigger on Stranded |
| --- | --- |
| Costs you per fire — and you don't pick how often events fire | Costs the same in a quiet week and a bad one |
| Fires on your trigger, runs your steps | Same trigger, same steps |
| Breaks when the input doesn't match | Handles the case you didn't plan for |
| Forgets everything between runs | Remembers what your team decided last time |

### Inverted band closing the section

> Deterministic where you want it. _Judgement where you need it._
>
> Stranded runs both — one flat price, one memory underneath.

---

## 9. Connect
`components/landing/ConnectSection.tsx` · anchor `#connect`

Eyebrow: `How it reaches you`
Headline: `You don't come to us. / We show up in your terminal.`

Paragraph:

> One line, once, into the terminal you already have open. **Your team's memory** and **every agent it runs** turn up as tools in that session.

Client row: Claude Code · Cursor · Codex · `+ anything that speaks MCP`

Terminal block:

```
$ claude mcp add stranded --transport http
    https://stranded.page/api/mcp/t/acme

✓ connected · team memory attached
✓ 3 agents · 29 tools available
```

Under it: `BYOK for inference · Nothing rented for tools · No markup on either`

---

## 10. Closing CTA
`components/landing/CtaSection.tsx`

Glyph row: the same three blobatars as the hero, at 48px (60px from `md`), on
the same seeds and in the same order.

Headline: `Your agent works. / Now let it get paid.`
Paragraph: `One evening between the agent on your laptop and the first invoice.`
Buttons: `Start free` (/signup) · `Log in` (/login)
Footnote — **derived**: `Free Pro until 30 Sep 2026 · No card · Your keys, your gateway`

---

## 11. Footer
`components/landing/Footer.tsx`

Wordmark headline: `Persistent / by design`

**Product**: Features · Triggers · Connect · Directory · Pricing · Contact
**Learn**: Docs · FAQ · Blog
**Account**: Log in · Sign up
Bottom: `© 2026 Stranded. All rights reserved.` · Privacy Policy · Terms of Service

---

## Copy rules that govern edits here

- Value before machinery. Act one may not grow a feature list; act two may not grow a sales line.
- No pricing TABLE anywhere on `/`, and there are no tiers to put in one.
  §5b is the one place the price appears, it is one number, and every figure
  in it is imported from `lib/pricing.ts`.
- Never write "DIY" near §5. The phrase is "bring your own everything".
- Mono uppercase is for eyebrows, labels, chips and code — never a sentence of prose.
- A number in a headline is counted from data, never typed.
- The demo conversation is invented and has to keep saying so.
- A number on the page is one another surface already commits to. Never a
  projection, a benchmark or a customer count.
- The glyph rows in the hero and the CTA are the same three seeds. Change one
  and change the other, or the page opens and closes on two products.
- `/` is a harness pitch: we ship runtime primitives, the builder brings
  capabilities over MCP on their own keys. Never write a line that implies we
  add integrations.
