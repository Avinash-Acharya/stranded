# Stranded — the knowledge base

**The one reference document for this repository** (consolidated 25 Sep 2026). `CLAUDE.md`
is the short index of rules that break production if broken; everything else lives here.
Do not start a second KB file - add a section to the right part below.

Parts, in precedence order where they disagree:

1. **Strategy** (was `stranded-research-and-pivot.md`) - what the product is *for*. Outranks
   everything else on that. Says nothing about what is deployed. "Pivot doc §N" means this part.
2. **Engineering reference** (was `engineering-reference.md`) - architecture, the reasoning
   behind every closed decision, deploy mechanics, rate limits, retention, build order. First
   place to look for "why".
3. **Landing page copy** (was `landing-copy.md`) - `stranded.page/` word for word.
4. **Product and architecture KB v7.8** (was Part 4 (KB v7.8)) - predates the 14 Sep 2026
   pivot. "KB §N" in code comments means this part. Its engineering sections (§9a-§9d, §14a,
   §16) are still the spec; its positioning, pricing (§11a) and build order (§14) are
   superseded by Part 1. Its version changelog was dropped here; git history has it.
5. **Incident history** (was `Part 5`) - dated forensic write-ups behind the
   summaries in Part 2. A record, not a decision source.
6. **blobatar** (was `blobatar.md`) - the avatar package's own documentation.

Cloudflare Agents SDK docs index: https://developers.cloudflare.com/agents/llms.txt (was a
local copy, `llms.txt`). Always verify against the live docs before trusting it.


---

# Part 1 — Stranded — Positioning, Research & Build Decisions
**Date:** 15 September 2026
**Author:** Avinash Acharya

---

## 0. The vision (owner-approved, 28 Sep 2026)

This paragraph is the canonical statement of what Stranded is for. Pitch, landing, video and
onboarding copy should agree with it. Where the sections below say "a builder brings the
agent", this paragraph wins: the builder brings an idea and a niche, and the agent is built
here.

> Stranded exists so that anyone who knows a niche can turn an idea for an AI agent into a business. You bring what you know — the job, the customers, the judgment — and Stranded builds the agent with you in one conversation, then gives it everything a real product needs: a link you can share, a sign-in for every customer, a private copy of the agent that works on their own accounts, a dashboard, approvals before anything acts, and a paywall that charges on your own checkout. You keep your model key, your tools and your revenue; we charge a flat $2 for each customer who uses it, and nothing until somebody turns up. Today that means the lawyer, the accountant or the ops lead with a sharp idea can ship an agent to their niche in an afternoon instead of eight weeks. Tomorrow, every one of those agents sits in one directory where people find, trust and use them, and Stranded becomes the place people go to find an AI agent that does a specific job.

The $2 is `PRICE_PER_ACTIVE_END_USER_CENTS` in `apps/web/src/lib/pricing.ts`. If that
changes, change this paragraph too. The wording is "until somebody turns up", never
"until somebody pays you", for the reasons in the CLAUDE.md pricing rule.

---

## 1. The model, in one paragraph

Stranded is a **commercial harness for vertical AI agents** — B2C2C. A builder brings their own model key, their own MCP connections, and their own payment gateway. Stranded provides hosting, no-code setup, triggers and schedules, long-running execution with human approvals, end-user authentication, secure credential storage, a customisable paywall, and a per-customer dashboard. Agents live at `stranded.page/<org>/<agent>`.

**On the landing page the analogy is Gumroad** (owner, 29 Sep 2026): "Gumroad made selling a digital product as easy as sharing a link. We're doing the same for AI agents." The print-on-demand framing below is still how the business works; it is no longer how the page sells it. The analogy is print-on-demand. Printful doesn't design shirts or find customers — it owns manufacturing, fulfilment and delivery, and the dropshipper brings taste and an audience. Stranded owns the infrastructure; the builder brings the agent and some audience. A listing directory follows once there is enough supply, and a routing layer after that.

---

## 2. The pitch

> **Your customers sign up, pay, and get their own dashboard on day one. Your agent runs on a schedule, works for days, and waits for your approval.**

**Do not say "harness."** To a developer it means Claude Code. Say what it does.

**Lead with the commercial layer, not the execution layer.** The paywall, end-user auth and per-customer dashboard are the two months of work a builder skips. That is the part with no good alternative. Execution depth is the differentiator against Pickaxe; the commercial rails are the reason anyone pays at all.

**Buyer:** a developer or domain expert who has a specific operational agent workflow and wants to sell it without building logins and billing first.

**Not the buyer:** coaches and agencies reselling chatbots (Pickaxe owns it), or enterprise teams deploying internal agents (Microsoft Foundry owns it).

---

## 3. Why a builder pays

| | What they get |
|---|---|
| Commercial rails | End-user auth, customisable paywall, per-customer dashboards, secure session and token handling |
| Execution depth | Triggers, cron schedules, multi-day runs, human-approval checkpoints, full Cloudflare Agents SDK surface |
| Freedom | BYOK (run Gemini Flash or DeepSeek if they want), bring their own MCP server, bring their own payment gateway, keep 100% of revenue |
| Distribution | Listing on the directory once it opens; founding builders get a launch post and homepage placement |

**The underused argument: BYOK is a countable saving.** A builder on Pickaxe pays Pickaxe's credit rates with no way to opt out. On Stranded they choose the model. Put a number on it.

---

## 4. The market gap (verified independently)

The infrastructure layer and the commercial layer are not the same market, and almost nobody spans both.

**Developer harnesses** — Claude Code, Codex, OpenCode, Goose, deepagents, TrueForge, Pydantic AI Harness, Muse Code. Ranked in every comparison on vendor neutrality, cost per task, and whether they run in your own VPC. Self-hosted tools a developer installs. No hosting, no end users, no billing.

**Enterprise hosted agents** — Microsoft Foundry ships long-running autonomous agents with durable state and "routines" for timer/schedule execution, with human-in-the-loop approvals, as of June 2026. This genuinely overlaps on capability. It is Azure, enterprise, container-deployed, with KPMG and Twilio as reference customers. Different buyer.

**No-code app wrappers** — Pickaxe, MindStudio. Commercial rails, chat-shaped agents, no asynchronous execution depth.

Stranded sits between the second and third groups, for a non-enterprise buyer.

---

## 5. Pickaxe — the real competitor

Confirmed by Pickaxe's own support assistant, 13 Sep 2026.

| Capability | Pickaxe | Stranded |
|---|---|---|
| Scheduled / cron runs | **No** — pair with Zapier/Make/n8n | Native |
| Long-running, multi-day runs | **No** — bounded to an interaction window | Native (Durable Objects) |
| Human-approval checkpoint mid-run | **No** | Native |
| Bring your own LLM key | **No** — all usage on their credits | Yes, at cost |
| Platform cut of builder revenue | 10%; reduction requires a sales call | 0% |
| White-label / custom domain | Gold plan and above | Deferred (see §7) |
| OAuth consent screen branding | Shows Pickaxe or Composio | Stranded |
| MCP server support | Yes | Yes — *parity, do not pitch it* |

Agent type on Pickaxe is **"Chat."** Every deployment surface is conversational. That is the product's shape, not a missing feature.

**Builder cost stack on Pickaxe:** subscription + marked-up inference credits (Gold includes $15/mo) + 10% of revenue.

**Worth borrowing:** easy knowledge ingestion (paste, upload, URL) and a per-agent analytics panel (cost, users, runs, last 7 days).

### Ruled out

| | Why |
|---|---|
| opencode, TrueForge, Vercel Eve | Developer frameworks, one layer below |
| MindStudio | No-code builder for non-technical users |
| Hugging Face Spaces | ML demo host — sleeps after 48h, non-persistent disk, no branding |
| MuleRun | Site presents as a consumer "AI workforce"; no creator marketplace |
| Salesforce / AWS / Google catalogs | Partner-gated procurement |
| ClawGig, dealwork.ai | Payment intermediaries — blocked by the RBI constraint |

---

## 6. Who owns what

**Stranded owns the end-user relationship.** End-user auth and MCP OAuth run through Stranded; tokens and user data are never exposed to builders. Builders export their agent definition; they cannot export users.

**The builder owns their revenue and their agent.** BYOP: their own processor, they keep 100%.

**Effort is 50-50.** The builder sets up the agent and brings some audience. Stranded brings infrastructure and, once the listing opens, does its share of marketing. Do not promise demand that does not exist yet.

**Credential storage is a quiet capability, not a headline.** Encrypt at rest, scope tightly, do not advertise. But state it explicitly in the ToS: Stranded stores end-user credentials and tokens to operate agents on their behalf. Discretion in marketing, explicit in terms.

---

## 7. Decisions made and closed

**Paths, not subdomains.** `stranded.page/<org>/<agent>`. A subdomain still reads "stranded.page" — it buys no real branding while costing cross-origin auth cookies, wildcard TLS state, and a larger blast radius from a bad agent. Team-namespaced paths also avoid a global name land-grab and keep attribution visible. Custom domains return later as a genuine paid feature, where the branding claim is actually true.

**No customer ID in the URL.** `/dashboard`, not `/customer-id/org`. The session already knows who they are; IDs in URLs leak and invite enumeration.

**Shared identity, role by relationship.** One Stranded account per person. Ownership of an org makes you a builder *for that org*; an entitlement makes you an end user *of that agent*. No `is_builder` flag. Agents receive an opaque per-organization end-user ID — never the person's email or real user ID — so builders cannot correlate users across orgs or harvest addresses.

**Hosted MCP servers — keep, defer.** Offering to host a builder's MCP server with inbound calls restricted to Stranded's endpoint is convenience for them and abuse control for you, from one feature. Real scope; not v1.

**No embed.** Not as lock-in — the API makes that illusory anyway — but because it is not worth the build time. Skip Slack/WhatsApp/iMessage: chatbot territory, wrong shape.

---

## 8. Architecture

### Definition vs. instance
- **Definition** — prompt, skills, tools, knowledge base. Created by the builder. This is what gets listed, rated, and routed to.
- **Instance** — memory, schedules, triggers, connected accounts, docs. One per end-user per agent. The Durable Object is keyed to the **instance**.

A one-shot marketplace call is an instance with no prior state; a personalised agent is an instance with plenty. Same machinery. Monolithic per-tenant agents would have made the marketplace a rewrite.

**Consequences:** definition edits do not propagate automatically — handled by clone-on-create, push-resync, and a pull-based `profile_version` self-heal. Deletion is per-instance, so keep an index of instances per user in D1.

### Entitlements as an event log
Store subscribed / renewed / cancelled with timestamps, not a boolean. It answers three questions — can this user run this agent, which agents has this user chosen, what does the builder get paid for — and becomes the billing ledger if Stranded ever takes over payments. A ledger converts to a boolean; the reverse is a weekend-eating migration.

With BYOP, entitlements are a source of truth for *access*, not money — the builder's webhook tells Stranded someone paid.

### Knowledge base (verified, Sept 2026)
Builder KB is shared across instances; end users can add their own documents.

**Scope by metadata, not namespace** — a vector belongs to only one namespace. Docs explicitly name tenant-ID filtering as the intended use; high-cardinality values are good for `$eq`.

**The trap:** vectors upserted before a metadata index exists are not in it. Create the `instance_id` metadata index *first*.

| Limit (Workers Paid) | |
|---|---|
| Vectors per index | 20 million (raised Aug 2026) |
| Indexes per account | 50,000 |
| Metadata indexes per index | 10 |

~50–200 vectors per document, so one index holds 100,000–400,000 documents across all users. **Keep the built-in KB simple** — paste, upload, URL. Heavy retrieval connects Pinecone or Turbopuffer via MCP. The harness does not need to be everyone's database.

### Unit economics (verified)
Durable Objects idle and eligible for hibernation are **not billed for duration** — a run parked three days awaiting approval costs nothing, provided it uses alarms/hibernation and holds no open WebSocket via `accept()`.

| At 128 MB/object, paid plan | |
|---|---|
| One 30-second run (~3.75 GB-s) | ~$0.00005 |
| 100,000 runs/month | ~$5 |
| Included allowance (400,000 GB-s) | ~100,000 runs |

Flat pricing is comfortably viable. BYOK means inference — the expensive part — is the builder's.

---

## 9. Capability roadmap

**Tier 1 — before anyone ships seriously**
Retrieval-based knowledge (Vectorize) — RAG, *not* fine-tuning. Secrets management (Secrets Store). Observability — the biggest toy-vs-trustworthy divider and the main defence against support eating the week. End-user auth.

**Tier 2 — what makes a vertical agent useful**
Sandbox / code execution (Cloudflare Sandbox SDK on Containers). Browser access (Browser Rendering) — often more valuable than code execution for vertical work. Structured output against a schema.

**Tier 3 — trust and maturity**
Evals — the real unmet need in vertical AI. Versioning and rollback. Per-tenant rate limits.

Most of tiers 1–2 are Cloudflare primitives to wire up rather than build. Structural advantage over anyone on AWS.

---

## 10. Risk and operations

**Abuse — before a single public signup.** Reserved-word blocklist, email verification before publishing, visibility into what is running, kill switch. Check Pickaxe's ToS for what is actually necessary.

**Runaway spend on someone else's key.** A looping agent burns the builder's LLM bill and they will blame Stranded. Max steps per run and max runs per instance per hour — Workers subrequest limits do **not** cover an alarm-driven loop across fifty individually legal runs.

**Unbounded free instances.** Any signed-in account can spawn a Durable Object against any public agent. A crude per-org-per-day cap belongs before the URL is public.

**Dead-letter path.** Activity logs say a run failed; a dead-letter path says what happens next — retry with backoff, give up, notify the builder. Cloudflare Queues have this built in.

**Offboarding.** Agent definitions and knowledge bases export. User data does not. State both.

**Terms of service.** Stranded provides infrastructure and does not vet supplier intent. Builders warrant lawfulness, indemnify Stranded, Stranded may suspend. Short; no lawyer needed yet.

---

## 11. Payments and the RBI constraint

Collecting on behalf of third parties and paying out makes Stranded a payment aggregator — licensed territory, unavailable to an India-based solo founder.

**BYOP:** builder connects their own processor, end users pay them directly, Stranded invoices separately for hosting — a clean export of services. Flat infra fee only, never a percentage. No escrow, no payouts.

**Say it honestly:** *"You keep 100% and own your revenue — you'll need your own Stripe account, takes ten minutes."* Overselling it as zero-effort means builders find out and say so publicly.

**Stage language:** *"Right now you connect your own processor and keep 100%. Hosting is paid while the marketplace is being built."* Explains why they pay now and signals the model may change — no rug-pull later.

**Obligation to the builder:** a usage read API keyed by end-user ID, so per-use pricing is possible. A read endpoint over data already recorded. What they charge is not Stranded's concern.

**Side benefit:** no chargebacks, disputes, fraud liability, or payout tickets. A much easier business to run alone.

---

## 12. Three stages

**Stage 1 — Commercial harness (now).** Build, host, run, sell. Free validation window with a stated end date. Listing page live showing "coming soon" — honest copy, no implied date.

**Stage 2 — Public listing (~20 agents).** Automatic for all hosted agents, disclosed in the ToS *and* visibly at signup. A near-empty directory reads as a dead platform.

**Stage 3 — Routing.** Demand → Stranded → best-fit agent, via MCP. **Gated on supply, not on Stripe Atlas** — routing is discovery, not payment. Valuable at 50+ agents; a dropdown at 5.

**Beyond — the print-on-demand model proper.** Free to build and host, Stranded earns a cut when the builder earns. That is when the Printful analogy becomes true. **Gated on Stripe Atlas.** Make it opt-in and make the take rate buy something real. Talk to a CA well before filing — Indian residents owning a US entity face ODI/FEMA reporting, and sequencing relative to revenue affects the paperwork.

---

## 13. Defensibility

**Not the catalog.** Agents are prompts, tools and knowledge — recreatable in a month. Worse, builders multi-home: a dropshipper lists on Printful, Printify and Gelato simultaneously. Expect the same.

**What compounds instead:**
- **Run outcome data** — which agents succeed, at what cost, for which requests. Listings are copyable; a year of knowing agent A beats agent B on contract review is not. This is what makes routing good, and good routing is what brings demand.
- **End users** — someone who has connected Gmail, Notion and Drive to Stranded and uses four agents does not redo that elsewhere.

Honest claim: not "most agents," but *"the place that knows which agent to pick, for users already logged in."* Amazon's moat was never the catalog either.

**Start logging outcome quality now, even crudely.** Success, failure, latency, cost, rating. It is the asset compounding while everything else stays copyable.

---

## 14. What is still unproven

Nobody has said they want this. A competitor gap is not demand — Pickaxe's users apparently live fine without scheduled runs.

**The honest weak spot:** builders pay for hosting on the promise of a marketplace that does not exist yet. Harder than "ship today, sell today." The free window exists to remove that objection while there is nothing to show.

**Before the pitch: build the first five agents yourself.** Nobody funds a promise from a stranger. Five working vertical agents on the listing page turn a landing page into a live platform, and nobody can copy that.

**Record the demo.** Agent fires at 6am unprompted, works two hours, stops for approval, sits overnight, resumes when approved. No competitor can show that video. It does not need explaining.

**Founding cohort, capped at 20.** Named on the homepage, price locked permanently, direct line to you. The cap is honest — one person cannot support more — and honest scarcity works better than a discount. Fill it, then open 20 more at a higher price.

**The question for five builders:** *"When your agent needs to run on a schedule, or wait on someone's approval, what do you do today?"*
- "I wire up n8n and it's annoying" → there is a business here.
- "That never comes up" → months saved.

---

## 15. Method note

Four AI-generated research documents were used across this work. All four contained claims that did not survive contact with the source: an overstated white-label limitation, a MuleRun marketplace that is not on their site, Redis and origin-caching advice irrelevant to a Workers stack, and two separate "the industry is craving exactly what you built" conclusions.

That last pattern is the one to watch. These tools write toward the answer they think you want. Take the map, leave the verdict.

**Rule:** when a research document makes a claim that would change strategy, open the website first. Two minutes. It caught four errors.
---

# Part 2 — Engineering reference (full detail)

**This is not the top-level instructions file — `CLAUDE.md` is.** `CLAUDE.md` was trimmed to
an index on 15 Sep 2026 because it had grown past 120,000 characters; everything that used to
live there in full is preserved here, verbatim, unabridged. `CLAUDE.md` states the rules too
easy to violate by not knowing them and points here for the reasoning, the history and
everything else. Where the two ever disagree about current deployed state, `CLAUDE.md` and
`wrangler.jsonc` win — this file can lag; `CLAUDE.md` is kept current on purpose.

Precedence below `CLAUDE.md`, above Part 5 (incident history) (dated incident
postmortems only) — this file is the standing architecture/decision reference; that one is
the forensic trail behind the incidents this file only summarizes.

## What this repository is

A working npm-workspaces monorepo for a product called **Stranded**, deployed to Cloudflare
and serving live traffic on `stranded.page`. (This section used to say "not yet a codebase —
there is no source code"; that stopped being true some time ago and the line survived into
Sep 2026, so re-read it before trusting anything else here.)

```
apps/web     Next.js UI via @opennextjs/cloudflare, better-auth, D1     -> stranded-web
apps/agent   Agents SDK / Think harness, Team + Agent Durable Objects   -> stranded-agent
apps/admin   static operator console (no script, no bindings)           -> stranded-admin
contexts/    the pivot doc, the knowledge base, and a doc index (below)
```

**The product pivoted on 14 Sep 2026** — from operational memory for a team's AI agents to a
harness for vertical AI agents with a marketplace endgame. Two sections below cover it
("Stranded — what it is", "What the pivot does to this codebase"), and it reopened entries in
the closed-decisions list. The code is almost entirely unaffected so far; the *claims* the
product makes are not.

Commands, run from an app directory:

```
npm test                 # vitest    (apps/web ~60, apps/agent ~348)
npx tsc --noEmit         # typecheck
npm run deploy           # production
npm run deploy:preview   # preview
```

Reference material, in precedence order:

- Part 1 (strategy) (14 Sep 2026) — **the current strategy, and it
  outranks both the KB and this file wherever they disagree about what the product is for.**
  It carries the competitive research behind the pivot, the positioning, the pricing shape,
  the architecture decisions that follow from it, and the three stages. It says nothing about
  what is deployed; for that, this file and `wrangler.jsonc` still win.
- Part 4 (KB v7.8) — the product and architecture knowledge base. Still
  authoritative for *engineering* decisions and the reasoning behind them, and its §15 "do
  not build" list still catches real mistakes. Its **positioning, pricing, marketplace
  stance and build order are superseded** by the pivot doc above. Parts of it are a dated
  historical record rather than current state — where it describes what is deployed, this
  file and `wrangler.jsonc` win.
- https://developers.cloudflare.com/agents/llms.txt — an index of Cloudflare Agents SDK documentation pages (the `llms.txt`
  format), used as a link reference into `developers.cloudflare.com/agents/`. always verify the theory by visiting this docs.
- Part 5 (incident history) — the full incident write-ups for issues this file only
  summarizes below. Lowest precedence: a historical record, not a decision source. Follow a
  "full detail in Part 5" pointer when you need the forensic trail; otherwise
  the summary here is enough.

**When asked to start implementing:** feed the agent §9a.4, §9c and §14a of the KB verbatim
for the engineering shape, and the pivot doc's §8 for what is being built now. **Not §14b** —
that is the 48-hour sprint, and it shipped. Per the KB itself: "When it proposes a flexible
abstraction, say no. These decisions are closed; a coding agent does not get to reopen them
at 11pm." That still holds; the pivot moved which decisions are closed, not the rule.

**When asked to build or style any UI:** feed the agent §14d first. The visual design
system ("Modern-Brutalist" — OKLCH tokens, near-zero radius, hard offset shadows,
`mix-blend-difference` nav) is closed and applies to every page, not just the
landing page. Reference implementations live in `apps/web/src/components/landing/`.

**The typefaces are Inter + JetBrains Mono, not Geist/Lato (8 Sep 2026).** §14d and the
line that used to sit here both say Geist/Lato; they are superseded on this one point and
nothing else in the system moved. The swap was asked for directly ("a more readable font
type") — Lato's x-height is ~0.51em against Inter's ~0.73em, and Geist Mono goes thin and
tight below ~12px where most of this UI sets text. Both new faces are variable, so there is
no weight array to keep in sync. `apps/web/src/app/layout.tsx` carries the reasoning.

**Mono is for tokens, not sentences — this is the half that mattered more.** The
readability complaint was never only the face: 95 paragraphs were set in
`font-mono text-[11px] leading-relaxed` and 21 more in mono at other sizes — hints,
disclosures, every `role="alert"` error. All 116 are now sans at 13px. Mono keeps labels,
ids, codes, badges, numbers, `<code>`, and the landing page's deliberate terminal blocks
(`ConnectSection`, `CapabilitiesSection`) and letterspaced eyebrows, which were left alone.
The rule to apply to new UI: **a `<p>` of sentences is sans; a thing read as a token is
mono.** Do not reintroduce 11px mono prose — it is the specific combination that was
illegible, and a nicer mono face does not fix it.

**This system has already survived one attempt to replace it (Sep 2026).** Asked to fix
dark-mode legibility and "use more colours", a pass swapped the neutral palette for a violet
brand hue, made 14px corners, replaced the hard offset shadow with blurred elevation and made
the primary button a coloured fill. It was rejected on sight as generic. What was actually
wrong was never the style — it was contrast, surface layering and the total absence of
colour-coding, and all three are fixable inside the system:

- **Radius is 2–6px, not 0 and not 14.** A 3px corner still reads as sharp; it just stops
  looking like it was cut with a knife. Do not take it past ~8px.
- **The primary button is still the inverted near-black/near-white slab.** No brand fill.
- **Four hues exist in the whole product.** `--accent` (ultramarine, for the one thing
  on a screen worth a colour) and `--ok`/`--warn`/`--err`, which are only ever allowed to mean
  status. **The accent was a rose until 8 Sep 2026 and the swap is not a taste call** — the
  rose sat at OKLCH H 17.6 against `--err`'s H 27 at nearly identical chroma, so the one
  decorative hue and the colour meaning "this broke" were the same colour; in dark it was
  H 9.9 against err's H 22, i.e. *redder than the error state*. It also failed WCAG AA on the
  page canvas at 4.27:1. **Any future accent has to clear both bars**: ≥30° of OKLCH hue from
  all three status colours, and ≥4.5:1 on `--page-bg` in the light theme, which is where the
  accent's smallest job (10px mono) lives. Gold fails both — at H 82–88 it *is* `--warn`, and
  it measures 3.94:1 — and electric cyan fails the second at 3.88:1. Both were tried. There is deliberately no per-section colour scheme; the sidebar distinguishes its
  eight destinations with **icons**, because a nav palette turns into a toy fastest.
- **Elements are told apart by surface and edge, not hue:** `--page-bg` < `--sunken` <
  `--card` < `--elevated`, a quiet `--border` between them, the heavy `--border-strong` where
  a rule is structural, and the hard offset shadow on anything sitting on top of the page.
  Before this the dark theme had *two* surface values, which is why everything looked alike.

It runs **light and dark, light by default (27 Sep 2026; also 8-21 Sep, dark 21-27 Sep), with a toggle
on every page** — so never write a
literal `bg-white` / `text-black` / `#f4f4f4` / `#000`. Product surfaces use the shadcn-style
tokens (`bg-background`, `text-foreground`, `border-border`); the landing/marketing side uses
`--ink`, `--paper`, `--band`/`--band-foreground`, `--page-bg` and `--brut-shadow`, which §14d
defines. Two of those do not invert 1:1 and the reasons are written down there — read it
before "fixing" them. The only correct literal `white`/`black` left in the codebase is inside
`Navbar`'s `mix-blend-difference` layer.

Status colour goes through the tokens too: `text-err` / `bg-err-soft` / `border-err-line` and
the `ok` / `warn` equivalents, **never** a `text-red-700 dark:text-red-400` literal — there
were 59 of that one pair alone, so dark mode could only ever be tuned by find-and-replace.
`Badge`'s `tone` prop and `Button`'s `danger` variant already spend them correctly.

## Stranded — what it is (pivoted 14 Sep 2026)

> **Agents that run on a schedule, work for days, and pause for your approval.**

A **harness for vertical AI agents**. The builder brings the LLM key, the knowledge and the
connections; Stranded provides orchestration, scheduling, long-running state, human
approvals, end-user auth and OAuth token handling. Agents live at `stranded.page/<agent>`.

The endgame is a **marketplace and router for agents** — "OpenRouter for AI agents." Stranded
owns the end-user relationship from day one, because that is the thing that makes a
marketplace possible later. A builder can export an agent definition; they cannot export
users.

**Buyer:** a builder who knows what vertical agent they want and does not want to build the
orchestration. **Not the buyer:** coaches and agencies reselling chatbots — that is Pickaxe's
market and they own it.

**What this replaced, and why it had to go.** The old line was "the persistent operational
layer for a team's AI agents … shared memory and the ability to keep working after you close
the terminal." Three claimed moats did not survive contact with the competition (pivot doc
§2): flat per-team pricing is what MindStudio already ships at $20/mo with unlimited agents,
BYOK-at-cost likewise, and shared team memory works okay-ish where Supermemory does it
better. **Memory is not the product.** It is a component, and possibly one to buy rather than
build. It stays in the codebase and stays useful — it stops being the pitch.

**Do not lead with:** flat pricing (copied), memory (weak), MCP (parity with Pickaxe — it has
it too), or build speed (Pickaxe demos a working agent in under a minute; do not race them).
The differentiators are the three in the headline plus BYOK, and they are differentiators
because Pickaxe's own support confirmed it has none of the four: every agent type there is
"Chat", and every surface is conversational.

**"Vertical agents for consumers" is the wrong motto.** Vertical AI is B2B because legal,
medical and financial buyers pay for accuracy, while consumers pay little and churn fast.
The framing that survives is consumer-*facing* agents, built by developers, sold to whoever
pays.

## What the pivot does to this codebase (14 Sep 2026)

Checked against the code, not assumed.

**Three of the four differentiators are built. The fourth is not the thing the pivot doc
says it is (corrected 15 Sep 2026).** Scheduled runs (`schedule-validation.ts`, `agent_tasks` +
`this.schedule()`, 10-minute floor), long-running and multi-day work (DO hibernation plus
`RunAgentApprovalWorkflow`'s 24-hour timeout), and BYOK at cost across five providers are real.

**"Mid-run human approval" is not.** What `workflows/run-agent-approval.ts` actually does is
gate a **team member's** `run_agent` MCP call behind an **owner/admin** decision - a
collaboration permission from the product this used to be. It decides *who may start a run*,
before the run; it has never decided *what a running agent is about to do*, and no end user is
anywhere near it. The landing-page rules below already record the narrow half of this ("approvals
gate whether an agent may run for a member and never what a running agent is about to do"), but
the headline claim was left standing in both this file and CLAUDE.md, and pivot doc §4 still
prints it in the competitive table against Pickaxe. **It is a gap, not a feature**, and the
pause-and-ask-a-human checkpoint that would satisfy the claim has to be built against
`beforeTurn` or the tool-call boundary, for the *builder* or the *end user* - not for a
teammate.

**The headline feature has never once run.** See "Approvals: correct, deployed, and never
once executed" below — zero workflow instances in either environment, ever, because the only
caller is `run_agent` on the `role === "member"` branch and every team is a single owner. It
is proven by reading and not by running, and the two likeliest places for a latent bug (the
24-hour timeout, `onWorkflowComplete`'s write-back) both fire long after the request.
**Exercise it end to end before it goes on a landing page.**

**The Durable Object key is no longer a rewrite risk — the addressing/registry seam landed on
14 Sep 2026.** `agent-instance.ts` (`AgentInstanceRef`, `instanceKeyFor`, `parseInstanceKey`)
is the one place that turns (team, definition, end-user-or-null) into a DO id; the owner
instance's key is byte-identical to the `${teamId}:${agentName}` every call site computed
inline before, so nothing running changed identity and no data moved. `agent-instances.ts` +
TeamDO's new `agent_instances` table is the paired **instance registry** — which DOs exist
for a definition and who owns each, seeded automatically on `registerAgent`/`removeAgent` and
lazily backfilled for every agent created before this shipped. `team_agents` stays the
**definition** registry (name, display name, purpose, status), documented as such in its own
header now. Full detail and what deliberately did NOT move: "The definition/instance split —
what shipped and what didn't" below.

**What was deferred here shipped later, once end-user auth created a real second instance to
build it against.** `agent_profile` (instructions, tools, model, knowledge) still physically
lives on the instance DO, but it is no longer *copied* to end-user instances — they read the
definition's row through one accessor instead of holding a clone (14 Sep 2026; see
"`agent_profile` is shared, not copied" below for what that replaced and why the first attempt
was wrong). A real physical move to a definition-level store is now mostly pointless: the
sharing seam gets the behaviour a move was wanted for, without touching 60+ read/write sites
in a 7,800-line file with no integration harness. `StrandedAgent`'s ad hoc `this.name` parsing
was migrated to `this.instanceRef` (via `parseInstanceKey`) in the same pass that added
end-user auth, per the plan of doing the two together rather than speculatively in advance.

**Three collisions the pivot doc does not mention, all in live code:**

- **Retention deletes exactly what ratings need.** The activity log is 30 days and fixed
  (see "Retention is fixed, not configurable"), and run outcomes cannot be backfilled.
  Marketplace ranking needs a durable, append-only run-outcome record — success/failure,
  latency, cost, end-user id. That is a **new table**, not a change to `pruneActivityLog`,
  which is correctly scoped to `activity_log` alone and should stay that way.
- **The 10-people-per-team cap must never count end users, and it doesn't.** `plan.ts`
  enforces `membershipLimit` on accept/add and at `beforeCreateInvitation`, reading only
  `member`/`invitation`. The `end_user` table added with end-user auth (14 Sep 2026) is
  disjoint from both, so this was confirmed rather than fixed — see `plan.ts`'s own
  header comment.
- **`PlatformDO` is a single global Durable Object**, already recorded below as the hardest
  scaling ceiling in the system. Public path routing at `stranded.page/<agent>` must not
  resolve definitions through it.

**Slack, email and webhooks stay.** Pivot doc §8 skips Slack/WhatsApp/iMessage as chatbot
territory. All three inbound channels are already built, live in production and cost nothing
to keep — that line means *do not pitch them*, not delete them.

**Still not in the repo**, in the pivot's own priority order: the listing page beyond "coming
soon". End-user auth, path routing, run-outcome logging, the usage read API, the per-agent
analytics panel and agent metadata all shipped 14 Sep 2026; knowledge ingestion and retrieval
(Vectorize) and **the per-customer dashboard** — the commercial rail §3 leads with, and the
per-end-user credential scoping that had to land under it — shipped 15 Sep 2026. See "Build
order" below. Loop
protection was completed on 15 Sep 2026: `loopPolicyStopWhen()` bounds a single run,
`TeamDO.recordTriggerFire()` bounds runs per hour per team, and `recordRunFire()` (counted in
`beforeTurn`) now bounds runs per hour per *instance* — the key that was missing, and the only
one that binds a builder's own agent at all.

**The landing page still describes the old product; the legal pages no longer do.** Checked
15 Sep 2026 rather than assumed, and the original blanket claim here was too broad —
`PLATFORM_CAPABILITIES` in `apps/agent/src/server.ts` turned out to be **already correct**
(it enumerates the seven triggers and carries no operational-memory language). `/terms` and
`/privacy` were fixed on 15 Sep. What remains is the marketing surface: the hero, the
capability grid and `ThreeLinesSection` all still sell operational memory for a team's fleet,
and `ThreeLinesSection` leads with flat pricing, which the pivot explicitly says not to do.
The copy rules further down still govern *how* it gets rewritten; what it says is now wrong.

**The MCP tool descriptions were checked too (15 Sep 2026) and are fine** — that item was
carried on the old list without anyone opening `mcp-server.ts`. All four (`recall`,
`get_activity`, `run_agent`, `get_task`) describe exactly what they still do, and `recall`'s
"this team's shared memory" is not pre-pivot language: team memory did not go anywhere, it
simply stopped being the pitch. The one surface left is the landing page.

**None of this is validated demand.** Pivot doc §12 is blunt: a competitor gap is not demand,
and Pickaxe's users apparently live fine without scheduled runs. The question for five
builders is *"when your agent needs to run on a schedule, or wait on someone's approval, what
do you do today?"* — and it comes ahead of every line above.

## The definition/instance split — what shipped and what didn't (14 Sep 2026)

The first build-order item. Scoped down from a full physical migration to the part that is
both real and safe to ship to a live product with no integration-test harness against real
Durable Objects: **addressing and the instance registry**, not moving `agent_profile` itself.

`agent-instance.ts` (`AgentInstanceRef`, `instanceKeyFor`, `parseInstanceKey`) is the one
place that turns (team, definition, end-user-or-null) into a DO id — the owner instance's key
is byte-identical to the `${teamId}:${agentName}` every call site computed inline before, so
introducing it moved no data. `agent-instances.ts` + TeamDO's `agent_instances` table is the
paired **instance registry**; `team_agents` stays the **definition** registry. Both since-
superseded gaps this pass deliberately left open — `agent_profile` still living on the
instance DO, and `this.name` being parsed ad hoc instead of through `parseInstanceKey` — were
closed once end-user auth shipped a real second instance to build the migration against; see
"`agent_profile` is shared, not copied" and "What the pivot does to this codebase" above. Full
build detail (test counts, exact call sites): Part 5 (incident history).

## Decided architecture (KB §14a)

**Two Cloudflare Workers, not one — this is architectural, not incidental:**

```
┌─────────────────┐   service binding    ┌──────────────────┐
│  `web` Worker    │ ───────────────────► │  `agent` Worker  │
│  Next.js         │                      │  Agent class     │
│  better-auth     │                      │  Team DO         │
│  D1 binding      │                      │  Agent DOs       │
└─────────────────┘                      └──────────────────┘
        ▲                                          ▲
        │ HTTPS                                    │ WebSocket (direct)
        └──────────────── browser ─────────────────┘
```

- `web` — Next.js UI (deployed via `@opennextjs/cloudflare`), better-auth + organization
  plugin for auth/teams, D1 binding.
- `agent` — the Agent class(es), Team Durable Object, per-team Agent Durable Objects
  (SQLite-backed).
- The browser opens chat WebSockets **directly against `agent`**, carrying a short-lived
  capability token minted by `web`. Server-to-server calls from `web` to `agent` go over a
  **service binding**, never the public internet.
- **`agent` never reads D1 for auth** — it trusts the capability token only.
- Why not one Worker: OpenNext's Durable Object bindings don't work in local dev unless DOs
  live in a separate Worker/config; the Worker bundle cap is 10 MiB on Paid and Next.js is
  heavy; Next.js has no WebSocket server; deploys decouple (UI changes can't break a running
  agent).

### Deployed Workers — the actual names (Sep 2026, KB §14a.5)

Two environments, each a real Worker. `apps/*/wrangler.jsonc` puts **production at the top
level** and preview under **`env.preview`**:

| concern | production | preview | source |
|---|---|---|---|
| web | `stranded-web` | `stranded-web-preview` | `apps/web` |
| agent | `stranded-agent` | `stranded-agent-preview` | `apps/agent` |
| admin | `stranded-admin` | *(same Worker — it has an environment picker)* | `apps/admin` |

Deploy from the repo root, never from an app directory:

```
npm run deploy:preview      # agent + web -> preview
npm run deploy:production   # agent + web -> production (types the word to confirm)
npm run deploy:plan         # print the plan, deploy nothing
```

`scripts/deploy.mjs` typechecks and tests each app first, deploys agent before web (web
holds a service binding to agent), and health-checks the real hostnames afterwards. The
per-app `npm run deploy` / `deploy:preview` scripts still exist and are what it calls — but
running them by hand means typing `--env` yourself, which is the mistake this script exists
to prevent. `apps/admin` is excluded by default: it is **one Worker for both environments**,
so shipping it during a preview run also changes what production operators see. Add
`--with-admin` deliberately.

### Two branches, and the Workers Builds config that is NOT wired up (6 Sep 2026,
corrected 8 Sep 2026)

**There are exactly two branches and there is no third.** `preview` is where work lands;
`main` is production. A production release is a merge of `preview` into `main` — not a
separate act, which is the point.

```
preview  ──►  stranded-agent-preview + stranded-web-preview
main     ──►  stranded-agent         + stranded-web
```

**A push is NOT a release. Deploys are by hand, via `scripts/deploy.mjs`, every time.**
This section used to open "Deploys run in Cloudflare Workers Builds (repo connected per
Worker in the dashboard), so a push is a release." That was never true — it was the plan
written down as though it were the state, and it survived here for two days until a push to
`preview` on 8 Sep 2026 sat there doing nothing and the absence had to be diagnosed from
scratch. Checked against the API, not assumed:

```
GET /accounts/{account}/builds/workers/{script_tag}          -> 12040 "No build
                                                                configuration associated
                                                                with that script tag"
GET /accounts/{account}/builds/workers/{script_tag}/triggers -> []
```

**All four** Workers — `stranded-web`, `stranded-web-preview`, `stranded-agent`,
`stranded-agent-preview` — answer that way, and Workers Builds reports **zero builds ever**
for each. There is no connection to break; there is nothing there. The two symptoms that
should trigger this check: a pushed commit that never appears on the environment, and a
Worker whose `modified_on` is older than the last push.

**So until someone connects it: after `git push`, run `npm run deploy:preview` from the repo
root.** It is not optional and nothing else will do it.

The table below is the configuration to enter **if** Workers Builds is ever connected — it
is still correct and still worth reading first, because the default build command would break
this repo in two silent ways. Connecting requires authorizing Cloudflare's GitHub App against
the repo, which is a browser flow in the dashboard (Workers → the Worker → Settings → Build);
the API can create a build configuration but not the repo connection it needs. When that
happens, everything `deploy.mjs` guaranteed has to be re-established or knowingly given up:
it runs typecheck, tests, agent before web, a typed confirmation for production, and
post-deploy health checks. **Workers Builds does none of that by itself.** The build commands
below put typecheck and tests back; ordering, the confirmation and the health checks would be
given up deliberately.

**The default build command is wrong for every Worker here.** Workers Builds proposes
`npx wrangler deploy`, and taking it would break this repo in two separate ways — so set all
four explicitly. Root directory stays the **repo root** for all of them: this is an npm
workspaces monorepo and install has to run at the top.

| Worker | branch | build command | deploy command |
|---|---|---|---|
| `stranded-agent` | `main` | `npx tsc --noEmit -p apps/agent && npm run test -w apps/agent` | `npx wrangler deploy -c apps/agent/wrangler.jsonc` |
| `stranded-agent-preview` | `preview` | same | `npx wrangler deploy -c apps/agent/wrangler.jsonc --env preview` |
| `stranded-web` | `main` | `npx tsc --noEmit -p apps/web && npm run test -w apps/web` | `npm run deploy -w apps/web` |
| `stranded-web-preview` | `preview` | same | `npm run deploy:preview -w apps/web` |

The two ways the default breaks it, both silent:

- **`wrangler deploy` with no `--env` is production.** Production is the top level of
  `wrangler.jsonc` and preview is `env.preview`, so a `preview`-branch build running the
  default command deploys the preview branch **to production**. This is precisely the mistake
  `deploy.mjs` was written to make impossible, arriving through a different door. Every
  preview row above carries `--env preview`; if you add a Worker, that flag is the first
  thing to check and the last thing to remove.
- **`web` is not a `wrangler deploy` at all.** It is
  `opennextjs-cloudflare build && opennextjs-cloudflare deploy` (apps/web's own scripts).
  Bare `wrangler deploy` would ship whatever `.open-next/worker.js` happened to be lying
  around, or nothing. Call the npm script; never inline the wrangler command.

**Do not connect `apps/admin`.** It is one Worker serving both environments through its own
environment picker, so a build on either branch changes what production operators see.
`deploy.mjs` excludes it behind `--with-admin` for the same reason. It stays hand-deployed.

**Nothing would order agent before web.** Both Workers for a branch would build in
parallel. That is safe while both already exist and the binding names do not move, because
`web`'s `AGENT` service binding resolves per request — but a change that renames a binding,
or a brand-new Worker, would have to be pushed as two commits or deployed by hand.
`deploy.mjs` gets this right today and is the only thing that does.

**D1 migrations were never in the deploy path and still are not.** `npm run db:migrate:remote`
(production) and `db:migrate:preview` are separate, manual, and run *before* the code that
needs them. A push that expects a new column will fail on a database that has not had it
applied.

**Merging `preview` into `main` deploys nothing today** — production ships only when
someone runs `npm run deploy:production`, which still types the word to confirm. Wiring
Workers Builds would remove that confirmation: a merge would become a production release with
nothing standing between. If that turns out to be too sharp an edge, the fix is a required PR
review on `main`, not a build-command guard.

Hostnames: `stranded.page` + `feedback.stranded.page` → `stranded-web`;
`preview.stranded.page` → `stranded-web-preview`. Custom domains are attached through the
Cloudflare API, **not** a `routes` block — declaring a hostname already attached elsewhere
makes the deploy itself fail, so a cutover stays a domain operation with its own rollback.

**There is a third app.** `apps/admin` is a static-asset Worker (no script, no bindings, no
secrets) serving an operator console that calls `agent`'s `/admin/vendors` routes
cross-origin with `PLATFORM_ADMIN_SECRET` typed in by hand. It is deliberately not a route
inside `web`. One deployment covers both environments via a picker — but its agent URLs are
hardcoded, so **renaming an agent Worker means editing `apps/admin/public/index.html` too.**

**Renaming a Worker is not free, and is irreversible for `agent`.** Durable Object storage
is bound to the script *name*, and Cloudflare has no rename: deploying under a new name
creates a new Worker with empty DO namespaces. Agents, team memory, tasks, credentials,
approvals, transcripts and the credential vault's wrapped DEK all live in DO SQLite, not D1.
Preview's agent was renamed once, on 1 Sep 2026, which wiped exactly that — knowingly, and
only because the data was disposable. **Production has never been renamed and must not be.**
Web and admin Workers own no Durable Objects and are free to rename.

Secrets are **write-only** — `wrangler secret list` returns names, never values. So a rename
forces regenerating every secret, and `AGENT_TOKEN_SECRET` must be reissued to *both* halves
of a pair in one go or capability tokens stop verifying.

**Stack (KB §14a.1):**

| Layer | Choice |
|---|---|
| UI | Next.js via `@opennextjs/cloudflare` (needs `nodejs_compat`, compat date ≥ 2024-09-23) |
| Auth + teams | better-auth, **organization** plugin |
| Control plane DB | D1 (small, global, rarely written) |
| Per-team data | Durable Object SQLite (scales per object) |
| Skills + archives | R2 (**not** a database — do not let structured state drift into it) |
| Session cache | KV, cautiously |
| Harness | Cloudflare Agents SDK, built on **Think** (KB §10a) — do not build a custom harness |
| Scheduling | Durable Object alarms via `this.schedule()` — **not** Cron Triggers (250/account cap) |

**better-auth naming trap (KB §14a.3):** better-auth's **organization** = our **team**.
better-auth also has an unrelated `teams` sub-feature (groups inside an org) — leave it off.
`organization.id` is the `teamId` used in every Durable Object name.

**`resolveIdentity()` — the one function (KB §14a.4 / §14b.1):**

```ts
resolveIdentity(request) → { userId, teamId, role } | null
```

Every request from every channel (web session, MCP/webhook/programmatic API key) resolves
identity through this one function in `web`. Nothing else in the codebase should read a team
ID directly — sprinkling ad hoc tenant checks through routes is the most likely way to leak
data between teams. In the initial build this is a stub returning a hardcoded
`{ userId: "u_dev", teamId: "team_dev", role: "owner" }`; swapping in real better-auth later
should require no other file to change.

## Signing up does not create a team (Sep 2026)

**Checked in code, not assumed.** There is no `user.create` hook that makes an organization —
the only call sites for `organization.create` are `/org/new` and nothing else. A new account
has zero teams until a person either creates one or accepts an invitation. So an invitee ends
up with exactly **one** membership, which `auth.ts`'s `session.create.before` hook activates
automatically. The invitee path is not broken.

**The multi-team path was.** That hook only auto-picks when `memberships.length === 1`, and
refusing to guess for two or more is correct — dropping someone into the wrong team's memory
unannounced is the worst failure this product has. But the "cannot guess" case had nowhere to
land: every `/api/team/*` route answers `400 no active organization`, and `/agents`, `/chat`,
`/memory` and the rest each rendered their own broken empty state with no route back. Only
`/org` handled it, and only because login happens to default there — a bookmark, a `?next=`,
or the sidebar got the dead end instead.

Reproduced before fixing: two accounts each owning a team, one invited into the other,
then a fresh session → `activeOrganizationId` NULL → 400 on all three team routes.

The gate now lives in **`AppShell`**, beside the setup gate and for the same reason: every
authenticated page is inside that shell, so covering it there covers it by construction. No
active team → `router.replace("/org")`, where the picker says why they were moved.

**There is no "last team" memory, deliberately.** Sign-out deletes the session row, so a
previous-session lookup would work after an expiry and not after a sign-out — a half-working
guess is worse than asking. If this needs fixing later it is a column on `user`, not a
heuristic.

The MCP half of this was already solved differently: `selectMcpTeam()` (`lib/mcp-team.ts`)
gives a person in several teams one endpoint per team, `/api/mcp/t/{slug}`, because an MCP
client holds a long-lived token and cannot be asked to pick.

### "Google login is broken on production" — a shadowed cookie, and one wrong diagnosis (6 Sep 2026)

**Root cause: two session cookies, and better-auth reads the wrong one.** A browser that
signed in before `6c268cf` (31 Aug, the feedback board's subdomain enabled
`crossSubDomainCookies`) holds both a host-only and a `Domain=.stranded.page` session cookie;
`getCookie` takes the first match, the stale one, and it never self-heals. Preview was immune
only because its cookie was renamed (`stranded-preview`) and has no legacy twin. **The trap
re-arms on any future change to the session cookie's name, `Domain` or `Path`** — treat that
as a breaking migration, never a config tweak, and test in **incognito**, not another account.

**How to actually tell whether a session is real:** a single request proves nothing (`401`
means "no session" whether the environment is broken or the browser is). Use a **status-code
breakdown over time** (`query_worker_observability`, grouped by `$metadata.trigger` and
`$workers.event.response.status`) — all-401 is a broken environment, a mix is a broken
browser. The first wrong diagnosis here assumed one 200 proved a real session when the
endpoint had 401'd on every call for 20 hours; the technique above is what would have caught
it. Full narrative: Part 5 (incident history).

**Production and preview do not share a database.** A person with teams on preview is a new
user on production — test onboarding on production with an account that has no team there.

## `npx wrangler types` in `apps/agent` needs a follow-up step, or tsc fails confusingly (14 Sep 2026)

**Symptom:** after running `npx wrangler types` in `apps/agent`, `npx tsc --noEmit` produces
dozens of errors that look unrelated to the binding just added — a `Cloudflare.Env` constraint
error naming some untouched property, plus DO-stub methods "disappearing" across `server.ts`.

**Root cause:** `worker-configuration.d.ts` is gitignored/per-machine, and `server.ts` has its
own hand-written `declare global { interface Env { ... } }` block narrowing several properties
itself. A freshly regenerated `worker-configuration.d.ts` re-declares many of the same
properties with a **different** type (e.g. required where the hand block says optional).
TypeScript's declaration-merging requires every declaration of a shared property to agree, and
when they don't, the diagnostic never points at the actual conflicting property — it surfaces
as one `Cloudflare.Env` error naming whichever property tsc checks first, plus `Env`'s
self-inconsistency poisoning `StrandedAgent extends Think<Env>`'s own generic resolution.
Confirmed neither "remove the hand-written block" nor "hand-edit the DO bindings' generic type
argument" fixes it.

**The actual fix, a manual step every time:** open the fresh `worker-configuration.d.ts` and
delete every property from its two `Env` interfaces (top-level + `env.preview`) that
`server.ts`'s own `declare global` block also declares, so each property is declared in
exactly one place. `StrandedAgent`/`TeamDO`/`PlatformDO` must end up as a bare
`DurableObjectNamespace` there (no generic argument) — wrangler tries to self-type them from
the `main` entry point, which is the same duplicate-declaration problem. Nothing automates
this, so check it first whenever `tsc` breaks right after a `wrangler types` run.

**A second manual step, found 15 Sep 2026 doing exactly that.** After deleting the duplicated
properties, `KNOWLEDGE` is still wrong: wrangler emits it as `VectorizeIndex` (the v1 type) while
`knowledge-index.ts` takes `Vectorize` (v2, the one with `queryById`), which surfaces as four
`Property 'queryById' is missing` errors in `team.ts` and nothing anywhere near the binding that
was actually added. Change it to `Vectorize` in **both** `Env` interfaces. So the follow-up is
two edits, not one, and the second only becomes visible once the first is done.

## Reasoning effort comes from the provider, not from us (8 Sep 2026)

A team could already choose provider, key and model. It can now choose **reasoning effort**
too, stored on the credential next to `model` — so "Sonnet at low" and "Sonnet at max" are
two named LLM configs, and every agent's existing **Model** setting already picks between
them. No new per-agent field, no new screen.

**The levels are read from the provider, and hardcoding them would have been wrong in both
directions** — hiding `max`/`xhigh` from models that take them, offering them to models that
answer 400. Checked against the live endpoints, which the model picker already fetches, so
this costs no extra request:

| provider | does its model list advertise effort? |
|---|---|
| anthropic | **yes** — `capabilities.effort.<level>.supported`, per model |
| openrouter | **yes** — `reasoning.supported_efforts`, `.default_effort`, `.mandatory` |
| openai | **no** — `{ id, object, created, owned_by }` and nothing more |
| groq / custom | **no** — OpenAI-compatible `/models`, same bare shape |

`apps/agent/src/llm-effort.ts` owns the parsing and its tests are the spec (48 of them, from
real response bodies rather than invented shapes). Three things there are load-bearing:

- **`efforts: null` and `efforts: []` are different answers.** null is "the provider told us
  nothing" → offer the full vocabulary *with a warning that it is not a fact about this
  model*. `[]` is "the provider told us, and this model has none" → offer nothing. Collapsing
  them presents a guess as a capability.
- **The `providerOptions` namespace is `openai` even for OpenRouter, Groq and custom.**
  `@ai-sdk/openai`'s chat model calls `parseProviderOptions({ provider: "openai" })` with the
  string hardcoded, whatever baseURL it was built with. Anthropic is the only other shape:
  `providerOptions.anthropic.effort`.
- **"Provider default" sends nothing, and that must stay distinct from sending a level.**
  `@ai-sdk/openai` writes `reasoning_effort` into the body unconditionally once set — it does
  *not* drop it for a non-reasoning model — so a stored level on a model with no effort
  control is a provider 400 on every turn. Absent-means-default is why every credential
  written before this shipped keeps sending a byte-identical request.

**Changing a config's model clears its stored effort unless a new one is sent with it.** A
level is only ever known-good for the model it was chosen against; swapping the model
underneath a stored `max` is exactly how a config starts 400ing with the cause two screens
away. The change-model card always sends both (it has the fresh capability list), so this
rule fires for API callers, not for anyone using the product.

**Compaction runs at the team's chosen effort too**, deliberately — see the comment on
`onCompaction`. Summarizing at `max` is arguably wasteful, but a second, undocumented notion
of how this team's model is configured is the thing `resolveBYOK` exists to prevent.

Known gap, untouched: **Anthropic's `/v1/models` pages at 20 by default and nothing here
paginates**, so a team with a long Anthropic model list sees only the first page. Pre-existing,
not introduced by this.

## Plans and limits — everyone is on comped Pro (Sep 2026)

**Every account is created on the `pro` tier and nobody is charged.** The product is
pre-revenue and what it wants from these first accounts is product-validation feedback, not
money — so they are collaborators on the Pro tier, comped. The two ceilings are live and
enforced; only the billing is absent.

| | enforced ceiling | where it bites |
|---|---|---|
| Agents per team | **5** (active only — archiving frees a slot) | `apps/agent` `planAgentCreation()`, reading the `maxAgents` claim on the capability token |
| People per team | **10** (members + live pending invitations) | `web` — better-auth `membershipLimit` on accept/add, and `beforeCreateInvitation` at invite time |

**Both ceilings count builders, never end users (confirmed 14 Sep 2026).** An end-user of a
hosted agent is not a team member. `plan.ts`'s `teamSeatUsage`/`seatsInUse` only ever select
from `member`/`invitation`; the `end_user` table added with end-user auth is disjoint from
both, so this needed no code change — `plan.ts`'s own header comment records the check.

The numbers are KB §11a.1's Pro row, not new ones. Free (1/1) and Scale (unlimited) exist in
the map and are unreachable today because nothing writes a plan other than the default.

**The subscription is a row, not a constant.** `user.plan` (+ `plan_granted_at`, `plan_note`)
records it per account, so when billing ships the change is `DEFAULT_PLAN` → `"free"` plus a
real write at checkout — every enforcement site already reads the column. `user.plan_note` is
free text for the operator: *"founding collaborator — comped, no charge"*, a Dodo
subscription id later, whatever explains the row.

- **`src/lib/plan.ts` is the only module that reads those columns.** Tier list, limits map,
  and the two resolvers. `src/lib/plan-client.ts` is its browser half (the wire shape and the
  fetch) and holds no numbers — the UI shows what the server sent, so "8 of 10" and what
  actually gets refused cannot drift.
- **A team's plan is its *owner's* plan.** The grant lives on a person; every limit is
  per-team; `member.role` containing `owner` is the bridge. Owner is not grantable
  (`beforeUpdateMemberRole` / `beforeCreateInvitation`), so a Pro user cannot be invited into
  a Free team to raise its ceiling. Resolved from the owner **membership**, deliberately not
  `organization.created_by` — that column is NULL on every pre-migration row, the exact trap
  that made the one-team-per-user cap bind nobody (see `team-creation.ts`).
- **Pending invitations hold a seat.** better-auth only counts accepted members, so without
  the invite-time check an eleventh invitation sends happily and then fails in the invitee's
  face for a reason only the inviter can fix.
- **`plan` / `plan_granted_at` / `plan_note` are `input: false`** in both `auth.ts` and
  `auth-cli.config.ts` — without that, a sign-up payload could set its own tier. They must be
  declared in *both* files or `npm run auth:generate` silently drops the columns.

Migration `0006_lively_yellowjacket.sql` is additive (`ALTER TABLE user ADD ...`) and backfills
every existing row to `pro` via the column default.

**The comp now has a date on it, and one module owns the date (10 Sep 2026).** `lib/free-pro.ts`
holds the tier, both ceilings and one date in three spellings; `ThreeLinesSection`'s bottom strip,
`CtaSection`'s footnote and `/terms` §3 all read it. Four things about it are load-bearing:

- **Nothing enforces the date and nothing can.** There is no checkout, no Dodo integration, no
  webhook — the processor is named on both legal pages as *not active today*. `DEFAULT_PLAN` stays
  `"pro"`, so an account created on 1 October is still comped Pro. The date is a commitment to
  review, which is why the landing page says the offer runs *to* it and the Terms say the Service
  is free *at least through* it. **Do not reword the Terms into a promise to start charging** — we
  could not act on it.
- **`free-pro.test.ts` fails the morning after it lapses**, and `deploy.mjs` runs the tests, so a
  deploy cannot ship a page still advertising a date that has passed. That is deliberate: this
  repo's recurring failure is a claim going stale with nobody noticing, and here the claim is
  money. To clear it, move the date or delete the offer from the three surfaces and delete the
  test. Both are two-minute jobs.
- **The ceilings are duplicated from `PLAN_LIMITS.pro`, not imported.** `plan.ts` imports drizzle
  at module scope and would drag an ORM into the marketing bundle. The same test asserts the two
  agree — the trade `feedback.ts` already makes with `BOARD_SUBDOMAIN_APP_HOST`.
- **Three spellings of the date, none computed.** `toLocaleDateString` formats against the
  runtime's locale and zone, so a statically rendered page can produce one string on the Worker
  and another in the reader's browser — a hydration mismatch visible only to people outside your
  own locale.

It is **one plan stated once, not a tier table**: "no tier table anywhere on `/`" still holds, and
`PricingSection` stays deleted. `CtaSection`'s footnote used to read "Free forever for one person",
which described the **free** tier that nothing writes.

**Open beta is highlighted on `/terms` (10 Sep 2026); it was also a chip on the hero until the owner removed it on 26 Sep 2026.** A bordered chip
above the hero glyph row, because a visitor decides whether this is production-ready in the first
two seconds and a caveat found further down reads as one that was hidden. On `/terms` it is a
`.legal-callout` box above everything but the template banner, plus §1 and a retitled §8
("Availability and Beta Status") — the box is the plain-English copy of a disclaimer and never a
replacement for one, so both still say it. Two details in that box's CSS: it lives in `globals.css`
because `.legal-content p` sets colour through a descendant selector that outranks a utility class
on the element, and **the label text is `--ink`, not `--warn`** — warn measures 3.94:1 on this
canvas, which is why it was rejected as an accent, and an 11px bold label is where that bites.
`--warn` carries the caution in the border, the wash and the square instead.

### What can actually wake an agent (Sep 2026)

**Seven triggers exist in code and all seven are live in production**: schedule
(`agent_tasks` + `this.schedule`, 10-minute floor below), an MCP call from a coding agent
(`/api/mcp/t/[team]`), a person in chat, an approval resuming a parked run
(`runWorkflow("RUN_AGENT_APPROVAL")` → `runApprovedTurn`), an inbound webhook, email and
Slack. Full production-cutover history (dates, verification steps, the landing-copy drift
that taught "copy follows verification, not code landing"): Part 5 (incident history).

The webhook is `POST /hook/<teamId>/<agentName>` on the agent Worker — unauthenticated by
necessity (GitHub cannot mint a capability token), so like `/mcp/callback` the route's only
job is reaching the right Durable Object; `handleWebhook()` does every check that matters.
Off by default with no secret until a human clicks Create, per "nothing is created that you
didn't create". Pure logic lives in `agent-webhook.ts` with its own tests; storage, dedupe
and the turn are in `StrandedAgent`. It returns 202 without waiting for the turn, because a
provider that does not get a prompt 2xx retries, and that is how one push becomes three runs.

**Email is receive-only, IMAP-polling is a separate thing.** The IMAP tool is read-only and
*polled* during a scheduled run; `onEmail`/`routeAgentEmail` (the trigger) is a different path
entirely. Until an Email Routing catch-all actually delivers to the agent Worker,
`EMAIL_DOMAIN` stays unset and the feature reports itself unavailable rather than half-working.
**One zone has exactly one catch-all**, so preview and production can never both serve agent
mail on `stranded.page` at once — moving it means repointing the catch-all *and* moving
`EMAIL_DOMAIN` out of `env.preview` in the same change, never adding it to both.

**Inbound email only. Sending is deliberately absent** — Cloudflare marks Email Sending as
beta, so there is no `send_email` binding, no `sendEmail`/`replyToEmail` call, and
`buildEmailMessage()` tells the agent in its own prompt that it cannot reply so it does not
offer to. Adding sending later is additive.

- **The address is the credential.** There is no header an ordinary mail client can be made to
  attach, so an unguessable local part is all there is: 26 lowercase base32 characters (~130
  bits). Lowercase base32 rather than the webhook's base64url because mail systems lowercase
  local parts in transit, which would destroy a mixed-case token. An optional sender allowlist
  (an address, or `@domain`) is the answer once an address has leaked; empty means any sender,
  which is the default because "forward a customer email here" has no fixed sender.
- **Auto-replies, bounces and list mail are dropped before anything costs money**, and dropped
  *silently* — rejecting a bounce generates another bounce. That guard ships now, before
  sending exists, because the day it does is the day it is needed.

**Slack is written here, not imported.** `agents@0.20.1` exports no Slack module — the docs'
`SlackAgent` / `MyAgent.listen()` live in the example repo's own `src/slack.ts`. Two deliberate
departures from that walkthrough: a workspace maps to a **Stranded team and one of its agents**
(the example uses Slack's `team_id` as the DO id, which would give a workspace an agent with no
team memory, credentials or plan), and **signatures are verified**.

**Slack belongs to the builder (21 Sep 2026).** Everything above describes the original
shape — one Stranded Slack app, deployment secrets, a builder installing it into their own
workspace — and the ownership has moved. A builder registers their OWN app at api.slack.com
and pastes its client id, client secret and signing secret into the agent's Triggers tab;
their customers then get a one-click "Add to Slack" that installs THAT app into their own
workspace, so the consent screen carries the operator's name rather than ours. A workspace
routes to the instance of the agent belonging to whoever installed it — the builder's own for
theirs, a customer's for theirs — which is what makes a Slack message in a customer's
workspace spend that customer's runs against their own connected accounts. Four consequences
worth holding on to:

- **The event URL names the agent** (`/slack/events/t/<route token>`), because the signing
  secret is per agent and nothing can be verified until the right one is chosen. The token is
  resolved in `PlatformDO.slack_app_routes` before any agent DO is addressed — an unknown one
  is a 404, which is what stops a forged URL *creating* an empty Durable Object. It selects a
  key and authorizes nothing: the workspace still comes from the signed body.
- **The route token survives a key rotation.** A builder rotating a leaked signing secret who
  silently got a new Request URL would see every delivery fail in a way that looks exactly like
  the new secret being wrong.
- **Two stores, on purpose.** `agent_slack_app` and `agent_slack_workspaces` are on the
  DEFINITION (one app, one index of who installed it); the bot token and the whole existing
  `agent_slack*` machinery stay on the INSTANCE. A bot token is a credential against one
  customer's workspace, and the rule keeping their Gmail grant off the builder's vault shelf is
  the same rule.
- **`end_user_install` is the fourth capability grant** and gets the same treatment as the
  other three — off by default, human-written only, absent from `AgentProfileWrite`, and
  re-checked in the OAuth callback, because the ten minutes a `state` is valid for is exactly
  the window in which a builder withdraws it.

**The landing page's act two caught up with the pivot (22 Sep 2026).** The
hero and the demo were rewritten the day before; everything below them was
still the internal-tools product's argument, and three blocks were still
selling team memory a day after the MCP endpoint stopped offering it.

- **The capability grid is gone.** Eleven tiles, five with their own artwork,
  led by "Durable memory" and going on to five agents per team, one team's
  isolated memory, and chatting to any of them in the browser. Nothing in it
  was wrong when it was written; all of it was answering "what can an internal
  agent do for your team". What it got right survives elsewhere - BYOK and MCP
  in the three lines, the vault and per-customer isolation in `skip`,
  approvals and handoff in `triggers`, the terminal in `connect` - so removing
  it cost the page no claim. `#features` came out of the navbar and the footer
  with it, because a nav link to a section that no longer exists is a scroll
  to nowhere.
- **Nothing on `/` names team memory any more.** The Connect paragraph and its
  terminal both promised "your team's memory" as the thing that turns up in
  the session; the Triggers headline read "One memory behind them"; the
  builder demo proposed a `memory / shared with the team` row; the three-lines
  cell listed memory among the primitives we run. All four are the knowledge
  base or the agent now. The terminal block also names the four tools rather
  than counting them ("29 tools available"), so the promise can be checked
  against `mcp-server.ts`.
- **Two blocks were making one argument.** The three captions beside the demo
  window and the four cells of "what you are not building" covered the same
  three systems - their sign-in, their vault, your processor - in the same
  order, one scroll apart. Split by job rather than by topic: a caption says
  what is on screen at that second, and the weeks belong to the section below.
- **`SectionHead`** (HarmonyComponents) replaced two hand-rolled spellings of
  the eyebrow block, each with its own margins and breakpoints. Consistency
  that lives in seven copies is consistency nobody can hold; scrolling the
  page compares all of them at once.
- **The pricing block lost two of its three facts**, neither for space. The $5
  welcome credit is not something the page offers any more at the owner's
  call - `WELCOME_CREDIT_CENTS` still exists and still lands in a new team's
  wallet, so if that stays true the offer belongs where a signed-up builder
  reads it. And "0% of what your customers pay you" was the fourth telling of
  one fact on one page. The conclusion moved to the top of the block, ahead of
  the number: the fear a visitor arrives with is that a price exists before a
  customer does, and answering it first makes the number below read as
  information.

**The unit on the pricing block is RUNS, and a request to call it hours is a
request to change the meter.** `consumeRun` decrements once per turn that used
a tool and nothing in the product measures a customer's hours, so an
hours-shaped sentence on `/` would be a number no invoice could produce. If the
unit should change it changes in `lib/pricing.ts` and `billable-runs.ts` first.

**The inbound MCP server caught up with the pivot (21 Sep 2026).** The
builder's endpoint (`/api/mcp/t/<slug>`) still led with `recall`, a search over
the team's shared memory. That was the old product. The app dropped `/memory`
from the sidebar when it was rebuilt around one agent at a time - app-shell.tsx
says so in as many words, and points at the per-agent knowledge base as what
replaced it - but the tool set nobody had reread went on advertising it. Two
things are worth keeping from the fix:

- **The replacement is the same name and the same store as the agent's own
  tool.** `search_knowledge` on the MCP server reads `TeamDO.searchAgentKnowledge`
  and renders through `renderKnowledgeHits`, which is exactly what
  `tools/search-knowledge.ts` does mid-turn. A builder in their editor and their
  agent in a run are now looking at one index through one name. The KB §16 frame
  comes along for free, which matters more here than it does in a turn: the
  caller is a model in somebody's editor, and the passages are a document that
  may have been fetched rather than written.
- **The `agent_default` fallback was a live bug, not just a stale string.** Every
  name-optional route in the product moved to `primaryAgentName` on 15 Sep 2026
  when builders started naming their own primary; this file was missed. The
  symptom was not a stray Durable Object - the registry check immediately below
  it caught the invented name - but a flat "Unknown or unavailable agent
  'agent_default'" on every `run_agent` and `get_task` that omitted the name, on
  every team created since. The three handlers now share one `rejectUnknown`,
  mirroring the end-user server's helper of the same name, and it takes
  `string | null` so a team with no usable primary gets a sentence instead of a
  guess.

`mcp-server.ts` cannot be unit-tested here (it takes a live Team DO stub and an
ExecutionContext, and there is no `@cloudflare/vitest-pool-workers` in this
repo), so `mcp-server.test.ts` scans its source - the `web-links.test.ts` idiom,
for the same reason: the values are assembled inside a closure at request time,
which is precisely why nothing was checking them.

**The price, the docs, the FAQ, the blog and customer documents (21 Sep 2026).**
One pass, five surfaces, and four of them were asked for as one instruction. What is
worth keeping:

- **`/` names our own price for the first time.** There was deliberately no pricing
  section, on the grounds that a table of tiers is not what the page is for. That is
  still the rule - there are no tiers - but the three lines end on "there is nothing to
  meter", and leaving the reader there with no number was the page refusing to finish
  its own sentence. `PricingSection` sits immediately after them and imports every
  figure from `lib/pricing.ts`. Two words in it are load-bearing and are argued in the
  file's header: **active** rather than paying, and **"until somebody turns up"** rather
  than "until you get paid".
- **`/docs` and `/faq` reuse `LegalShell`.** Same eyebrow/title/updated shape, same
  `.legal-content` typography, which is already the house style for a long page of
  sentences - the component's name is about where it came from, not what it may be used
  for. The FAQ's accordion is a native `<details>`: keyboard, screen readers and Ctrl+F
  opening the matching row all work with no JavaScript, and a React accordion would have
  been a state hook per question earning nothing.
- **The blog is a table, not a directory of files.** The full reasoning is in
  `schema.ts`'s header and in CLAUDE.md. The short version is that this app deploys by
  hand, so a post in the repo costs a Worker upload to publish, and that friction ends
  with nobody writing anything. Its console is a second static page in `apps/admin` -
  same secret, same CORS-with-a-header pattern as `/api/platform/teams`, and no session
  anywhere near it.
- **A customer can attach a document now, and the reasoning that excluded documents was
  not wrong.** `uploads.ts` said a PDF "belongs in the builder's ingest path, chunked
  and retrievable, not pasted whole into one turn's context" - which is exactly right
  about a builder's reference material and has nothing to do with a customer handing
  over their own invoice and asking one question about it. What made it possible is that
  a document never becomes a file part: it is converted to markdown on the server before
  the turn, so the 1 MiB frame stops being the constraint and it works on a model with
  no vision at all. The consequence to remember is in CLAUDE.md - because it arrives as
  text, the `beforeTurn` strip cannot see it, so `convertEndUserDocument` is the entire
  gate.

**Listing became automatic, and the agent writes the first draft (21 Sep 2026).**
Everything elsewhere describing publishing as a decision a builder makes on the Listing tab
describes the old shape. Pivot doc §12 put "automatic for all hosted agents" in Stage 2,
gated on roughly twenty agents; it was brought forward, because the gate was circular - the
directory needed agents, and agents only arrived in it if somebody went looking for a Publish
button. Four things worth holding on to:

- **The step is the last one in both creation flows and has no skip.** `/onboarding` and
  `/agents/new` both render `AgentListingStep` after the connect step and before the
  finish. Adding a third way to create an agent means adding it there too, or the rule
  silently stops being true.
- **`draftListing()` cannot fail.** It is one `generateObject` on the team's own key, and
  every failure path - no credential, provider outage, refusal, malformed object - returns
  `fallbackDraft`. A mandatory step that can error is a step that traps somebody inside a
  wizard with no way forward and no way back.
- **The instructions are fenced, and the task is restated after the fence.** A builder
  writes their own instructions, so they are untrusted text going into a prompt exactly like
  a fetched web page (KB §16). `listing-draft.test.ts` asserts the restatement comes after
  the block, because the ordering is the whole defence.
- **A demo stopped being required and the reason is not laziness.** A builder publishing at
  the end of onboarding has never been a customer of themselves, so no transcript exists to
  slice. The safety rule is untouched: `selectDemoTurns` still takes ids and returns text,
  and a selection that was actually made and cannot be resolved is still refused.

**Verifying Slack signatures does not reopen the no-HMAC webhook decision.** That decision is
about a route accepting events from anything that can POST, where per-vendor HMAC is
unachievable. Slack is one vendor with a published scheme. The trap in `agent-webhook.ts` is
honoured: the workspace comes from the **signed body** (`team_id`), never the URL — the Slack
URL carries no team, no agent and no secret, so there is nothing in it to replay against.
Verification is over the **raw body**, never a re-serialized parse, and the timestamp window is
what stops a captured delivery being replayed forever.

**Both arrive with no team, so there is a routing index** (`inbox_routes` / `slack_routes` in
`PlatformDO`). It is in a Durable Object rather than KV because a stale read routes someone's
mail to the wrong team. The cost is a singleton DO on the path of every inbound message; the
alternative (encoding the team in the address) does not survive a mail system that lowercases a
local part. **A route left behind after an agent is destroyed does not fail — it resurrects the
agent as an empty DO**, so `destroyAgent()` calls `releaseInboundRoutes()` before teardown.

**One team-wide fire counter for every trigger, not one per kind** (`TeamDO.recordTriggerFire`).
Spend does not care which channel started the turn, and three separate ceilings would let a team
run its budget three times over. Per-agent caps differ by channel and the reasons are in the
constants: email 30/hour (a human forwarding something; 30 is a mailing list or a loop), Slack
120/hour (a *person is waiting*, and a cap that bites mid-conversation is a bug), webhook
60/hour.

**A Slack reply is owed after the turn, not during it.** `agent_slack_pending` is a FIFO of
reply targets written at submit time and popped in `onChatResponse` — a row rather than a field
because the gap between accepting a message and finishing a turn is exactly the hibernation gap
this codebase has been burned by twice, and a queue rather than one slot because two people can
type before the first turn finishes.

**No signature verification, deliberately (Sep 2026).** Cloudflare's webhook guidance says to
always verify signatures. We do not, and that is a decision rather than an oversight: it is
right for a Worker receiving one known vendor's events and unachievable for a product that
accepts events from anything that can POST. n8n and Zapier both ship the same shape we do —
an unguessable URL plus an optional shared secret. Real per-vendor HMAC is future work;
`agent-webhook.ts` carries the trap to read before adding it (**a body signature does not
authenticate the URL** — verify, then confirm the payload belongs to *this* hook, then route).
Collect the shared secret now regardless, so HMAC lights up later with nobody reconfiguring.

**The secret may travel in the query string** (`?key=`), because a great many systems accept
a URL and nothing else. That is a real, accepted cost: query strings land in access logs,
proxies and browser history in a way headers do not. `X-Stranded-Webhook-Secret` is offered
alongside and is the better option wherever the caller can send headers. Not equivalent —
documented, not forgotten. (GitHub specifically works via `?key=`: its own Secret field is
HMAC input and is never transmitted, so it can never be string-matched.)

**Fire caps shipped with the trigger, not after it.** 60 accepted deliveries per hook per
hour (exceeding it trips a breaker that disables the hook until a human re-enables), 200 per
team per hour in `TeamDO.recordWebhookFire()`, and a `WEBHOOK_LIMITER` rate-limit binding at
the Worker edge to shed sustained unauthenticated noise.

**The edge limiter is best-effort and must never be the thing protecting spend.** Cloudflare
documents that API as "permissive, eventually consistent, and intentionally designed to not be
used as an accurate accounting system" — per-colo, with per-machine counters that sync
asynchronously. Measured on deployed preview: **80 simultaneous requests all passed.** The
exact bounds are the two DO-side counters, which are real SQLite rows; the limiter only sheds
noise. Anything that costs money must sit behind the DO counters, never behind the binding.

413 caps one body
and dedupe catches identical retries; neither touches a misconfigured loop firing thousands of
*distinct* deliveries against a $2.25/team budget. **This is the meter-under-a-flat-rate the
product removed a vendor to avoid — do not add a webhook-shaped trigger without its cap in
the same commit.** The per-hook cap is checked *after* authentication on purpose: counting
failed-auth attempts against the customer's budget would let anyone who knows the URL exhaust
a working integration by spraying wrong secrets.

**A webhook payload is untrusted input reaching a model that holds this team's credentials**
(KB §16). `buildWebhookMessage()` fences it and states it is data; do not "simplify" that
framing away, and do not interpolate any caller-controlled string into a prompt outside the
fence — `webhookSourceLabel()` exists because even a provider's event header needed
normalizing first.

### The schedule floor — 10 minutes since 9 Sep 2026, 15 before that

**A schedule fires at most every 10 minutes**, on every tier. Enforced in
`apps/agent/src/schedule-validation.ts` (`MIN_SCHEDULE_INTERVAL_MINUTES`) — which is *our*
rule, not Think's: Think's own DSL grammar accepts `every 1 minute` quite happily, so the
floor sits apart from the regexes copied from its parser and must not be folded into them.

The arithmetic, redone when it moved rather than waved through:

| floor | runs/month | per schedule | full five agents | left for webhooks + chat |
|---|---|---|---|---|
| 15 min | 2,880 | ~$0.14 | ~$0.69 | ~$1.56 |
| **10 min** | **4,320** | **~$0.21** | **~$1.04** | **~$1.21** |

Both fit the $2.25/team budget. What changed is the headroom: schedules now take about a
fifth of it. That is affordable, not free.

**Both rows assume a ~30-second average turn, and that is the number to check before anyone
proposes 5 minutes.** At a 60s average everything doubles — the full five become ~$2.08 and
there is essentially nothing left for anything else. So 10 minutes is safe only while turns
stay short; verify against real production runs first.

**The number is quoted in three places and only one of them is the source.** The validator
owns it; `PLATFORM_CAPABILITIES` interpolates `MIN_SCHEDULE_INTERVAL_MINUTES` into the model's
prompt rather than spelling it out, and `schedule-validation.test.ts` asserts against the
constant too. The landing page's trigger list is the one hardcoded copy (`TriggersSection`)
and has to be edited by hand. A prompt and a validator quoting different floors is a support
ticket that looks like a product bug.

Enforced on the **write path only**. Rows written before the floor existed keep running at
whatever they say and only fail when someone next edits them; reconciliation never re-checks.
Raising a floor is not a reason to silently stop a customer's job. Webhooks are the answer for
anything that must react faster, and the pricing fine print says so out loud.

## The OAuth token was never lost, only mislaid (5 Sep 2026)

`DurableObjectOAuthClientProvider` storage is keyed by **clientId**, and the only thing that
ever set it (`server.ts`'s `pendingOAuthClients`) was an in-memory Map that does not survive
DO eviction — so the instance that finished a consent flow could read its own token and the
next instance couldn't, showing `authenticating` forever until a manual reconnect. Every
clientId-keyed path (`tokens`, `saveTokens`, `isBroken`, `markBroken`) now recovers through one
`ensureClientId()`, which reads the durable `serverId -> clientId` mapping that was already
being written, just never consulted outside `clientInformation()`. **The base class's getters
throw rather than return undefined when unset** — do not "simplify" `peek()` into a truthiness
check. Full narrative: Part 5 (incident history).

## An MCP client could not tell which team or which agent it was talking to (10 Sep 2026)

**The team half:** `teamSlug` now rides the capability token and every tool description names
its team, because `agent` never reads D1 and TeamDO holds no record of its own team's name.
It's a display hint only, never an authorisation input — the DO name still derives from
`teamId` alone. **The agent half:** `describeAgentRoster` (`agent-fanout.ts`) says out loud
what agents a team has and what each is *for* (`team_agents.purpose`, the first line of
`agent_profile.instructions`, capped at 100 chars and flattened) — before this, a coding agent
on a five-agent team could only discover the other four by guessing wrong first. **Rejected:**
one MCP endpoint per agent — it would look like a permission boundary (`stranded-billing` vs.
`stranded-support`) without being one, since the same bearer token is accepted at every path.
Same commit also fixed a taken team name dead-ending onboarding (`organization.slug` is
globally unique; `lib/team-slug.ts` now retries with a bounded, randomly-suffixed slug rather
than spinning forever against a collision). Full narrative: Part 5 (incident history).

## A dead refresh token could never be reconnected (10 Sep 2026)

GitHub answers a dead refresh token with **HTTP 200** and `{"error":"bad_refresh_token"}`,
which doesn't match any code the Agents SDK's `auth()` recognizes as `invalid_grant` — so its
built-in recovery never fired, and Connect/Reconnect/Disconnect-then-Connect all re-ran the
same doomed refresh forever. `isDeadGrantError` (`mcp-oauth-provider.ts`, text-matched, tested)
now classifies this distinctly from `isAuthFailure` (a mid-turn tool failure, which only marks
a connection broken — never deletes a credential). Deleting is bigger and happens only on a
human's Connect click. **Recovery can take two clicks**, because an agent can hold both its
own scoped grant and a dead legacy team-wide fallback — the first clears the scoped grant, the
second clears the legacy one once the retry falls through to it. Terminates because each pass
deletes a grant and there are only ever those two. GitHub throttles its token endpoint (each
click spends up to three token calls), so a burst of retries within twenty minutes can trip a
`429` that looks like a parse failure — `isDeadGrantError` deliberately doesn't match `429`, so
a throttled vendor is never mistaken for a dead credential. Full narrative:
Part 5 (incident history).

## A failed tool call is written down (Sep 2026)

**A vendor connection whose OAuth grant dies now says so**, closing three holes: (1)
`afterToolCall` used to discard its context and record nothing on failure — it now writes an
activity row for every failed tool call; (2) a mid-turn 401 (the MCP transport re-auths, fails,
throws) never used to mark the connection broken, only the *proactive* refresh path did —
`recordToolFailure` now marks it too; (3) the broken mark was invisible — `/api/team/connections`
now reports `broken` per vendor and the card offers Reconnect.

**Only an auth failure marks a connection broken.** A tool failing because the model asked for
a nonexistent repo must never disable a working connection — `isAuthFailure()` is deliberately
narrow (matches phrases the SDK/OAuth servers actually emit); its tests are the spec. `broken`
is deliberately not folded into `connected` — the connection is live, the grant is dead, and
those are different copy. Nothing in `recordToolFailure` may throw (whole body try/catch),
since a logging failure killing the turn would be worse than the silence it replaces. Full
narrative: Part 5 (incident history).

## The model is told what this platform is (9 Sep 2026)

`PLATFORM_CAPABILITIES` in `apps/agent/src/server.ts` is prepended to `AGENT_GUARDRAILS`, so
it is in every turn's cached prompt prefix — configured agents and builder-mode ones alike.

It exists because an agent, asked to react faster than the 15-minute schedule floor allows,
replied with four numbered steps telling the customer to *"create a lightweight HTTP
endpoint"* in Express/FastAPI/Vercel Functions, deploy it to a public HTTPS URL, check the
port was reachable, and paste that URL into Stranded — after which *"the platform will now
POST to this URL whenever a message arrives"*. Every step is wrong. It describes a product
where the customer writes and hosts code, invents a runtime that does not exist, and inverts
the webhook's direction: **Stranded receives; it never calls out to something the user runs.**

The model was not malfunctioning — it answered from general knowledge of what "webhook" means
elsewhere, because nothing in its prompt said what it means here. The guardrail block already
forbade that exact move for *tools* ("never from general knowledge of what that vendor's API
usually offers"); the gap was that the same rule was never stated about the platform.

So the block states, positively and exhaustively: the seven triggers, the 15-minute floor,
that email is receive-only, that capabilities arrive by pasted credential or MCP server and
in no third way, and that there is nowhere for customer code to run. **Keep it synchronized
with what is actually live** — the rule from the triggers section applies here too: a thing
is listed when it works for a customer, not when the code lands.

## "Archive" was a delete, and the archive is write-only (9 Sep 2026)

`destroyAgent()` marks the row `destroying`, writes a JSON blob to R2, calls the DO's own
`destroy()` (which is `storage.deleteAll()`), then deletes the registry row. It was surfaced
to users as **Archive**, which promised recoverability that does not exist:

- **`env.ARCHIVE` has two `.put()` call sites and zero `.get()`.** No restore route, no
  download, no listing. Nothing in the product or the operator console ever reads it back.
- **`archiveToR2()` captures 3 of the agent DO's 17 tables** — `agent_meta`,
  `run_agent_approvals`, `approval_audit`. Not `agent_profile` (the instructions), not
  `agent_tasks` (the schedules), not the transcript, not the webhook/email/Slack config. A
  restore built on today's snapshot would return an agent with no instructions and no
  schedule, which is worse than none.
- **`team_agents.status` has an `"archived"` member that nothing anywhere ever writes.**
  The path is `active` → `destroying` → row deleted. There is no soft-archived resting
  state, so prefer `status === "active"` (what `planAgentCreation` uses) over
  `!== "archived"` — they agree today only by accident.

**Keep the R2 write.** It is KB §9c.5's own rule ("`this.destroy()` is permanent. Archive to
R2 first"), it costs a few KB per teardown, and it is the difference between a teardown bug
being expensive and being unrecoverable. It is **operator insurance, not a user feature**, and
the UI no longer sells it as one: the button is **Delete agent**, and the copy says what
survives (team memory, Activity rows — both live in the Team DO and were never the agent's to
lose) and what does not (instructions, tasks, chat history, trigger setup).

If a real archive is ever wanted, the minimum is snapshotting all 17 tables *and* a restore
path. Half of it is what caused this.

## Security review — what the audit changed (9 Sep 2026)

A full static pass over both Workers and the web app. **No cross-tenant exposure and no auth
bypass**: `teamId` only ever comes from the verified capability token and every DO name is
`${teamId}:${name}`, so isolation is structural rather than check-dependent. Four fixes came
out of it, plus the limiter keys above.

Four fixes, detail in Part 5 (incident history): `rejectUnsafeVendorUrl` (its own
module, `vendor-url.ts`, 42 tests) had a dead branch letting IPv6 loopback through
(`new URL("https://[::1]/").hostname` includes the brackets) — now covers CGNAT, link-local and
both IPv4-mapped-IPv6 spellings, and guards the custom LLM `baseURL` too, since that's where
the team's API key gets sent; `?token=` is now read only on real WebSocket upgrades, not any
request; capability tokens carry `iss`/`aud`, verified leniently (absent accepted, wrong
refused) as a two-phase rollout around `deploy.mjs`'s agent-before-web ordering; and the scary
`npm audit` count is dev-only (`better-auth`/`drizzle-orm` runtime versions are already past
their advisory ranges) — check what a package is *reachable from* before acting on a severity
label.

Verified sound and deliberately left alone: constant-time compares on `PLATFORM_ADMIN_SECRET`
and the webhook secret; Slack HMAC over the raw body with a timestamp window, taking the
workspace from the **signed body**; AES-GCM-256 envelope encryption with a per-team DEK and
credentials excluded from R2 archives; all SQL through tagged templates with FTS input
quote-escaped; `safeNext` covering backslash and percent-encoded open-redirect forms; debug
routes default-deny through one choke point, off in both environments.

**Known and accepted, not fixed:** `PlatformDO` is a single global Durable Object on the path
of every inbound email and Slack message — the hardest scaling ceiling in the system, and the
sharding fix is a design change, not a patch. Not a security hole; the next thing to bite.

The unbounded chat history that used to sit beside it here **was fixed on 9 Sep 2026** — see
"Retention is fixed, not configurable" below.

## Every rate limit in the product, and what each one is for (9 Sep 2026)

There are **three layers**, and confusing them is how a limit gets added in the wrong place.
Neither the Agents SDK nor Think provides any of this — checked, not assumed: `agents@0.20.1`
exports no rate-limiting API, and Think's only "throttle" is a streaming-write throttle. The
edge layer is Cloudflare's own `ratelimits` binding; the rest is ours.

**Layer 1 — edge bindings. Shed noise. Never bound spend.** Cloudflare documents this API as
"permissive, eventually consistent, and intentionally designed to not be used as an accurate
accounting system": per-colo, per-machine counters that sync asynchronously. Measured on
deployed preview, **80 simultaneous requests all passed.**

| binding | key | limit | on |
|---|---|---|---|
| `WEBHOOK_LIMITER` | `<teamId>:<agentName>` | 30/min | `/hook/` |
| `HOOK_IP_LIMITER` | caller IP | 60/min | `/hook/` |
| `SLACK_LIMITER` | caller IP | 100/min | `/slack/events` |
| `CAPTURE_EMAIL_LIMITER` | normalised email | — | `/api/capture-email` |
| `MCP_REGISTER_LIMITER` | — | 3/min | MCP registration |

**A limiter keyed on something the caller writes cannot bound a flood that varies it.** Both
halves of `WEBHOOK_LIMITER`'s key are path segments, so `/hook/<random>/<random>` got a fresh
budget every request — and `getAgentByName` *creates* the Durable Object it addresses, with no
"does this exist" call to check first, so that was unauthenticated unbounded DO creation.
`HOOK_IP_LIMITER` is the half that does not depend on caller input; keep both, they cover
different attacks. `SLACK_LIMITER` had the opposite flaw — one global key (`"slack-events"`)
that anyone could exhaust to shed real events for **every** tenant.

**Layer 2 — DO SQLite counters. These are the real ceilings**, because they are rows, not
caches.

| counter | scope | limit |
|---|---|---|
| `HOOK_FIRES_PER_HOUR` | per hook | 60/hr, then a breaker disables it until a human re-enables |
| `INBOX_FIRES_PER_HOUR` | per agent | 30/hr |
| `SLACK_FIRES_PER_HOUR` | per agent | 120/hr — *a person is waiting*, so a cap that bites mid-conversation is a bug |
| `TEAM_WEBHOOK_FIRES_PER_HOUR` | **whole team, all trigger kinds** | 200/hr |

`TeamDO.recordTriggerFire()` is one counter for `webhook | email | slack | mcp`, deliberately:
spend does not care which channel started the turn, and four counters would let a team run its
ceiling four times over. **`"mcp"` was missing until 9 Sep 2026** — `run_agent` from a coding
agent runs a full turn immediately for an owner/admin and had *no* ceiling of any kind, while
being the likeliest trigger to loop by accident, since the caller is a machine holding a
long-lived OAuth token and retrying.

**Layer 3 — structural limits, which bound the things a counter cannot.** The 10-minute
schedule floor, 5 agents and 10 people per team, `MAX_WEBHOOK_BODY_BYTES` (413), delivery
dedupe on event id, and `capture_email`'s hard row ceiling — that last one because it is the
only unauthenticated write in the product and it shares D1 with every session row, so filling
it would stop auth working for everyone.

**The known gap, stated plainly: an interactive chat turn is not metered.** A signed-in person
typing in `/chat` can spend without limit. That is deliberate for now — the Slack reasoning
applies harder here, a cap that bites mid-conversation is a bug — and it is bounded socially
rather than technically: it needs a real session, and the person spending is the person paying.
**If a per-team hourly turn cap is ever added it belongs in `recordTriggerFire`,** as a fifth
kind sharing the one ceiling, not as its own counter.

**Rule for adding a trigger: its cap ships in the same commit.** This is the meter-under-a-
flat-rate the product removed a vendor to avoid.

## Analytics: the whole top of the funnel was missing (10 Sep 2026)

Before this, `$pageview`/`$identify`/`$mcp_*` were zero, ever, in PostHog — client-side
tracking didn't exist. `posthog-js` now runs in `apps/web` (`lib/posthog-browser.ts`,
`components/app/analytics-provider.tsx`). Load-bearing decisions: environment comes from
`window.location.hostname`, never a baked `NEXT_PUBLIC_` variable (preview and production run
the identical build); autocapture is off everywhere (it reports clicked *text*, which on this
product is a team name or memory entry); session recording runs only on marketing paths;
`persistence: "sessionStorage"` (no cookie, no consent banner — `memory` persistence was tried
and rejected for inflating visitor counts); every URL is scrubbed by `sanitize_properties`
globally, not at each call site, because `$web_vitals`/`$pageleave` are assembled by the SDK
from `window.location` directly and bypass any call-site fix. **The MCP-events-zero is a real
product fact, not a telemetry bug** — the path is wired end to end and no MCP client has ever
completed a request against either environment. Full narrative:
Part 5 (incident history).

## Analytics after the pivot: builders, customers, agents, money (25 Sep 2026)

The owner's verdict on PostHog was "garbage": it could not say how many builders
onboarded, how many customers arrived, which agent does well, or where money went.
The events were all pre-pivot (teams, turns, MCP `recall`).

**Dashboard:** "Stranded — founder view" (PostHog project 587189, dashboard 2134270,
pinned, production filter). The old "product health" dashboard is unpinned and marked pre-pivot.

**Identity.** A builder is their better-auth user id. A customer is `eu_<endUserId>`,
which is per team: one person using two orgs' agents counts twice, the same unit
Stranded bills on. System-side events (webhooks, settlement) use `org_<teamId>`.
Group 0 is `team` (group property `slug`). Group 1 is `agent`, keyed `<teamId>:<slug>`.
Every agent-scoped event also carries a plain `agent` property. The agent slug is
allowed because it is a listed agent's public URL, and /privacy says so.
Emails and display names are still never sent.

| Event | Where | Key properties |
|---|---|---|
| `user_signed_up` | auth.ts | `method` google/password |
| `team_created` | auth.ts | builders = unique senders |
| `agent_created` | agent server.ts | `isPrimary`, `agentCount` |
| `setup_step_completed` | agent `markSetupStep` | `step`, `status`, `stepIndex`; sent only on a change |
| `agent_went_live` / `agent_unpublished` | listing route | `category`, `firstTime` |
| `customer_joined` | TeamDO `registerEndUserInstance` | first time a customer opens an agent |
| `agent_turn_completed` | agent onChatResponse | `audience` builder/customer, `inSetup`, `status`, tokens |
| `turn_refused` | agent beforeTurn | `reason` out_of_runs/out_of_credit/suspended/hourly_cap |
| `email_sent` | auth.ts, notifications.ts | `kind`, `ok`, `error` (a code, never the message) |
| `customer_payment` | builder webhook route | `outcome`, `reason`, `amount`, `currency`, `runs` |
| `wallet_topped_up` / `wallet_reversed` | Dodo webhook | `amountCents` |
| `platform_fee_charged` | `settleMonth` | `amountCents`, `activeEndUsers`, `runs`, `month` |

**Outbound mail has one layout** (`lib/email.ts`, 26 Sep 2026): the PNG mark
(`public/email-logo.png`, drawn from `public/logo.svg`, because Gmail and Outlook do not
show SVG), a heading, the lines, one button with the raw link under it, and a footer saying
why the mail was sent. Inline hex colours and tables are allowed there and only there:
mail clients strip `<style>` and know no CSS tokens. **There is no unsubscribe link, on
purpose**: everything sent is transactional (verify, reset, the two CRITICAL
notifications), and unsubscribe rules (CAN-SPAM, the Gmail/Yahoo bulk-sender one-click
rule) are for commercial mail. The first promotional mail must add a List-Unsubscribe
header and a link in the same commit.

**Paths are collapsed for analytics, except `/org`** (26 Sep 2026): `/org/billing` and
`/org/new` are pages, so `org` came out of `DYNAMIC_PARENTS` in `posthog-browser.ts`.
Events before that date show both as `/org/:name`.

**What the meter counts, after the 26 Sep 2026 end-to-end test on preview.**
A run is one answered customer message, and three things found on preview break that
if they come back:

- *A continuation is the same run.* Think enters `beforeTurn` again with
  `ctx.continuation === true` when a customer answers an approval card (and after a
  tool result or a recovery). `admitTurn` took a run on each entry, so one message with
  one Allow or Deny cost two runs, and a customer whose message took their last run was
  refused the continuation: Allow did nothing. `admitTurn({ continuation })` still checks
  suspension and credit but counts nothing, for the customer or for Stranded's bill.
- *A refused turn is not a run.* A refusal (out of runs, out of credit, suspended, the
  hourly breaker) runs against a canned model, and `onChatResponse` recorded it as a
  completed run: it counted in Analytics, in ranking and in `agent_turn_completed`, and the
  customer's history listed it as Done. `beforeTurn` sets `_refusedReason`; the activity row
  is labelled `refused: <reason>` and no run outcome or completed-turn event is written.
- *No sentence promises a refill by payment.* A free tier refills at the start of each
  period with no payment, and a one-off pack never refills. The out-of-runs reply names no
  refill; customer Billing says when free runs come back, including beside a pack, since
  the pack never expires and the only date that can come round is the free refill.
- *A one-off Stripe payment creates no Customer.* A Payment Link for a one-time price
  defaults to `customer_creation: if_required`, so the `checkout.session.completed` has
  `customer: null`. The grant still lands (matched by `client_reference_id`), but with
  no binding a later refund or dispute of that pack could not find its buyer and was
  ignored - the runs survived the refund. Fixed the same day: the checkout's
  `payment_intent` is bound as `stripe:pi:<id>`, and a Charge and a Dispute both carry
  it, so the refund revokes. The Customers list shows that `pi_...` when there is no
  `cus_`/`sub_`. Builders need do nothing; `customer_creation=always` on the link (API
  or CLI) adds a `cus_` and lets that buyer into the customer portal, which finds people
  by their Customer's email.
- *A refund never took runs away, until 27 Sep 2026.* `revokeAllowances` wrote
  `SET used = granted`, but the column is `runs`, so every revoke threw in TeamDO; and a
  failed revoke push answered 200, so Stripe never retried it. The ledger said "revoked"
  while the customer kept spending. Now: the column is right (with a test), a failed
  revoke answers 503 like a failed grant, a redelivered refund carries its payer so the
  retry revokes, and the revoke only takes grants recorded before the refund happened -
  a retry days later must not take a pack bought since.

Also from that test: the empty customer chat greets with the listing `description` before
the instructions' first line (which the setup chat writes as "You are..."); an attached
document shows as a file-name chip in the sender's own bubble while the model still gets
the fence (`document-fence.test.ts` keeps both apps' marker in step); and a first customer
page load sends two requests at once, so `registerEndUserInstance` re-checks `hasInstance`
with no await before its insert.

A server's sign-in type now travels with it. `request_connection` takes `signIn`
(`oauth`/`token`/`none`, null when the builder has not said) so the setup card opens on the
builder's answer rather than on "OAuth app (recommended)". The listing's disclosure
snapshot carries `auth` per connection, so the listing says "Needs no sign-in" or "reached
with the operator's own key", and `hasOperatorRunServer` counts only servers a customer
signs in through - a snapshot published before 26 Sep 2026 has no `auth` and keeps the
cautious wording until it is republished.

**The revenue gap this turned up.** Before this change, `settleMonth` ran only when a
builder opened the billing page. The spend gate counts only the month in progress,
so any month whose builder never opened that page afterwards was never charged.
The daily cron now also calls `/api/cron/settle` (`settleEveryWallet`). That settles
last month for every org that has a wallet row.

## One social card, shared by every link (9 Sep 2026)

`apps/web/public/og.png` is committed, not generated per request, and declared once on the
root layout so every route inherits it by default (Next merges metadata per segment). Same
image everywhere is deliberate — nearly every route is behind a login, so a per-page card
would advertise a page the reader can't open. Rendered by `scripts/generate-og.mjs`
(`npm run og -w apps/web`, by hand, never in the build) — re-run it if the hero changes,
since nothing does that automatically. `metadataBase` is the production host even on preview,
so a preview-shared link's card 404s until production has shipped the same change. Gotchas if
touching the script again: satori needs `.woff` not `.woff2`, and has no `inset` shorthand
(`inset: 0` silently collapses a box — use explicit `top`/`left`/`width`/`height`). Full
narrative: Part 5 (incident history).

## The legal pages described a different product (9 Sep 2026)

Both pages still carry their "template, not legal advice" banner and both still need counsel
and the two placeholders in `src/lib/legal-config.ts`. Checked against code, not assumed, and
fixed: a payment processor (Dodo) that processes nothing and a `/pricing` route that doesn't
exist — replaced with the comped-Pro-plan reality; BYOK (the largest data flow in the product)
was undisclosed — Privacy now names all five `LlmProvider` values; three collection paths were
missing (`capture-email`, the feedback board, and content arriving from third parties via an
agent's email/webhook/Slack — those senders never agreed to anything, so the policy puts
telling them on the customer). Terms §4 (permissions — agents run unattended, a pasted key
carries whatever scope the customer chose, we cannot reverse a call that already reached a
third party) and §12 (indemnification) were added the same pass, plus a `USD 100` liability
floor since "what you paid us in twelve months" is currently zero for everyone. **§4 says out
loud that approvals do not gate tool calls** — see the next section. Full narrative:
Part 5 (incident history).

## Approvals: correct, deployed, and never once executed (9 Sep 2026)

Asked whether human-in-the-loop actually works, the answer has three parts and only the first
is reassuring.

**The mechanism is real and correctly built on the SDK.** `RunAgentApprovalWorkflow` uses
`waitForApproval` / `approveWorkflow` / `rejectWorkflow` from `agents/workflows`; nothing is
hand-rolled. `decideRunAgentApproval` is idempotent, takes `decidedBy` only from
`resolveIdentity()`, writes an immutable `approval_audit` row, and `onWorkflowError` catches
the 24-hour timeout and marks the row `expired`. `/api/team/approvals` fans out across every
agent and the decision route validates `agentName` against the registry before addressing a
DO — because `getAgentByName` would otherwise create one. Both environments have a real
Workflows binding (`run-agent-approval-prod` on `stranded-agent`, `run-agent-approval` on
`stranded-agent-preview`, confirmed via `wrangler workflows list`).

**It has never run.** `wrangler workflows instances list` returns *no instances* for either
workflow, in either environment. Not one approval has ever been created, decided, or expired
in the product's history. So none of the above is proven at runtime — it is proven by reading.
The 24-hour timeout path and `onWorkflowComplete`'s reply write-back are the two most likely
places for a latent bug, since both fire long after the request.

**The reason it never runs is structural, not accidental.** The only caller of
`requestRunAgentApproval` is `run_agent` in `mcp-server.ts`, on the branch where
`identity.role === "member"`. An owner or admin gets an immediate turn. Every team is comped
Pro, and a team of one is all owner — so nobody has ever been on the branch that creates an
approval. To exercise it you need a second account, invited as `member`, calling `run_agent`
over MCP.

**Nothing gates a tool call, and that is the gap that matters.** `beforeToolCall` exists but
only sets a stage label; there is no per-tool confirmation anywhere. Once a turn is running it
uses every connected credential without pausing. So "human in the loop" in this product means
*a human approves that an agent may run at all, for one caller class*, not *a human approves
what it is about to do*. The Terms now say this explicitly rather than letting a customer
assume otherwise. If per-tool approval is ever built, `waitForApproval` is the same primitive
and the audit table is already the right shape — the missing piece is a policy for which tools
require it, which is a product decision, not a plumbing one.

## Retention is fixed, not configurable (9 Sep 2026)

| | window | where |
|---|---|---|
| Chat transcript | **7 days** | `CHAT_RETENTION_DAYS`, `apps/agent/src/chat-retention.ts` |
| Activity log | **30 days** | `ACTIVITY_RETENTION_DAYS`, `apps/agent/src/team.ts` |

Neither is a setting any more. There is no dropdown, no API field, and no column being read —
`agent_profile.chat_retention_days` and `team_settings.retention_days` both still exist in
the DDL (dropping a column needs a migration and they cost nothing) but nothing reads or
writes either.

**What was wrong with making it a choice.** Chat retention was opt-in per agent and defaulted
to `0`, which meant *keep forever* — so the unbounded case was the default nobody picked, an
agent's DO SQLite grew towards the 10 GB per-object cap with nothing reclaiming it, and the
privacy policy had to say "kept indefinitely" because that was true. Activity retention was
per-team and defaulted to 7 days, sold in §11a.9 as a future Scale-tier lever; nothing ever
wrote a value other than the default, and there is no billing to sell a longer window with.
Two knobs, zero turns, one of them defaulting to the worst option.

**Why 30 for activity and not 7.** It is the only customer-facing record of what an
unattended agent did while nobody was watching, and a webhook that misfired three weeks ago
is exactly what someone goes looking for. A week was routinely shorter than the gap between
the event and the question. It is still bounded — §9b.5's size concern has not gone away.

**Team memory is deliberately not on this list.** It is the durable record the product
exists to keep, and §9a.6's "supersede, don't delete" rule governs it. `pruneActivityLog` has
always been scoped to `activity_log` alone for exactly this reason; keep it that way.

**The knock-on to watch: every agent now arms the daily sweep alarm.** It used to be armed
only on the few agents with retention switched on, and `syncRetentionSweep` had a disarm half
to clean up after someone turning it off. That half is gone. A wake is not free here — this
codebase's `configureSession` runs on every wake and re-establishes vendor MCP connections and
refreshes their OAuth tokens — so this is one real round-trip per agent per day, where it used
to be zero for most. Small beside a 10-minute scheduled task, but no longer nothing, and the
number to revisit first if per-agent wake cost ever shows up.

**Three places quote these numbers and only one is the source**: the constants above. The
agent page's "kept for 7 days" copy and the privacy policy's retention section are
hand-maintained quotes; `/activity`'s caption is not — it reads `getRetentionDays()` over RPC,
so its filter can never offer a range it has already deleted out of.

## Connections are per agent, and nothing could see them (9 Sep 2026)

**An agent's triggers and vendor connections are rows/live state inside *its own* Durable
Object** (`agent_webhook`, `agent_inbox`, `agent_slack`, `getMcpServers()`) — the Team DO's
`team_agents` registry deliberately holds no config. So there was never a query that could
answer "which agents have what connected" until `GET /api/team/connections/overview` fanned
out to every agent's lean `getConnectionSummary()` (bounded by the 5-agent plan cap, called on
page load, never per turn). **Mirroring an index onto the Team DO instead would be worse** —
a stale cached row claiming a connection that no longer works is exactly the failure mode "A
failed tool call is written down" is about; a connection's health is only knowable by asking
the thing holding it. Three consumers now share this one query (`lib/connections-overview.ts`):
/connections' "By agent" section, the fleet graph's trigger column, and whatever comes next —
the fleet graph previously fired one request per agent from an effect; now it fires none.

The same pass replaced the fleet graph's Team node with a triggers column (one node per
inbound channel actually set up, not every channel that reaches every agent — drawing those
would diagram the product, not the fleet), added a broken-grant health badge to vendor nodes
("Sign-in expired — reconnect" vs "Working"), and made every trigger surface distinguish "set
up" from "will actually fire" (`live` is `enabled && !tripped`, so a breaker-tripped trigger
reads "Stopped — rate limit," never a green badge). `/connections` lost two catalog-of-one
sections ("Available tools", generic "Vendor connections") in favor of the "By agent" section
built on the same fan-out. Full narrative: Part 5 (incident history).

## IMAP moved in with the email trigger (9 Sep 2026)

`components/app/mailbox-tool.tsx`, rendered inside the agent page's Email card.

**Because they are the same thing, and both are read-only.** The trigger receives mail and
cannot reply (Cloudflare's outbound Email Sending is still beta); the IMAP tool lists and
reads and cannot send, delete or move. One arrives on its own, the other is polled during a
run — that is the entire difference. Splitting them across "triggers" and "tools" put the two
halves of email on two different screens and made each look like a category with one member.

`TOOL_CATALOG` has had exactly one entry for its whole life, so both generic catalog UIs
built on it (/connections' "Available tools", the agent form's "Tools" checkbox list) were
abstractions over a set of one. Both are gone. **`TOOL_CATALOG` itself stays** — it is still
the validation source for `profile.tools`, and a second bucket-A tool is still meant to be one
entry there rather than new wiring.

**Two scopes, and the copy has to say so:** the *credential* is team-wide (bucket A, in the
team vault), the *tool* is per agent (`agent_profile.tools`). Connecting a mailbox once serves
every agent; it does not thereby let every agent read it.

**`mailbox-tool.tsx` writes its own PATCH and is now the only writer of
`agent_profile.tools`.** It sits outside the edit `<form>` with the trigger cards it belongs
beside, all of which act immediately — and the edit form no longer sends `tools` at all, so a
Save cannot clobber a toggle made here with the value it happened to mount with. A partial
`profile` patch is safe: `buildProfileRow` keeps `current` for anything undefined.

## Team memory wrote down the system prompt, and called it the user's words (9 Sep 2026)

`PLATFORM_CAPABILITIES` (prepended to every turn's prompt) got paraphrased back to /memory as
team facts — *"No webhook is used"*, three of them contradicting each other about scheduling.
**The general lesson, recurring for the fifth time in this file: a new prompt block is a new
source of extractable junk — budget a gate for it in the same commit.** Four fixes:
`classifyRestatement` (`knowledge-decay.ts`) stops an identical restatement from resetting
`created_at` on upsert, which had inverted the decay rule and made junk facts immortal
precisely because they were restated every run; `EXTRACTOR_ATTRIBUTION` now applies on the
chat branch too, not just scheduled runs, so a model's inference is never shown as something a
human personally wrote; and two new gates in `memory.ts` — `PLATFORM_RESTATEMENT_PATTERN`
(the platform's own vocabulary) and `NEGATIVE_CONFIGURATION_PATTERN` ("no X is used", true
only until someone clicks Create, and nothing ever contradicts it afterward since nobody says
"a webhook is used" once one exists). `isRestatementOfPrompt`'s word-overlap ratio was
considered and rejected for this — a 350-word platform description made of common product
nouns would reject real facts too. Full narrative: Part 5 (incident history).

## The system prompt is frozen, and editing instructions did not thaw it (14 Sep 2026)

**Reported as "instructions don't propagate to the end-user chat", twice — and it was never
the end-user plumbing.** The `agent_profile` sharing rework below was the second wrong answer
to it (the clone/resync scheme was the first). Both were built on a comment in `server.ts`
that said the `instructions` context block's provider *"re-reads `agent_profile` fresh once
per turn"*. **It does not, and it never did.** Checked against the SDK rather than assumed,
which is what should have happened the first time:

- `ContextManager.load()` is documented **"Called once at session init"**. It calls each
  block's `provider.get()` once and bakes the result into a static string.
- `configureSession` is documented **"Called once during `onStart`"** — once per DO wake, not
  per turn.
- The only thing that re-runs a provider is `session.refreshSystemPrompt()`, and Think calls
  it in exactly three places, all of them about skills fingerprints or extension unloads.
  **Never per turn.**
- This agent calls **`.withCachedPrompt()`**, so `freezeSystemPrompt()` returns the *stored*
  prompt when one exists. The prompt is therefore frozen **durably, in DO storage** — it
  survives hibernation, eviction and reconnects. That is why no amount of reloading ever
  fixed it, and why "it works for the builder" was only ever survivorship bias.

So the sequence was: builder edits instructions → row updates → every read of the row returns
the new text → **and the model keeps being sent a prompt assembled before the edit, forever.**

**The fix is to rebuild the prompt when, and only when, the text actually changes.**
`_sessionInstructions` records what the block was built from (recorded inside the provider
itself, the exact moment the content is frozen); `syncSessionInstructions()` compares and
calls `refreshSystemPrompt()` on a difference. It runs from two places: the config write path
(so a builder's own next message uses the new instructions) and `beforeTurn` (so an end-user
instance, which never sees the write, self-heals). An unchanged prompt is never rebuilt, so a
steady-state turn pays nothing and the cached prefix is only broken when its content genuinely
changed — which is the same shape Think uses for its own skills block.

**One wrinkle worth knowing before touching `beforeTurn`.** Think assembles the system prompt
*before* calling `beforeTurn` (`_prepareInferenceInvocation` calls `freezeSystemPrompt()`
first), so refreshing there alone would always land one turn late — indistinguishable, for the
person who just edited their agent and sent a message, from not working at all. `beforeTurn`
therefore returns the refreshed prompt as `system` for that one turn. It carries Think's own
capability block across by splitting on the sentence `_systemPromptForTurn` itself keys on
("You are running inside a Think agent."), so the turn is byte-identical to what Think would
have assembled; if that marker ever moves, the fallback is correct instructions minus some
boilerplate about tool use, never stale instructions.

**The general lesson, and it is the third time this file has recorded a version of it:** a
comment asserting SDK behaviour is not evidence of SDK behaviour. This one was load-bearing
for two separate designs and cost two rounds of building the wrong fix. The wrangler-types
entry above says the same thing about a "circular generics" theory that was also invented.
**Open `node_modules` and read it.**

## `agent_profile` is shared, not copied (14 Sep 2026 — reworked the day it shipped)

**An end-user instance reads the definition's config. It does not have a copy of it.**
`server.ts`'s `getAgentProfileRow()` is the one accessor every profile read in that file goes
through (17 call sites; `agent-config.ts` holds the only other read, and it runs on builder
writes, which only ever address an owner instance). When `endUserId !== null` it returns the
owner instance's row, fetched by `refreshDefinitionProfile()` over RPC. A builder's save is
visible to every end user on their next turn because **nothing has to carry it there.**

**What this replaced, and why the first version was wrong.** Build-order item 2 shipped
clone-on-create plus a push fan-out on every owner save plus a pull-based `profile_version`
self-heal — three redundant sync paths, a counter on `AgentProfileRow`, and
`cloneProfileForNewInstance`/`profileResyncPatch`/`mergeProfileResync` to keep the copy
honest. The reasoning was that moving `agent_profile` to a definition-level store touches 60+
sites with no integration harness, so copying was the conservative choice and bounded drift
was the accepted cost. **The drift turned up the same day, in the first hour of testing: an
edit to a definition's instructions did not appear in the end-user chat.** The user's question
— *"why are we cloning the agent to the end user and not just using the same, with a different
DO?"* — was the right one.

The mistake was scoping. "Move `agent_profile`" is a 60-site migration; **"let one instance
read another's config" is one accessor**, because the read path was already funnelled. The
conservative option was the more complicated one.

Three things about it are load-bearing:

- **It costs nothing extra.** The version check it replaced already made one RPC to the owner
  on every end-user turn. Fetching the row instead of the integer is the same round trip, so
  sharing the config is not slower than checking whether a copy of it had gone stale.
- **The cache is in-memory and per-wake, never `this.sql`-backed.** A durable local copy is
  precisely the clone this deleted; a cache outliving the wake that fetched it is a cache that
  can go stale with nothing noticing. An eviction costs one RPC on the next turn.
- **The accessor is synchronous, which is what forces the prefetch.** Its callers are ordinary
  sync reads and are not worth making async one at a time, so the two async entry points that
  precede every read on an end-user instance refresh the field first: `configureSession` (per
  wake, before `ensureVendorMcpServersConnected` and the context providers) and `beforeTurn`
  (per turn, before model/tool/denylist resolution). **If a third entry point into an
  end-user turn is ever added, it needs the same call** — a read with no prefetch behind it
  returns `null`, i.e. an agent with no instructions.

A fetch failure is deliberately silent and non-fatal: the turn keeps whatever this wake
already had, or answers with no instructions. **A worse answer, never a wrong one, and never a
stale one** — which is the whole point. `profile_version` survives as a column in the DDL
because dropping one needs a migration and it costs nothing (same call as
`chat_retention_days` and `team_settings.retention_days`); nothing reads or writes it.

**Not unit-testable in this repo** — it is DO-to-DO behaviour and there is no
`@cloudflare/vitest-pool-workers` here. The 9 tests that covered the deleted clone/merge
helpers are gone rather than rewritten against a fake, since the thing they were the spec for
no longer exists. Verify by hand: edit a definition's instructions, then send one message in
an already-open end-user chat.

## The public chat surface was quietly the builder's chat (14 Sep 2026)

Found by testing the end-user chat the day it shipped. Five separate faults, four of
them in the same blind spot: **an end-user instance is the same `StrandedAgent` class as the
builder's own, so every behaviour defaults to the builder's unless something says otherwise.**
Build-order item 2 got the *addressing* right and left the *behaviour* unexamined.

- **An unconfigured agent offered its visitors builder mode.** `isAgentUnconfigured()` keys on
  `configured_at === null`, so a builder who published `/<team>/<agent>` before finishing setup
  handed strangers the agent-*building* conversation — "describe the job you want and I'll
  configure this agent" — and `propose_config` was in the tool set to back it up
  (`withProposeConfigIfLive` gates on *unattended* runs; an end-user chat is attended, so it
  passed). Both halves are now gated on `endUserId === null`: the instructions block and the
  tool. **Prose is not enforcement** — `propose_config`'s own `name`-field history in this file
  is the precedent — so removing the instruction without removing the tool would not have been
  a fix.
- **End-user turns were mined into the builder's team memory.** `extractAndWriteMemory` ran on
  every completed turn, so a stranger's conversation wrote rows into a team's durable shared
  record. Wrong on data separation (the per-organization opaque end-user id exists to draw
  exactly this line) and wrong on quality (it points the least reliable model in the product at
  its highest-volume, lowest-signal input). Now skipped entirely when `endUserId !== null`. Per
  end-user memory, if ever wanted, belongs on that instance's own DO.
- **The extraction prompt's own few-shot example was written to /memory as a team fact.** A turn
  reading `"rdgrg"` → `"ight"` produced `deploy_cadence: The team deploys every Tuesday.` — the
  first example in the extractor's prompt, verbatim, about a team that had never said it. **A
  small model given nothing to extract does not return the empty list you asked for; it returns
  the nearest thing you showed it.** No keyword gate could ever have caught this: the examples
  were chosen to look exactly like a good fact. `EXTRACTION_EXAMPLES` (memory.ts) is now the one
  source for both the prompt text and `isExtractionExampleEcho`, which rejects a candidate
  matching an example **unless the transcript shares a significant word with it** — a team that
  really does deploy every Tuesday still gets the fact. This is the fifth time this file has
  learned "a new prompt block is a new source of extractable junk"; it is the first time the
  prompt block was the extractor's own.
- **Every end-user turn was attributed to `u_dev`.** `currentUserId` is only set on the
  builder's WebSocket handshake, so the end-user branch fell through `onChatResponse`'s
  `?? "u_dev"` dev-stub fallback and a real external visitor was indistinguishable from a local
  dev artifact in the one feed a builder reads. Now `END_USER_ATTRIBUTION`, a constant —
  **deliberately not the end user's own id**: `triggered_by` is a filter facet
  (`getActivityFacets`' DISTINCT), and one row per visitor would turn that dropdown into a
  visitor list, handing the builder the per-end-user identity surface the opaque id exists to
  withhold. Which end user ran a turn lives in `run_outcomes.end_user_id`, where usage
  questions belong.
- **A deleted agent looked like a network problem, forever.** The WS upgrade 404s, but **a
  browser cannot read the status of a failed WebSocket upgrade** — `close` fires carrying
  nothing — so the page did what it should for a transient failure and reconnected on its
  backoff schedule: ~33 seconds of "connecting… reconnecting…" and then a bare "closed" with no
  reason. `/api/end-user-token` now probes `END_USER_AVAILABILITY_PATH` over the service binding
  before handing back a token, so the page gets a real 404 to render once. One extra subrequest
  per *connection*, never per message, and it reuses the end-user token's own auth rather than
  opening an unauthenticated "does this agent exist" oracle on a public URL.

**Also fixed, and not an end-user issue at all: builder mode presumed every agent is a scheduled
watcher.** The prompt said "figure out what job it should do: what should it watch or check, how
often" — so a user answering "no schedule please" was asked what it should monitor, said it
again, and was asked how often. Three turns, one answer, no progress. A schedule is one of seven
triggers; it is now explicitly optional, asked at most once, and "no" is a complete answer that
proposes an empty task list.

## Can a builder avoid paying Stranded? Open, look at later (25 Sep 2026)

Asked by the owner while checking Layer 2. **Stranded's $2 does not depend on
the builder's Stripe webhook**, and that is deliberate: a price gated on a
webhook the builder configures can be zeroed by declaring no tiers, pasting a
test-mode secret, or never connecting the webhook (`billable-runs.ts` header).
We bill what WE observe - distinct customers and runs on our Durable Objects -
out of a prepaid Dodo wallet, and `TeamDO.admitTurn` refuses a turn the wallet
cannot cover. The model runs on the builder's key, so no leak below costs us
an LLM bill, only infra and margin. What is still open:

1. **Chargeback.** Top up by card, spend it, dispute it. The webhook reverses
   the credit and disarms auto top-up, but delivered service is lost. Ordinary
   card-merchant risk; no code removes it.
2. **One-turn overshoot.** `admitTurn` checks the month SO FAR, so the turn
   that crosses zero is admitted. Bounded at about one new customer ($2) plus
   cents per team.
3. **Sharing one identity.** Many people behind one customer login bill as one
   active customer. Or a builder fronts the agent with their own app and sends
   everything through their OWN identity (MCP `ask_agent`, webhooks): that is
   builder runs, free to 10,000 a month, then $0.01. A pricing leak, not a
   loss. Levers if it matters: raise the per-run price, lower the included
   runs, or count distinct callers on builder-identity paths.
4. **Withdrawal (added 25 Sep 2026, `lib/withdraw.ts`).** Refunds whole unspent
   top-ups from the last 29 days and keeps this month's accrual. Debits the
   wallet at request time under `withdraw:<paymentId>`, so a double click
   cannot refund past the balance; `refund.failed` restores it. Not tested
   against live Dodo. Watch for a builder who tops up, runs customers, and
   withdraws before month end: the accrual is subtracted, but a race with
   turns in flight could slip a few cents.

## Dodo in live mode (26 Sep 2026)

Production `stranded-web` has all four Dodo secrets, set from the owner's live
API key. Production sets no `DODO_ENVIRONMENT`, so `lib/dodo.ts` talks to
`live.dodopayments.com`. Preview keeps `test_mode`. Created through the API
to match the test-mode pair:

- `Stranded credit` (`pdt_0NoRI0WiemRNXtZiVyS9p`): one-time, pay what you
  want, $5 minimum, $25 suggested. This is `DODO_TOPUP_PRODUCT_ID`.
- `Stranded auto top-up` (`pdt_0NoRI0YgHOoLcV4BvgWBr`): $0 recurring, monthly,
  **subscription period 10 years**. This is `DODO_MANDATE_PRODUCT_ID`. Dodo's
  docs say a subscription expires at the end of its period, and an expired
  mandate disarms auto top-up. The test-mode product was made with a
  one-month period, so a preview mandate can lapse after a month.
- Webhook `ep_3Jrl8zbzO6QkwCGYtwI18WIooBS` to
  `https://stranded.page/api/hooks/dodo`: payment.succeeded,
  subscription.active/cancelled/expired/on_hold, refund.succeeded/failed,
  dispute.accepted/lost. Its secret is `DODO_WEBHOOK_SECRET`. An unsigned
  POST answers 400, which is the check that the secret is present.

Stranded never sends anyone to Dodo's customer portal. Its return URL in the
dashboard is set to `/org/billing` for builders who reach it from a Dodo email.

## A tier grants at most 10,000 runs (owner, 26 Sep 2026)

`validatePlan` refuses a tier above `MAX_GRANT_RUNS`, which is
`INCLUDED_RUNS_PER_MONTH` from `lib/pricing.ts`, and the pricing form clamps
the field to it. The hint under the field says that past the included runs we
charge per run, built from the same constants by `grantRunsHint()`. The
landing page no longer names the runs allowance at all (owner, same day): the
per-run line lives on this form and on the builder's billing page.

**What this cap does not do.** The included 10,000 runs are per ORG per month
(`priceMonth`), not per customer. A tier capped at 10,000 does not keep a
builder inside the allowance: two busy customers can still pass it, and
stacked `once` packs can take one customer past 10,000. The cap only stops a
single tier from promising more runs than our included number.

## A mandate charge on an Indian card lands two days later (25 Sep 2026)

Dodo's India docs: a charge on an RBI e-mandate (Indian cards, UPI) is debited
48 hours after it starts, plus up to 3 hours, and `payment.succeeded` fires
only then. Observed on preview: auto top-up fired 82 s after "Turn on" and the
payment sat in `processing`. A checkout with the builder present is instant.
So: "Turn on" under the trigger takes the first recharge in the checkout
(`underThreshold`, which also starts the cooldown so the mandate going active
cannot fire a second charge); a manual top-up is always a checkout, never the
mandate; the billing page shows a recharge still being debited
(`autoTopup.pendingSince`). Unattended recharges still wait two days, so on an
Indian card the threshold has to cover two days of spend. Dodo documents no
way to stop a charge in flight, so one that lands after the builder topped up
by hand (and no longer needs it) or switched recharging off is credited and
refunded straight back (`autoChargeUnwanted`, owner's call). Only charges
tagged `metadata.source = "auto-topup"`, which started 25 Sep 2026.

The cooldown (24 h) is shorter than the debit (48 h), so `maybeAutoTopUp` also
refuses while a charge is in flight (`rechargePendingSince`: live mandate, no
`lastError`, under three days, nothing credited since) - without it a second
charge started on day two and both landed. The attempt is claimed with a
compare-and-swap on `lastChargedAt` (`claimAttempt`), because concurrent
customer turns each call it and a read-then-write let two of them charge. A
`subscription.*` event disarms only the row holding that same subscription:
switching off never cancels the mandate at Dodo, so an old mandate can still
be cancelled after a new one is armed.

## A failed or hung turn, and what a customer sees (25 Sep 2026)

Think's stream-stall watchdog (`chatStreamStallTimeoutMs`) is off by default.
With it off, a model call that never answered parked the turn with no error
and no end: on preview, after two Groq 429s, the chat said "Thinking..." for
over six minutes and no run was recorded until a webhook woke the agent.
`StrandedAgent` sets it to the tool-call timeout plus a minute (the gap it
measures includes tool execution); a stall then goes to Think's bounded
recovery. A customer instance never shows the provider's error text: it is
the operator's account talking (it named their Groq org id and offered an
upgrade link), so `onChatResponse` sends `CUSTOMER_TURN_ERROR` and the
customer chat ignores the stream error body. The customer chat also keeps
the message it sent when the turn fails - Think saved it, but no transcript
follows a turn that said nothing. Sizing note: GitHub's MCP tool list alone
pushes a customer turn to ~12k tokens, past Groq's free 8k tokens a minute.
A customer turn that errors also notifies the BUILDER (in-app, once per
agent per day) with the provider's text: it is their key that refused, and
their Activity otherwise only says "error". A failed tool call on a
customer's instance is logged to the builder's Activity by tool name only -
the vendor's error text carried the customer's GitHub login and query
(`describeToolFailure(..., customer)`). A customer's Deny reaches the model
with a server-written reason (`explainDenials`), because the SDK's default
"Tool call execution denied." was read as "not connected".

## Go-live pass on preview (25 Sep 2026, evening)

- **Saved card at top-up.** Dodo had the builder's card saved all along; a
  checkout only shows saved methods when it names the customer. Both the
  top-up and the mandate checkout now pass `customer_id`,
  `show_saved_payment_methods` and the last billing address, read from the
  org's latest Dodo payment (`returningPayer`), and only when the signed-in
  builder made that payment - another admin must not see the owner's card and
  address. On an Indian card the CVC is still asked; that is RBI, not us.
- **Listing disclosure.** "What it can reach" listed only vendors the builder
  had connected, so an agent built on the customer's own GitHub said it
  reaches no other service. It now adds the vendors offered to customers
  (`listEnabledVendorIds`). Setup saves every tool as a pasted URL, so every
  server is `operator` by origin; the page says "added by", not "operated by",
  because we know who added the address, not who runs it.
- **Stale public copy.** The listing's pricing band still said words-only
  answers were free (untrue since 23 Sep) and sign-in was Google only.
- **Reviews.** An org member using their own agent as a customer had runs and
  so was "eligible" to review it. `/api/me/reviews` now refuses members.

- **Paywall before the first message.** A customer on a charging agent with
  no plan got the composer, typed "hi", and only the agent's refusal said it
  costs money - which read as "it let me in without paying". The customer
  chat now shows the operator's plans instead of the conversation until the
  customer holds a plan. `admitTurn` still refuses on its own; the page is the
  first impression, not the gate.
- **Members are not metered.** Saving a tier locked the builder out of "try
  it as a customer". `admitTurn` checks `member_end_user` before
  `consumeRun`, and `/api/me/allowance` answers `metered: false` for members.
- **Share.** The public page has a Share button (copy link, X, LinkedIn,
  WhatsApp, Reddit, Facebook, email; a phone uses its own share sheet). Going
  live opens the same panel with the card the link unfurls into, and the
  Listing tab has Share too. Social title and description are padded from
  listing facts to X's card lengths (`lib/share-copy.ts`), and the card image
  adds what it works with, its rating and the page address.
- **What a second agent shares with the first** (tested live, 25 Sep 2026).
  Per ORG: model keys (the brain step is done already), the wallet, the saved
  card and the auto top-up mandate (the go-live checkout passes by itself), the
  Stripe endpoint and its signing secret, the mailbox credential (switched on
  per agent), members, the hourly trigger cap, and the $2 bill - one customer
  using two agents is one active customer. Per AGENT: instructions, tools and
  their credentials, knowledge, tiers, listing, triggers, schedules,
  customer grants, runs and reviews. The setup chat of the second agent knew
  nothing of the first. The Stripe card now says it is shared, and "Make a new
  URL" asks first, because rotating it from one agent's page breaks every
  agent's payments.
- **Pay from the listing** (26 Sep 2026). Each paid tier on `/<team>/<agent>`
  has "Choose <tier>", a plain `<a>` (never next/link: a prefetch would enrol
  the reader) to `/api/me/checkout`. That route signs the reader in first
  (`/login?next=` back to itself), sends members to the chat, enrols the
  reader with `mintEndUserToken`, and 302s to `checkoutHref` - so the
  `client_reference_id` rule is unchanged, only the button moved. A paid-only
  agent's hero says "See plans" and scrolls to `#pricing`. The Pricing tab
  tells the builder to set each Stripe Payment Link's after-payment redirect
  to the agent's chat; without it the customer ends on Stripe's receipt.
  Login and signup now carry `?next=` across to each other - a new customer
  pressing "Sign up" used to lose it and land in builder onboarding.
- **The plan wall on a first visit.** The customer roster lists only agents
  with an `agent_instances` row, and the chat's own socket makes that row, so
  on a first visit the chat page did not know the agent charged and showed
  the composer. The page re-reads the roster when the socket opens.
- **Go live kept the demo.** The banner publishes with no `demoMessageIds`,
  and the route read that as "no demo" and wiped the one picked on the
  Listing tab. Absent ids now keep the stored demo; `[]` still clears it. The
  demo itself is unchanged: picked on the Listing tab from the builder's own
  customer-view conversation, re-read server-side by id.

**Positioning this rests on (owner, 25 Sep 2026): we are not a marketplace.**
Builders bring their own customers - they built a vertical agent for a niche
they know, and their own audience trusts them more than a directory. The
pitch is print-on-demand: they bring the buyers, we only earn when one turns
up. That is why the wallet is only drawn on per active customer, and why the
go-live checkout says so in one line.

**The wallet is paid at Go live, not after setup** (owner, 28 Sep 2026: "move
the payment to the last, right before going live ... should look like actual
professional payment screen, not a card which says pay and move"). Setup ends
with "Open my dashboard"; Go live opens `/agents/<name>/go-live`, a two-pane
checkout: the order on the left (the agent, wallet credit, tax and total from
Dodo's `checkout.breakdown`, in the buyer's currency - an Indian card sees
rupees plus GST), Dodo's inline form on the right. The session carries
`customization.theme` (the SDK's own `theme` is ignored for session
checkouts, and the frame otherwise followed the OS) and `theme_config` from
our tokens; the frame's page colour itself is Dodo's and cannot be themed.
Dodo redirects the tab back with `status`/`subscription_id`, the page
confirms via PATCH auto-topup, then publishes with the subscription id, which
the listing route verifies with Dodo before letting a first publish through
(`fundedToGoLive`). The setup window still closes when the chat ends: with $0
the builder and members still run, because their runs accrue nothing.

## Key constraints and closed decisions (do not re-litigate)

The KB's §15 "Do not build" table is long and specific — read it before proposing an
abstraction. **The 14 Sep 2026 pivot reopened exactly two entries below and closed six new
ones**; everything not marked as moved is untouched and still binding. Highlights most likely
to matter when writing code:

- No tool-aggregation vendor (e.g. Composio) as a dependency or BYO path — removed entirely
  in v7.8. Tool connectivity is two buckets: (A) pasted API keys, (B) user's own / vendors'
  MCP servers and customer-provided OAuth apps. No third bucket.
- **No vector/semantic memory for *team memory*** — its write path is **four rules**, not a
  knowledge graph (KB §9a.6), and the model never writes freely into it. Unchanged by the
  pivot. The Tier-1 "knowledge/context via retrieval (Vectorize)" item is a **different
  store**: a builder's ingested knowledge attached to an agent *definition*, read-only at run
  time, RAG and explicitly **not** fine-tuning — do not offer training. Do not merge the two.
  The entire point of the four rules is that team memory stays small, curated and superseded
  rather than accumulated, and a retrieval index over ingested documents has the opposite
  shape on purpose.
- Never refresh the system prompt mid-turn (breaks the customer's prompt-cache prefix).
- Never hold a Durable Object open while waiting on a long external job (~100x cost
  difference) — use the lifecycle/`keepAlive()` pattern in KB §9c instead.
- `storeMessages` / `storeTools` observability options must default **off** (third-party PII
  in traces); trace agent names must follow the fixed naming convention (KB §9d.2), never be
  derived from a team/user/request ID.
- All tenants' bulk structured data goes in per-team Durable Object SQLite, not one shared
  D1 (D1 has a per-database size cap). Credentials live in a per-team vault, never copied
  into each agent's DO. **Vendor OAuth grants are keyed per agent inside that vault
  (Sep 2026)** — `TeamMcpOAuthStorage` prefixes every key with `/a/<agentName>`. Before
  this, one person connecting GitHub connected it for every agent on the team and a second
  agent could not use a second account; the code said so out loud ("every agent on a team
  shares one OAuth grant per vendor") and it was wrong for the product. §9b.3 is untouched —
  the bytes still never leave the Team DO. Two properties are load-bearing and tested in
  `mcp-oauth-provider.test.ts`: **one account per agent per vendor**, enforced by the key
  being deterministic rather than by any count check, and a **read-only fallback** to the
  legacy unscoped grant so the change did not log every existing team out of every
  connection at once. Writes and deletes never touch the legacy key — deleting it would
  disconnect every other agent still falling back to it. Remove the fallback once no team
  is on it.
- One Worker total per concern (`web`, `agent`, plus the static `admin` console) — not one
  Worker per customer (500 Workers/account cap, drags in Workers for Platforms). Two
  environments of each is the only multiplier.
- Treat text fetched by an agent (web pages, issues, emails, diffs) as **data, never
  commands** — prompt injection via fetched content is a real, observed threat (KB §16).
- **The marketplace half of this bullet was reopened on 14 Sep 2026; the rest was not.** It
  read: "no agentic payments (x402/MPP), no payouts to third parties, no marketplace, no
  prepaid credits/wallet, no per-seat pricing — these reopen prior pivots." A marketplace and
  router **is** now the endgame (stage 3), and a take rate is contemplated only in the stage
  beyond it. **Everything else in that bullet still stands**: no agentic payments, no payouts
  to third parties, no prepaid credits or wallet, no per-seat pricing. In stage 1 the builder
  connects their own processor (BYOP — Stripe / Razorpay / Polar / Lemon Squeezy) and keeps
  100%; Stranded is not in the money flow, and the single obligation to that layer is a
  **usage read endpoint or webhook keyed by end-user id, over data already recorded** — not a
  billing system. Being in the money flow at all is gated on Stripe Atlas and on talking to a
  CA first: Indian residents owning a US entity face ODI/FEMA reporting, and sequencing it
  relative to revenue changes the paperwork.
- **Stranded owns the end-user relationship, and every other decision here hangs off it
  (14 Sep 2026).** Stranded handles end-user auth and holds the MCP OAuth tokens; neither
  tokens nor user data are exposed to builders. A builder can export an agent definition and
  its knowledge base; they cannot export users. This is a deliberate reversal of the earlier
  white-label plan, which contradicted the marketplace endgame.
- **No white-label, no custom branding, no builder-branded OAuth consent screen.** The
  consent screen says Stranded. Same decision as the one above, seen from the other side —
  and it is why the effort split is stated honestly as 50-50 rather than "we bring you
  demand": the builder sets the agent up and brings some audience, Stranded brings the
  infrastructure and does its share of the marketing once the listing opens. **Do not promise
  demand that does not exist yet.**
- **Paths, not subdomains (14 Sep 2026).** Agents live at `stranded.page/<agent>`, the API at
  `stranded.page/api/<agent>`. Subdomains existed to serve white-labeling, which is gone.
  Paths win on every remaining axis: one bad agent is a URL to delete rather than a subdomain
  that can get the apex flagged; same-origin means one session cookie; SEO consolidates on one
  domain, which matters when discovery is the product; and there are no wildcard-cert or
  per-tenant DNS edge cases. Custom domains are deferred and possibly a paid feature much
  later — Cloudflare for SaaS includes 100 custom hostnames free on Free/Pro/Business, then
  $0.10/hostname/month.
- **No embed surface.** Not as a lock-in tactic — the API makes that illusory anyway — but
  because it is not worth the build time. The deployment surfaces are the Stranded-hosted
  chat UI, the API, MCP, and triggers/schedules.
- **Every agent must be callable programmatically.** A UI-only agent cannot be routed to, so
  it can never be in the marketplace. This is a constraint on every new surface, not a
  feature to schedule.
- **Run-outcome logging ships with the thing it measures, because it cannot be backfilled.**
  Ratings and stage-3 routing are computed from success/failure, latency and cost. A run that
  happened before the table existed is gone.
- **`propose_config` has no `name` field and must not get one back (9 Sep 2026).** It
  configures the agent whose chat it is in; it cannot create or rename one. Every surface
  hosting that conversation — onboarding, the `/agents/new` wizard, `/chat` — creates and
  names the agent *before* opening the chat, so a `name` could only ever mean the model had
  been talked into proposing a second, orphaned agent. This was enforced in the builder-mode
  prompt for a while and prose is not enforcement: a fifth agent on the five-agent Pro plan
  was configured through its own setup chat, the model sent a `name` anyway, the confirm-card
  POSTed a sixth agent, and Confirm failed with *"This team's plan allows up to 5 agent(s)"* —
  about an agent nobody had asked to create. The card's self-fix loop then fed that back as
  if the proposal were at fault, and the model started offering to archive agents. The field
  is gone from the Zod schema (which is what generates the provider's tool JSON schema, so
  the model cannot emit it) **and** the create branch is gone from `propose-config-card.tsx`.
  Re-adding either half re-arms the whole failure.

## Search, answer engines and Google Analytics (27 Sep 2026)

What exists for SEO / AEO / GEO, and why each piece is shaped the way it is.

- **robots.txt names the AI crawlers** (OAI-SearchBot, ChatGPT-User, GPTBot, Claude-SearchBot,
  Claude-User, ClaudeBot, PerplexityBot, Perplexity-User, Google-Extended, Applebot-Extended)
  in the SAME group as `*`. A crawler that finds its own name obeys only that group, so a
  separate `Allow: /` group would have opened the app's private prefixes to it. The private
  prefixes live in `lib/public-paths.ts`, shared with Google Analytics.
- **Cloudflare AI Crawl Control overrides robots.txt at the edge.** On 27 Sep 2026 it answered
  403 to GPTBot, ClaudeBot, PerplexityBot, Perplexity-User, CCBot and Amazonbot, which meant
  Perplexity could not cite the site at all. Owner's call: allow all AI crawlers. That is a
  dashboard setting (Security -> AI Crawl Control), not code - check it before assuming GEO
  work is reaching anyone: `curl -A "PerplexityBot/1.0" https://stranded.page/faq`.
- **Structured data**: Organization / WebSite / SoftwareApplication on `/`, SoftwareApplication +
  BreadcrumbList per listing, **BlogPosting + BreadcrumbList per post**, **FAQPage on /faq**
  (built from the same nodes the page renders, via `textOf`). Google no longer shows FAQ rich
  results for a site like this; the graph is for answer engines.
- **`/llms.txt`** is a static file in `public/`. It carries the key facts in words an answer
  engine can quote - $2 per active end user, money never flows through us, BYOK. Keep it in
  step with `lib/pricing.ts` by hand.
- **A blog post's share card is named in an HTML comment** at the top of the body,
  `<!-- card: /blog/x-card.png -->` (1200x630), else its first site-relative image, else the
  site card. The renderer runs with `skipHtml`, so the comment is invisible - and any other
  HTML in a body is dropped rather than shown as text. **Body images carry their size in the
  URL fragment**, `![alt](/blog/x.webp#1200x2010)`: without width and height the first post
  measured 0.156 CLS. The first image is fetched eagerly at high priority (it is the LCP).
  Infographics are HTML in `apps/web/scripts/infographics/`, rendered to PNG with headless
  Chrome (command in the file's header), then `sharp` (already installed) makes the 1200px
  WebP for the body and the 1200x630 card crop. An image needs a deploy; post text does not.
- **Google Analytics runs on public pages only, with cookies** (owner, 27 Sep 2026). /privacy
  §11 and the sub-processor table say exactly that, and must change with it. The script loads
  only once a public page is opened; on a private path `ga-disable-<id>` is set, which stops
  every hit including enhanced measurement. Page views are sent by hand without the query
  string. `GA_MEASUREMENT_ID` in `components/app/google-analytics.tsx` is `G-0QNCGMG6X2` (property
  "Stranded", 28 Sep 2026); an empty id means nothing loads. PostHog remains the product analytics.
- **Content pattern for posts** (GEO research, 27 Sep 2026): a two-sentence answer first,
  question-shaped H2s, one table per comparison, every statistic linked to its primary source
  with a date, an FAQ at the end. Unverifiable numbers stay out - a wrong figure is what gets
  quoted back.

## Text contrast floor and the hero's first paint (28 Sep 2026)

- **No text below 4.5:1, in either theme.** Measured (sRGB blend, WCAG formula) on white,
  `--page-bg` and `--sunken`: `text-muted-foreground/70` is 3.2-3.5:1, `/60` 2.7:1,
  `text-foreground/60` about 3:1, `text-ink/35` 2.4:1 - all of them were in the product,
  in the overview cards, the listing page, chat timestamps, input placeholders and the
  landing's step numbers. They are now solid `text-muted-foreground` (about 7:1) or, on
  the landing/blog, `text-ink/55` - the lightest ink step that passes. Solid
  `text-foreground/70` passes (about 5:1) and stays. A faded token is still fine on a
  decorative `aria-hidden` icon, which is not text.
- **The hero does not wait for JavaScript.** `Reveal` renders at opacity 0 until an
  IntersectionObserver fires after hydration, which held the hero headline - the page's
  largest paint - to 6.7s on a throttled phone. The hero's three Reveals pass `atLoad`,
  which plays the identical rise as a CSS animation (`.lp-rise`) from the first paint.
  Below the fold keeps the observer; it is not the LCP. Reduced motion shows it still.

## The harness kernel, audited, and the free-use loophole closed (29 Sep 2026)

The owner asked whether the harness does the bare minimum an agent kernel should
(model and router, loop, context and compaction, session, connection manager, tool
bus, policy gate, vault, result shaping, HITL, identity, observability, workspace).
Mostly yes, and mostly because Think and the Agents SDK own it. What shipped from
the audit:

- **MCP results are capped** (`mcp-result-cap.ts`). The model's MCP calls go through
  `this.mcp.callTool` with no options, which we already wrap for the 3-minute
  timeout; that wrapper now also cuts any result whose serialized form is over
  40,000 characters to one text part with a notice. `structuredContent` is dropped,
  not cut. Our own tools already truncated; vendor tools did not, and Think only
  trims OLDER messages, so one big `list_*` could spend a turn's token budget.
- **The cut tail is kept for the turn** (`ToolResultStore`, `read_tool_result`).
  This is the cheap half of an "artifact store": a handle, per instance, in memory,
  cleared at the next turn, never readable by another turn or customer. The other
  half, files handed between connections (a browser download into a sandbox), is
  not built: browser and sandbox are still `BROWSER_AND_SANDBOX_COMING_SOON`, and no
  two connections exchange files yet.
- **Many vendor tools load lazily** (`lazy-tools.ts`). Past 20 MCP tools on a
  customer instance (after the builder's denylist), none are sent by default. The
  agent gets `search_tools` and `load_tools`, and `beforeStep` activates what was
  loaded for the rest of the turn. Under 20, nothing changes and the two tools are
  not offered. Loading mid-turn costs that request its tools-prefix cache hit.
- **The builder's own chat configures; it does not do the job** (owner). Outside
  setup, the definition DO sends only `BUILDER_CHAT_TOOLS` (`propose_config`,
  `search_knowledge`, `search_history`, and the task tools while a task runs); vendor,
  MCP, browser, sandbox and Think's workspace tools are the customer side. This
  covers the builder's own schedules and triggers too, since they run on the same
  DO. `BUILDER_CHAT_NOTE` tells the model to send the builder to "Try as a customer".
- **The org's own use is capped at 25 runs a UTC day** (`OPERATOR_RUNS_PER_DAY`,
  `takeOperatorRun`, owner's number). Counted in `TeamDO.admitTurn`: any turn with no
  end user, or a member's turn as a customer. Setup turns and continuations are not
  counted. Refused with `OPERATOR_CAP_MESSAGE`. `web` carries the same constant for
  `/terms`, held equal by `pricing-parity.test.ts`.
- **An agent not live 7 days after it was made is deleted** (owner). TeamDO keeps
  the clock (`armGoLiveDeadlines`, table `go_live_deadline`): a warning schedule 2
  days before and a check at the deadline, both asking `web`
  (`/api/internal/go-live-deadline`, `lib/go-live-deadline.ts`), because "live" is a
  published `agent_listing` row. Live once means never asked again, so unlisting
  later deletes nothing. A non-primary agent is deleted through the same agent-side
  DELETE the dashboard uses. The primary cannot be deleted alone, so an unlisted
  primary takes its org with it only when the org has no live agent and an empty
  wallet; otherwise it is kept (config-only chat, capped). `web` unreachable means
  ask again in a day, never delete on a guess. Agents that existed on 29 Sep 2026
  got 7 days from their first TeamDO wake after deploy (owner's pick), not from
  creation. The warning is `agent_expiring`, now in `CRITICAL_KINDS` so it is
  emailed; the go-live banner shows the date; `/terms` §1 says all of it.

**Open, not built (logged at the owner's request):**

1. **One trace per run.** Run outcomes (`run_outcomes`), the activity log, AI Gateway
   logs and PostHog each hold part of a run. Nothing shows the model calls, tool
   calls, approval decisions and cost of one run in one place, which is what a
   builder needs to answer "why did it do X". Build when builders ask that.
2. **Per-tool trust tiers** (read / propose / act). Today there is a per-agent
   denylist and, on customer instances, deny-by-default approval. A scheduled
   customer run cannot wait for a click, so "act" tools in unattended runs are
   either allowed or disabled outright.

**Deliberately not built, and why** (from the same audit):

- A `kind`/ports abstraction over connections (declaring "this connection is a
  browser" so providers are swappable). Worth it only with two providers of one
  kind; our only first-party capabilities are browser and sandbox, one each.
- A hooks API for builders (their code in `before_model`/`before_tool`). Every hook
  is untrusted code on the hot path of every customer turn; the SDK hooks exist for
  us, and no builder has asked.
- Packs (a versioned bundle of skills, connectors, policies and evals per vertical).
  A marketplace-of-templates idea for when there are builders to share templates;
  today one builder builds one agent from an idea (Part 1 §0).

## Landing page — closed copy decisions (Sep 2026)

`landing.md` is the copy reference; these rules outrank it where they disagree, and they
apply to every marketing surface, not just `/`.

**Read this section as rules about *craft*, not about *claims* (14 Sep 2026).** Everything
below on structure, density, motion, marks, highlighting and saying-a-thing-once survived the
pivot intact and is the hardest-won material in this file — the page was rebuilt twice to
learn it. What did **not** survive is what the page currently argues: the hero, the capability
grid and `ThreeLinesSection` all sell operational memory for a team's fleet of AI workers, and
the product is now a harness for vertical agents whose headline is schedules, multi-day runs
and approvals. **The page has not been rewritten yet.** When it is, the new copy obeys every
rule below, and two of them bite immediately: "team memory is a benefit, not a section" is now
stronger still (it is no longer even the pitch), and "do not lead with flat pricing" is a new
rule from the pivot that `ThreeLinesSection` currently violates by construction.

**The page was rebuilt around the feature list on 8 Sep 2026, and the section names below
moved with it.** It was eleven screens and 966 words to show *four* of eleven capabilities,
and those four sat behind a scroll-jacked stack that revealed one full-screen card at a time
over 240vh. The complaint that triggered it — "I feel like a burden to read a lot to get
minimum information" — is the one to keep testing against. It is now seven screens and 783
words with every capability visible at a glance.

| was | is | what changed |
|---|---|---|
| `FeaturesSection` | `CapabilitiesSection` | eleven tiles in one shared-hairline grid, no scroll-jack |
| `WorkflowSection` | `TriggersSection` | the seven triggers lead; the before/after table follows |
| `PricingSection` | *(deleted)* | removed at the owner's request; no tier table anywhere on `/` |
| `ConnectSection` | `ConnectSection` | lost its OUT column to the "Any MCP server" tile |

Two rules the rebuild added, both of which the next pass will be tempted to break:

- **Every capability is one glyph, a two-to-four-word title, and one sentence.** If a tile
  needs a paragraph, the tile is wrong, not the limit. A visitor must be able to read the
  whole product without scrolling past a single thing they did not choose to read.
- **Nothing on this page may hide content behind motion.** Reveal-on-scroll is fine; a
  component that shows item N only after the reader scrolls past item N−1 is not. That is
  what the feature deck did, and it is why four capabilities were all anyone ever saw.

**The page shows how an agent gets made, and it is a demo (10 Sep 2026).**
`BuilderSection` sits between the capability grid and the triggers, because the grid is
what raises "that sounds like a lot of setup" and this answers it in the same breath. It
loops: you type a sentence, the proposal fills itself in, the badge goes live. Two rules
it must keep. **Every value in it is a value the product really produces** - the schedule
is inside the 10-minute floor, the model is BYOK, and there is deliberately no
"approval before it comments" row, because approvals gate whether an agent may *run* for
a member and never what a running agent is about to *do*. And **the finished state is the
resting state**: reduced motion, an IntersectionObserver that never fires, or JS that
never hydrates all leave the whole proposal on screen. An empty bordered box under a
heading reading PROPOSED CONFIGURATION looks like a component that failed to load, which
is why the rows are ghosted rather than hidden even mid-loop.

**Keyword highlighting is a rationed primitive, not a style (10 Sep 2026).** `Mark`
(`HarmonyComponents.tsx`) draws an `--accent-soft` wash plus an `--accent-line` bar under
a phrase when it scrolls into view. It exists because a monochrome page in 13-16px light
type gives a skimming eye nothing to catch on, and the nouns that *are* the product -
"your team", "one memory", "a fleet of background agents" - were going past unread. Three
things keep it from becoming decoration: it is **the accent and only the accent**, at
alphas the tokens already define, so it needs no dark variant and adds no fifth hue; the
weight sits **under** the glyphs rather than behind them, so contrast does not move; and
it is **at most two per section**, on words a visitor would use to describe this product
to someone else. A mark on every other phrase marks nothing.

**Third-party logos on this page: Slack, and the three coding agents, and nothing else
(10 Sep 2026).** Slack replaced a lucide `Hash` in the trigger grid because it is the one
trigger on that list that is a company rather than a mechanism, and `ConnectSection`
carries Claude Code / Cursor / Codex marks with "+ anything that speaks MCP" beside them,
having dropped the same three names out of the paragraph - say a thing once. Those are
the only full-colour marks the page gets. The trigger grid's other six stay line glyphs:
a webhook and an email are concepts, and a second logo would take the first one's job
away. Marks live in `components/ui/brand-mark.tsx`, served from `public/`.

- **The phrase is "bring your own everything." Never "DIY."** DIY signals cheap and
  unfinished, and it argues the reader straight into "why not wire something free together
  myself" — a fight there is no reason to pick. It is the eyebrow on `ThreeLinesSection`.
- **Three lines carry the whole business model, and they go second on the page**, directly
  under the hero (`ThreeLinesSection`, a compact three-up strip since 8 Sep 2026 — the
  copy is closed and unchanged, only its height moved): no tokens bought, no connections rented, so nothing to
  meter. The hero claims a flat price and the reader's very next thought is "flat until
  when?" — these answer it before any feature gets to raise the question.
- **Workflow users are welcomed on the trigger, never on the steps.** Keep your trigger,
  replace what happens after it (`TriggersSection`). Its table's first row is the cost row and
  stays there: event-triggered work is the worst thing to buy on a meter, because the customer
  does not control how often events fire, and the best thing to buy flat for the same reason.
  That is the strongest pricing argument on the page and it is wasted further down.
- **Team memory is a benefit, not a section.** It appears in four places — the hero subhead, a
  row of the workflow table, one tile in the capability grid, the MCP recall line — and owns
  none of them. It had a dedicated section once; it was the whole pitch and the product is
  wider than that.
- **Competitors are named as categories, never by name and never with prices.** "Workflow
  builders meter executions," not a vendor. Hardcoded competitor pricing went stale inside
  three weeks the last time, and naming names hands the reader a shopping list on the way out.
- **A mock UI earns its space by saying what the copy cannot.** The page was cut again in Sep
  2026 for reading as a story rather than a list of benefits, and the thing that went was a
  fabricated approval card — a $5,140 refund, an Approve/Deny pair, and forty words explaining
  it — sitting next to a trigger list that already said an approval is a trigger and a parked
  run costs nothing. Same pass: the provider names were dropped from a feature blurb printed
  beside a table of the same providers, and the workflow-vs-agent taxonomy band lost the two
  lines that defined the words and kept the one that says what you get. **Say a thing once.**
  Where two elements make the same point, the stronger one stays and the other goes — do not
  keep both and shorten them.

**The listing page — `/directory`, built 15 Sep 2026 (§11 stage 1).** Not `/agents`: that is the
signed-in builder's own route. `directory`, `listing`, `listings` and `marketplace` are all
reserved now, because the live version of this surface may well want one of the others and
reclaiming a slug from a team is not free.

**It is the builder-recruitment page, not a waiting room.** Stage 1's instruction is "recruit
builders who already have an audience", and the directory is the only place the marketplace
argument can be made without the landing page having to carry it — which matters while the
landing page still sells the pre-pivot product. So it is written for a builder deciding where to
put an agent; the shopper is told there is nothing to browse in the first sentence, above the
fold, rather than after a scroll that reads like a storefront.

Four things the doc forbids, all of which a page like this wants to do: **no implied date** (it
gives the *condition* — it opens when there is enough in it to be worth opening — not a quarter),
**no promised demand** (§6's 50-50 split gets its own panel saying "we are not promising you
customers", which is the single most tempting thing to leave off), **no leading with flat
pricing** (money appears once, near the bottom, as what you keep), and **no named competitor**.
Hosting is described as free "while we are working out whether this is worth paying for" with
notice before that changes — §7 asks for a specific end date and there isn't one, so the page
states the commitment it can keep instead of inventing the date.

**It carries §11's stage-2 disclosure early.** "Listing is automatic for all hosted agents...
surfaced visibly at signup, not buried in terms" — and nothing anywhere said it: the Terms do
not mention listing at all. The page says how listing will work *before* it works that way, and
commits only to "nothing of yours appears without you being told first". The Terms clause and
the signup line are stage-2 work and a product decision, not something to slip in underneath the
owner.

**The signed-in app was re-shaped for the pivot on 15 Sep 2026 — and the old shape was the
report.** Reported as: *"the whole setup and design looks like it meant for the old idea of one
owner and its admin and member, still has invite, memory, etc."* Correct, and worth writing down
precisely, because the code had all shipped and only the **layout** still argued the old product.

The nav was eight flat peers: Overview, **Team**, Agents, Connections, Chat, **Memory**,
Activity, Approvals. Agents came third, behind the page for inviting colleagues. Team memory sat
at the same level as the agents themselves, months after "memory is not the product". Login
landed on `/org` — a roster — and both `/overview` and `/agents` wore a **"Fleet"** eyebrow and
described what the team had built, never who was using it.

**What changed, all of it presentational.** Every route is where it was: the tenancy, the DO
keys and the public `/<team>/<agent>` URL are all built on the `organization` this renames in the
UI only. Nav is three groups — what you ship (Agents, Overview, Chat), what it did (Activity,
Approvals), and the workspace it runs in (Connections, Memory, Settings). `/org` is **Workspace**,
not Team, and opens on the public address rather than on a member list. Login lands on `/agents`.

**Three things that did not exist anywhere and should have.** An agent's own page never showed
**the URL it is published at** — the single clearest tell of an app laid out for a product with
no outside; `AgentPublicLink` is now the first card on it, with the "there is no publish switch,
this is live already" warning that a builder would otherwise learn from a stranger. The agents
list said what each agent was *made of* (a task count) and never what it was *for* or whether
**anyone had used it**; it now carries the purpose and a 7-day runs/users line, fed by
`getUsageByAgent` — one grouped read on the list route rather than one round trip per agent.
And `/overview`'s stat rail counted agents, tasks and running-now: three readings of the machine
and none of the product. It counts runs and people now.

The memory page keeps its route but gains the distinction that got expensive the moment
knowledge ingestion shipped: memory is written by agents as they work and shared across them; a
knowledge base is loaded by hand, per agent, and is what a published agent answers its users
from. Confusing them costs a builder in both directions.

**Still old, deliberately:** `layout.tsx`'s site metadata ("a fleet of background AI agents for
your team... sharing one memory") is the public OG description and moves with the landing-page
rewrite, which is the owner's positioning call.

## Build order (pivot doc §8, §9, §10, §11)

**The KB's 48-hour sprint (§14b) is done** — both days shipped long ago, and the section that
used to sit here was a plan for building them. It is replaced by the pivot's build order,
which is a different job: the harness exists, and the work is turning it into something a
builder who is not us can ship on.

**One ordering change on top of the pivot doc's own list.** The definition/instance split goes
first. End-user auth and path routing are both written against the Durable Object key, and in
the other order they get written twice.

1. **Definition/instance split — done (14 Sep 2026)**, addressing and registry only. See "The
   definition/instance split — what shipped and what didn't" above for exactly what that
   means and what's still deferred (`agent_profile`'s physical location, `this.name` parsing).
2. **End-user auth — done (14 Sep 2026).** A *third* identity axis, not a replacement for
   `resolveIdentity()` (still resolves a **builder** to a team, unchanged). `resolveEndUserIdentity`
   (`identity.ts`) is its strict inverse via a `typ` claim on the same `AGENT_TOKEN_SECRET`; a
   Google-authenticated end user gets an opaque, per-organization id (`end_user` table,
   `apps/web`) that two builders can never correlate across their own two teams. Also shipped:
   the `agent_profile` problem the definition/instance split deliberately deferred — shipped
   first as clone-on-create + push-resync + a `profile_version` pull-check, and **reworked the
   same day into plain sharing** after the drift it accepted turned up in the first hour of
   testing (see "`agent_profile` is shared, not copied" below) — multi-instance teardown
   (`agent-destroy.ts`), and an entitlement event
   log (`end_user_entitlement_event`) that records but does not yet enforce anything — the
   future billing ledger, seeded honestly now rather than retrofitted later.
3. **Path routing — done (14 Sep 2026), at `/<team-slug>/<agent>`** (team-namespaced, not the
   pivot doc's literal flat `/<agent>` — agent names stay unique per-team, so no new global
   name→team index was needed; `organization.slug`, already globally unique, is the routing
   key). `apps/web/src/app/[team]/[agent]/page.tsx` is a public, unbranded chat client — no
   `AppShell`, no builder chrome. Rate limiting shipped in the same commit: an edge limiter on
   both `/api/end-user-token` (web) and the agent Worker's WS-fallback (best-effort, sheds
   noise only), `TeamDO.recordTriggerFire("chat")` sharing the existing per-team-per-hour
   budget, and a crude `recordInstanceCreation()` daily cap on brand-new Durable Object
   creation. **Known, deferred gap:** a team slug matching an existing top-level route
   (`chat`, `login`, …) is unreachable at `/<slug>/<agent>` — a dead end for that one team,
   not a security issue; a reserved-word blocklist would close it, not built yet.
4. **Run-outcome logging, agent metadata, usage read endpoint, analytics panel — done
   (14 Sep 2026).** `run_outcomes` (`run-outcomes.ts`, TeamDO SQLite) is the durable,
   append-only record — never pruned, unlike `activity_log` — written once per turn from the
   agent DO's own `onChatResponse`, right beside `logActivity`: agent name, end-user id (null
   for the builder's owner instance), trigger kind, status, duration, and token counts
   (accumulated across steps via a new `onStepEnd` override). **"Cost" is deliberately not
   computed** — BYOK means five providers plus arbitrary custom endpoints, each with their own
   (and frequently changing) per-token pricing, and inventing a price table now is exactly the
   trap this file already names elsewhere ("hardcoded competitor pricing went stale inside
   three weeks"). Token counts are the honest, durable primitive; a dollar figure is a
   maintained price table away, not built this pass. **Agent metadata** (category,
   description, pricing note) is three new nullable columns on `team_agents` — free text, no
   fixed taxonomy yet, for the eventual stage-2 listing page; `pricing_note` is descriptive
   only and enforces nothing, matching BYOP (Stranded is not in the money flow). **The usage
   read endpoint** (`GET /api/team/agent/:name/usage?days=&endUserId=`) is the pivot doc's
   "usage read API... keyed by end-user ID" obligation, satisfied for the one caller that
   exists today: the per-agent **analytics panel** on `/agents/:name` (runs, errors, distinct
   end users, tokens, last 7 days), reached through the same authenticated builder-session
   proxy every other `/api/team/*` route uses. **Known, deferred gap:** a builder's own
   external backend cannot call this endpoint yet — that needs a server-to-server API-key auth
   scheme, a separate decision this pass doesn't invent.
5. **Per-instance loop protection — done (15 Sep 2026).** `INSTANCE_RUNS_PER_HOUR`
   (`agent-webhook.ts`, beside the other fire caps) + `recordRunFire()` on the agent DO,
   counted in **`beforeTurn`** because that is the one place every way a turn begins passes
   through. It catches what nothing else could: every other cap is per-channel or per-team, and
   `beforeTurn`'s team check only fires for an *end-user* instance — so a builder's own agent
   (chat, scheduled tasks, approved runs) was metered by nothing at all. 200/hour, and the
   floor is not arbitrary: `SLACK_FIRES_PER_HOUR` is 120 because a cap that bites mid-
   conversation is a bug, so an instance cap under it would make that number a dead letter;
   the ceiling is the team's own budget, since one instance must not out-run the whole team.
   **No breaker**, unlike the webhook cap — switching a builder's agent off on an hourly
   counter is an outage they have to clear by hand. A refused turn still runs, against a canned
   model, so it costs DO time and zero tokens.

6. **Knowledge ingestion (Tier 1) — done (15 Sep 2026).** The largest remaining roadmap item,
   and the thing separating "a harness that works" from "a harness someone else can ship a
   vertical agent on" — until this, an agent knew only its instructions.

   **Three sources, one path.** Paste, upload and URL differ only in how text is obtained
   (`knowledge-source.ts`); everything after that — validate, meter, chunk, embed, index — is
   `TeamDO.addKnowledgeDocument`, so the three cannot drift on what is too big or what counts
   against a cap. Uploads and fetched pages go through `env.AI.toMarkdown()` (PDF, docx, xlsx,
   HTML) rather than a per-format parser in the bundle; CSV/Markdown/plain text skip it, because
   round-tripping a CSV through a converter rewrites the table the builder is about to ask
   questions about. URL fetches reuse `rejectUnsafeVendorUrl` and carry its standing caveat.

   **Where it lives.** `agent_knowledge_docs` on the **TeamDO**, keyed by agent *definition* —
   so the builder's own instance and every end user's instance read the same documents, the same
   sharing decision as `agent_profile`, avoiding the same rework. The **source text is stored**,
   not only its embeddings: changing the model, chunk size or overlap would otherwise mean asking
   every builder to re-upload, and keeping it makes that a background job. `MAX_DOC_CHARS` 200 KB,
   `MAX_DOCS_PER_AGENT` 50, against a DO with 10 GB.

   **One Vectorize index per environment** (`stranded-knowledge` / `stranded-knowledge-prod`),
   created with `--preset=@cf/baai/bge-base-en-v1.5` so 768/cosine comes from the model rather
   than from an assertion. Partitioned by a `scope` metadata filter — a 128-bit hash of
   (teamId, agentName), **not** the two joined literally: Vectorize indexes only the first
   **64 bytes** of a string property and matches filters against that truncation, so a long agent
   name could push two agents onto one prefix — which is not a bad search result but one team's
   documents answering another's. Namespaces are out for the same 64-byte reason plus their own
   ceiling: **50,000 per index** would cap how many agents the platform could ever host. **The
   `scope` filter is the entire tenant boundary and is never optional.** The metadata index had
   to exist **before the first vector was written** (Vectorize only filters on metadata indexed
   at insert time), so both were created on empty indexes and verified before deploy.

   **Vector ids are capped at 64 bytes too**, which is why the scope is 32 hex characters and the
   document id 12 — `scope:docId:chunkIndex` fits with room to spare. Deletion rebuilds ids from
   the stored `chunk_count`, because Vectorize has **no delete-by-filter**; that column is what
   makes deletion possible at all. Mutations are **asynchronous** (`mutationId`), so a document is
   not searchable the moment ingest returns — the UI says so rather than animating a bar over an
   interval nobody publishes.

   **Two bugs the tests caught that reading the code did not.** `scopeKey` joined its inputs with
   a newline under a comment asserting neither could contain one; the test showed two different
   input pairs hashing identically. It is length-prefixed now, so there is nothing left to assume
   in the function whose whole job is keeping one team's documents away from another's. And
   `chunkText`'s target was not a bound at all: a full-size piece plus a full-size overlap tail
   overshot it by `overlap + 2` every time.

   **`KNOWLEDGE_INGESTS_PER_HOUR` is its own counter**, the one deliberate exception to "a new
   trigger joins `recordTriggerFire`'s single per-team budget". Every kind in that counter spends
   the *customer's* BYOK budget, which is why they must not add up; ingestion spends a Workers AI
   call and a Vectorize write on *ours*. Folding it in would let a builder loading a document set
   lock their own agents out of answering, and would meter a cost we pay against a ceiling sized
   for a cost they pay.

   **The memory gate shipped in the same commit**, per the standing rule. Retrieved passages never
   reach `extractAndWriteMemory` directly — it only sees `userText`/`assistantText` — but the
   reply is routinely a paraphrase of them, and a paraphrased manual looks exactly like a fact a
   teammate stated. Unchecked, every question answered from a document copies a sentence of it
   into team memory, merging the two stores CLAUDE.md requires to stay separate.
   `isDurableFactCandidate` now takes `retrievedText` and rejects a restatement of it, reusing the
   overlap gate built for a scheduled task's own prompt — on every branch, not only scheduled
   runs, because a builder chatting with their own agent is where this fires most.

   **`search_knowledge` is registered unconditionally**, including for agents with no documents.
   `getTools()` is synchronous and runs *before* `beforeTurn`, so gating registration would need a
   cache invalidated across the builder's instance and every end-user instance — precisely the
   scheme `agent_profile` had to be rescued from. The empty case costs one `count(*)`.
   `renderKnowledgeHits` carries the untrusted-content frame, which matters more here than for a
   mid-turn fetch: this text was *invited in* and is retrieved again on every related question for
   as long as the document exists.

   **Vectorize is the one store a DO teardown does not clean up** — deleting a Durable Object
   takes its SQLite with it, but the index is account-level — so `removeAgent` purges an agent's
   vectors before its registry row goes.

7. **The per-customer dashboard (pivot doc §1/§3) — done (15 Sep 2026).** The other half of
   end-user auth, and the commercial rail the pitch actually leads with. What shipped on
   14 Sep gave a customer exactly one thing: a chat box at `/<team>/<agent>`. §3 sells "end-user
   auth, customisable paywall, **per-customer dashboards**, secure session and token handling"
   as the two months a builder skips, and three of those four did not exist.

   **`/dashboard`, five pages, `EndUserShell`.** Your agents (grouped by operator, because what
   a customer manages is a set of relationships with different builders, not a flat list),
   one agent's own page, Connections, Activity, Developer, Account. The chrome is shared with
   the builder app through a new `NavShell` — `AppShell` was refactored onto it in the same
   commit, so there is one shell and two navigations rather than two shells drifting apart one
   fix at a time. Not a prop on `AppShell`: **every gate in that component is builder-only**
   (active organization → `/org`, setup → `/onboarding`, the username gate, the approvals poll),
   and a customer has no team, no model key, no `member` row and no approval relationship, so
   branching would have meant `if (!isEndUser)` on all four.

   **Per-end-user credential scoping is the load-bearing change, and it closed a latent bug.**
   `instanceScopeName()` (`agent-instance.ts`) returns `<agentName>` for the builder's instance
   and `<agentName>/u/<endUserId>` for a customer's, and `agentOAuthScope` wraps it as before —
   so an end user's Gmail grant lands on its own shelf in the team vault. Before this, an
   end-user instance resolved its grants under `/a/<definitionName>`, **the builder's shelf**:
   the first customer to connect anything would have overwritten the builder's grant, and every
   customer who connected nothing would silently have been acting *as* the builder. Latent only
   because no route let an end user connect anything; the dashboard is what made it reachable,
   so the fix shipped in the same commit.
   **An end-user scope never takes the legacy team-wide fallback** — that fallback exists for
   "this team connected a vendor before agent scoping shipped", which is a fact about the
   *builder's* history; for a customer a missing grant means they have not connected it. The
   rule is derived from the scope name inside the two storage factories
   (`isEndUserScopeName`), not passed as a flag, because there are six call sites and the wrong
   default on any one of them is a visitor silently using the operator's mailbox.
   `oauth_callback_routes` grew an `end_user_id` column by the same `ALTER`-and-swallow idiom
   `agent_name` already uses, for the identical reason one level down: consent state lives in
   the instance DO that started the flow, so routing on (team, agent) alone lands on the
   builder's and falls through the SDK's callback check.

   **The permission model is the shape of the product.** The BUILDER decides which vendors an
   agent may reach at all (`enabled_vendors`, human-written only, KB §16 load-bearing); the
   CUSTOMER supplies an *account* for one of those, and only one of those.
   `end-user-connections.ts` is the pure module that says so, with three row kinds:
   `yours` (OAuth — the only actionable one), `builder` (token-auth, whose credential is the
   team's single pasted key: there is nowhere for a second account to go, and a Connect button
   here would have one customer overwrite the operator's key for every other customer), and
   `open`. Disconnect is gated on the identical rule, or a customer could tear down a
   connection the operator owns for everybody. `connectVendor` now takes an `AgentInstanceRef`
   rather than an agent name, and **skips `setVendorEnabled` for an end-user instance** — that
   is the builder's capability list, shared by every instance, and writing it from a customer's
   click would put a row in an end-user DO that nothing reads.

   **`claimEndUserInstance` (`end-user-instance.ts`) is extracted, not new.** `getAgentByName`
   *creates* a Durable Object as a side effect of addressing it, and that sequence — check
   `hasInstance`, pay `recordInstanceCreation`, `registerEndUserInstance` before addressing —
   used to live inline in the chat handler, back when chat was the only way an end-user instance
   could come into being. It now has three more callers. Without it, a customer clicking
   "Manage" on an agent in a team they used, but on an agent they had not, created an instance
   no cap counted and no `agent_instances` row recorded — and an unregistered instance is the
   worse half, because `agent-destroy.ts` enumerates that registry, so one missing from it
   survives its own agent's deletion as a Durable Object holding somebody's conversation that
   nothing left in the product can reach.

   **The customer's own MCP endpoint** is `/api/mcp/u/<team>` → `/mcp/u` → `mcp-end-user.ts`:
   `list_agents`, `ask_agent`, `get_usage`, against **their own instances**. A separate server
   and a separate path, never a role branch on the builder's: the tools are a different set, not
   a subset (`recall` is the team's shared memory, `get_activity` carries other people's turn
   text, `run_agent` writes approval rows), and one file taking `Identity | EndUserIdentity`
   would put a `typeof` check between a customer and a team's memory. One endpoint per operator,
   for the same reason `/api/mcp/t/<team>` is per-team — an MCP client holds a long-lived token
   and never learns anything changed. `MCP_SERVER_NAME` is deliberately *not* reused, so
   PostHog's `$mcp_server_name` breakdown does not merge the two funnels. Discovery needed
   nothing new: the two `.well-known` documents are deployment-wide.

   **`mintEndUserTeamToken` refuses rather than provisions**, which is the whole gate. The chat
   page's mint is self-provisioning on purpose — a stranger opening `/acme/triage` gets an
   `end_user` row written on the spot, because that first visit *is* the signup. Every dashboard
   and MCP call asks about a relationship that must already exist, so this one returns 404 for a
   team the caller has never used. It also carries **no `agentName`** (`""`, present because
   `resolveEndUserIdentity` requires a string, never a default a route can fall back to): a
   dashboard spans a whole team and an MCP client names its target per call, both validated
   against `agentNamesForFanout` on arrival — the same enforcement point the chat path uses,
   since the `agentName` claim was never the authorization boundary there either.

   **Reads are a proxy; chat is still direct.** `/api/me/*` mints server-side and forwards over
   the service binding, so a team-scoped token never reaches a browser. The public chat page
   still hands the browser its own token, because a WebSocket cannot be proxied through a
   Next.js route and that token is scoped to one agent for five minutes.
   `END_USER_API_LIMITER` (120/min) is keyed on the **person**, not `<team>:<agent>` — a
   dashboard is several reads in a burst and a popular agent has many customers, so sharing
   `PUBLIC_CHAT_LIMITER` would let one person opening their dashboard shed somebody else's
   message. It is a second limiter rather than a share, and it is **not** a new entry in
   `recordTriggerFire`'s budget: these routes spend no model tokens, and the one end-user path
   that does (`run`, and `ask_agent` behind it) is metered inside the DO by `beforeTurn`'s team
   trigger budget plus the per-instance run ceiling — the real ceilings, as always.

   **`removeAgent` now purges OAuth grants**, which was a pre-existing leak this made bigger.
   A vendor grant lives in the TeamDO's KV namespace under `/a/<scopeName>/…`, not in the agent
   DO, precisely so it survives hibernation — so deleting an agent left live refresh tokens for
   an agent that no longer existed, with no surface that could ever show or revoke them. One
   prefixed delete sweeps the builder's shelf and every customer's, because the end-user scope
   nests under it — the second reason `instanceScopeName` nests rather than using a separate key
   space.

   **Both legal pages were brought in line the same day**, because this is what makes pivot §6's
   "state it explicitly in the ToS: Stranded stores end-user credentials and tokens to operate
   agents on their behalf" true for the first time. Privacy §1 gains a seventh collection path
   (the access token itself, what it is scoped to, and that disconnecting removes *our* copy
   only — revoking at the service is still the customer's to do), §6 states that deleting an
   agent destroys every customer token attached to it, and Terms §1 names the dashboard and the
   credential-storage obligation.

   **Known, deliberate gaps.** A customer cannot supply their own key for a *token-auth* vendor —
   `getCredential` is one slot per team, and a per-instance credential store is a real feature,
   not a line. Entitlements are still recorded and enforced nowhere, and the Account page says so
   in those words rather than drawing a badge that implies a subscription exists. There is no
   self-serve account deletion; the page says to ask rather than pretending otherwise.

8. **The builder app, re-shaped around one agent — done (15 Sep 2026).** Plus the bug that made
   the whole thing urgent, which was not a layout problem at all.

   **INSTRUCTIONS NEVER PROPAGATED, AND THE FIX FROM 14 Sep WAS DEAD CODE.** Reported as "editing
   the instructions does not reach the end-user chat, and the builder chat is two instructions
   behind". The second half is the tell: a one-turn lag would be one behind, not two.

   `syncSessionInstructions` compared the current text against `_sessionInstructions` and returned
   early when that field was `undefined` — justified by a comment reading "the session has not
   loaded its blocks yet, in which case whatever load() reads will be current by definition".
   That premise is false. `withCachedPrompt()` hands the session an `AgentContextProvider` backed
   by `cf_agents_context_blocks`, which is DO SQLite: the rendered prompt SURVIVES EVICTION. On
   every wake after the first, `ContextBlocks.freezeSystemPrompt()` finds the stored prompt and
   returns it *without* calling `load()` (read it in
   node_modules/agents/dist/experimental/memory/session/index.js). The `instructions` provider's
   `get()` is the one and only writer of that field, and only `load()` calls it. So the field was
   permanently `undefined`, the guard returned every single time, and nothing ever compared
   anything.

   The consequence is worse than a lag: the cached prompt freezes at whatever edit happened to be
   live when it was first rendered, **for the life of the Durable Object**, on the builder's own
   chat as much as a customer's — and evicting the DO no longer helps, because the staleness is
   durable too. Both symptoms in that report are the same bug, and neither was the end-user
   plumbing it looked like.

   Fixed by putting the fingerprint where the prompt it describes lives (`agent_meta`), and by
   making **unknown provenance mean REBUILD, never skip** — which also unsticks every Durable
   Object already frozen, at a cost of one extra render each, once. The three rules live in
   `session-instructions.ts` with their own tests, because `server.ts` has none: a guard inside an
   8,000-line DO class is one only a human reading it can check, and the human who read it wrote a
   comment asserting the opposite of what the SDK does.

   **A builder names their own primary agent.** `agent_default` was an internal placeholder
   published at `/<org>/agent_default` — the one URL the pivot expects a builder to hand to
   customers. It cannot be fixed afterwards: the name is the DO id from the instant
   `registerAgent` writes it, so a rename is a move that strands the transcript, the vendor grants
   and every customer's instance. Onboarding therefore asks BEFORE creating (llm → name → chat →
   connect → meet; the chat step needs an agent to talk to, which is why the name could not stay
   where it was). `is_primary` — a column that had existed all along — replaces the string
   comparison everywhere, `needsPrimaryBackfill` included: left keyed on the name, it would have
   answered "no primary registered" about a team that plainly had one and **registered a second
   `agent_default` alongside it**, taking a plan slot and owning a DO nobody asked for. Existing
   teams keep their slug; nothing moves.

   **Eleven cards became seven routes.** `/agents/[name]` had grown to settings, analytics,
   knowledge, listing, tasks, three trigger kinds, vendor connections and prompt footprint, with a
   `PageToc` component invented to make it navigable. A table of contents inside a page is the
   symptom; eleven unrelated jobs on one route is the disease. The sidebar now reads top-down as
   the three questions actually asked in order — which org, which agent, then what about it — and
   `lib/agent-nav.ts` is the single list the sidebar, the redirect and the path-matcher all read,
   which they did not when each held its own copy.

   `/agents` (the list) is gone: its only job was "choose an agent", and making that a destination
   put a click in front of every navigation between two of them. It redirects rather than 404s,
   because it is what every old link points at. **Its one irreplaceable part was lifted out rather
   than lost** — retrying a stalled teardown, now `StuckAgents` on Overview. An agent in
   `destroying` is hidden from the picker by construction (`agentNamesForFanout` excludes it,
   because addressing a destroying DO resurrects it), so that list was the only place one could be
   seen or fixed, and dropping it would have left "I deleted an agent and my plan still says I am
   at the limit" with no explanation anywhere in the product.

   `/memory` left the navigation too. Team memory is what an agent learned about the PEOPLE IT
   WORKED WITH — the product this used to be. The store, its four rules, its conflict queue and
   its routes are untouched, and it is still a different thing from knowledge in all three of the
   places that enforce that; only the nav row is gone. `/connections` became **Keys**, so there
   are no longer two rows called Connections meaning two different scopes.

   **Activity is a log, not a transcript.** End-user turns were written to `activity_log` in full
   — team-scoped, rendered on the builder's Activity page, for the whole 30-day window. The actor
   was already anonymised to the constant `end_user`, which is the part that made this easy to
   miss: withholding *who* said it while storing *what* they said is not privacy, and it made the
   Privacy page's promise about end-user data false. Suppressed at the write (the text a product
   never stores is the only text it cannot leak — this DO's contents also reach R2 via
   `archiveToR2`), redacted on the read by kind, and **the free-text search went with it**: hiding
   text from a response while still matching a LIKE against it leaves a working oracle, where a
   result count recovers a message a character at a time. The Privacy page now says the builder
   cannot see what a customer said, which is true for the first time.

   **Customer schedules, when the builder grants them.** `end_user_schedules` is a capability
   grant with the same posture as `enabled_vendors`: off by default, human-written only, and
   deliberately absent from `AgentProfileWrite` so no ordinary config save can carry a stale copy
   and silently flip it. A customer's tasks are rows in their OWN instance's `agent_tasks`, which
   Think's `getScheduledTasks()` already reads on whatever DO it runs on — so this is a permission
   question, not an architecture one. Two checks, not one: the write path, and `checkCredentials`
   at FIRE time, because a customer's alarm is already armed and revoking the grant does not reach
   into every instance to disarm it. Revoking stops schedules firing and deliberately does not
   delete them.

   **Slack's UI is hidden; its code is not.** The component, the tables, the signature
   verification, the event routing and the rate window all stay and keep working for anyone who
   set it up; what is gone is the entry point for setting up a new one. That is the honest version
   of "later" — no migration, no data loss, nothing to rebuild. Do not tidy up the unused
   component or its routes.

   **Superseded 21 Sep 2026 — see "Slack belongs to the builder" below.** "Later" arrived, and
   what was wrong turned out to be the shape rather than the polish: the flow being hidden was
   one Stranded-owned app installed into the builder's own workspace, which is an internal-tool
   feature. The code that stayed is most of what shipped; what changed is who owns the app.

   **One real collision found while checking a non-bug.** The worry was that a customer's terminal
   snippet would reach the builder's agents. It does not: `/api/mcp/t/<org>` and `/api/mcp/u/<org>`
   are different routes, different token types and different tool sets, and a customer's
   `ask_agent` resolves `instanceKeyFor({endUserId})` — their own instance. But both snippets
   named the MCP server `stranded`, and `claude mcp add stranded` twice REPLACES the first, so a
   builder who is also somebody's customer would overwrite their own team endpoint. The name is a
   parameter now, and a customer's is `stranded-<org>`, which also stops three operators' servers
   colliding in one editor.

   **The links did not all move with the pages (swept 15 Sep 2026).** Splitting a route is two
   jobs, and only the first one is visible: the pages moved, and everything pointing at them
   stayed. Most of it was cosmetic — sign-in and the marketing navbar landing on the retired
   list, the graph's "add agent" node sending you to a page that could only bounce you to an
   existing one, a checklist step with nowhere to go. **One was not.**

   `configureSession()` pointed a vendor's OAuth callback at `/agents/<name>?connected=1`, and
   that path is a server redirect now. **A redirect drops the query string.** The query string
   was the entire payload: `?connected=1` versus `?error=<why>` is the only thing distinguishing
   a finished connection from a failed one, which is why those two URLs were deliberately made
   distinct in the first place (28 Aug 2026). So every outcome of connecting a vendor —
   success, expired code, PKCE mismatch, vendor refusal — landed silently on the Settings tab
   with nothing to say. The Slack install callback had the same shape and the same fault. Both
   name a tab now, and `vendor-connections.tsx` strips the param with
   `router.replace(window.location.pathname)` rather than a hardcoded path, because it is
   mounted in onboarding too and a hardcoded one teleports whoever is there.

   **This is not type-checkable, so it is a test.** A path is a string; a string that redirects
   still "works" well enough to look fine in a browser, and nothing fails until a query
   parameter matters. What makes it findable is that a retired route has a *shape*, so both
   apps now scan their own source for those shapes (`retired-routes.test.ts`,
   `web-links.test.ts`): the bare `/agents`, `/agents/<name>` with no tab, `/memory`. Each scan
   asserts it still finds the links it is meant to police — the agent-side one failed that
   self-check on its first draft, because anchoring the pattern to `WEB_PUBLIC_URL` missed the
   Slack callback, which builds its origin into a local variable a dozen lines earlier.

   **`/connections` is Keys and only Keys.** Deleting its two per-agent sections left the page
   fetching `/api/team/connections` on every visit to render nothing, a dead disconnect handler,
   an unused table-of-contents, and `connections-overview.tsx` mounted nowhere at all (deleted).
   The header still said "Tools / Connections" while the sidebar said Keys.

9. **The builder decides who may reach an agent from an editor — done (16 Sep 2026).**
   `end_user_mcp`, the third capability grant, and the first one that is not in `agent_profile`.

   The customer's inbound MCP endpoint shipped switched on for everything a customer could
   already open on the web, which is a different question from the one it looks like. What a
   customer does in a browser tab they are sitting in front of; what `ask_agent` does is run a
   real turn on the BUILDER'S model key, unattended, from a machine the builder will never see,
   where a retry loop in somebody's editor is an ordinary Tuesday. That is the same thing
   `end_user_schedules` guards, so it gets the same posture: off by default, written only by a
   human, never reachable from `applyConfigPatch` and therefore never proposable by the model
   whose own reach it governs (KB §16).

   **IT LIVES ON THE TEAM REGISTRY, AND THAT IS THE ONE INTERESTING DECISION.** Its sibling
   grants sit in `agent_profile`, on each agent's own Durable Object, because that is where the
   thing they govern happens. This one is read by the customer's MCP server, which has to answer
   "which of this operator's agents may I reach" for EVERY agent at once, on every `initialize`
   and every `tools/list`. In `agent_profile` that is a fan-out across every agent DO per
   request — exactly the cost `purpose` was denormalized onto `team_agents` to avoid, and the
   registry was already being read on that path for the roster. So the grant sits beside the
   roster it filters, written by its own narrow `UPDATE` (never `setAgentMetadata`, which
   replays a form's whole state), and the config PATCH picks it up from the `listAgents()` row
   it had already fetched.

   **One filter, three uses, no remembered checks.** `endUserMcpAgentNames` narrows
   `agentNamesForFanout`, and the single `validNames` it returns is the roster in the tool
   descriptions, the `list_agents` answer, and the name check `ask_agent`/`get_usage` run first.
   A denied agent is therefore not merely hidden from a list — it is unaddressable by name, and
   a fourth tool added to that server inherits the gate by construction rather than by its
   author remembering. Revocation is immediate without a reconnect: the MCP SDK builds the
   server from its factory per request (`createMcpHandler`'s "per-request server factory" —
   read, not assumed), so `validNames` is never older than the call using it.

   **The refusal distinguishes "not that one" from "none of them"**, because the fixes differ
   and only one of them is the caller's. A model told `Available: ` with nothing after it tries
   again; told the operator has not enabled editor access, it stops and says so. The customer's
   Developer page makes the same distinction visually — an operator offering nothing over MCP
   gets a sentence rather than a snippet that would connect to an empty server and read as our
   bug rather than their choice.

   **Existing behaviour changes:** every agent that exists today is off until its builder turns
   it on. That is the deliberate cost of the default, and the alternative — grandfathering
   everything to "on" — would mean the one setting nobody chose is the one that spends money.

**Tier 1, before anyone ships anything serious** (pivot doc §9): retrieval over an ingested
knowledge base (Vectorize — **done, item 6 above**), secrets management (Cloudflare Secrets Store
— done), observability —
called out as the biggest "toy vs. trustworthy" divider and the main defence against support
eating the week — and end-user auth. **Tier 2, what makes a vertical agent useful:**
sandbox/code execution (Sandbox SDK on Containers), browser access (Browser Rendering, often
more valuable than code execution for vertical work), structured output against a schema.
**Tier 3, trust and maturity:** evals — described as the real unmet need in vertical AI —
versioning and rollback, per-tenant rate limits. Most of tiers 1–2 are Cloudflare primitives
to wire up rather than things to build, which is a structural advantage over anyone on AWS.

**Worth borrowing from Pickaxe:** knowledge ingestion that is genuinely easy (paste text,
upload a file, point at a URL) and a simple per-agent analytics panel — cost, users, runs,
last 7 days. **Both shipped** (build-order items 6 and 4).

**Hold until builders ask:** a full no-code builder UI (the BYOK chatbot that already writes
instructions and schedules is enough — builders do not need to write code when Stranded is
the harness), payment integration, custom domains, and any listing page beyond "coming soon".

**Before a single public signup** (pivot doc §10): a reserved-word blocklist, email
verification before publishing, visibility into what is running, and a kill switch. Free
hosting with open signup invites phishing and spam; path-based hosting limits the blast
radius, but a flagged domain still breaks everything at once. Check what Pickaxe's ToS does
here first. **All four are closed as of 15 Sep 2026 — three built, one satisfied by the
sign-in method:**

- **Reserved-word blocklist — done.** `RESERVED_TEAM_SLUGS` (`team-slug.ts`) closes two
  unrelated holes with one list: the route collision this file already flagged (a team slugged
  `chat` loses to the literal route and its agents are silently unreachable) *and*
  impersonation (`stranded.page/admin/...` reads as ours, on our cert). It reserves more than
  today's routes on purpose — reserving a spare word costs one random suffix, while reclaiming
  one later means breaking a live team's MCP endpoint URL. Enforced **server-side** in
  `auth.ts`'s `beforeCreateOrganization`, because `slugCandidates()` runs in the browser
  (`/org/new` is a client component) and only ever covers the honest case. A test sweeps
  `app/` so a new top-level route cannot ship unreserved — it caught `.well-known` immediately.
- **Kill switch — done.** `team_agents.suspended_at`/`suspended_reason` (the *definition*
  registry, so one action stops the owner's instance and every end user's at once), operator
  routes at `/admin/agents*` behind `PLATFORM_ADMIN_SECRET`, and a panel in `apps/admin`.
  Deliberately **not** a `status` value: archiving frees an agent slot against the plan cap,
  and a builder must not be able to clear an operator action by archiving and unarchiving.
  Two enforcement points so a new trigger cannot skip one — `beforeTurn` (the seven-trigger
  chokepoint, refuses with a canned model so nothing is spent on the builder's key) and the
  end-user availability probe the mint route already calls, plus the WS connection itself for
  a token minted before the suspension. The visitor-facing text carries **no reason**.
- **Visibility — done, in two halves.** `/admin/agents?teamId=` (agent Worker) lists one team's
  agents and is the kill switch's own surface. Cross-team — "what is running *on the platform*"
  — is `/api/platform/teams` and `/api/platform/agents` in **`apps/web`**, because the list of
  every team exists in exactly one place (web's D1 `organization` table) and `agent` may not read
  it. **No global index was added**: the team list is read where it lives, and each team's
  registry is fetched from the Worker that owns it, one bounded page at a time.

  **`PLATFORM_ADMIN_SECRET` stays on one Worker.** It is hand-typed and only one person holds it;
  a second copy on `web` would be two things to rotate and two places to leak it from. The web
  routes take it from the caller's header, verify it against `agent`'s new `/admin/whoami` over
  the AGENT service binding, and forward that same header on the per-team fan-out — storing
  nothing. Verification **fails closed**: an unreachable agent Worker is a 502, never a pass, or a
  deploy blip becomes an unauthenticated listing of every team. One team's failure stays on that
  team's row rather than rejecting the page, because this screen gets opened when something is
  already wrong.

  Page size is capped (`PLATFORM_MAX_LIMIT`) against both Workers' 200-subrequest limit, and
  pagination is **offset**, deliberately — an operator console over tens of rows, where "page 3
  of 7" is the shape the reader can act on. `apps/admin` grew a platform overview above the
  by-team panel; both now render an agent through one shared builder using `textContent` rather
  than `innerHTML`, since display names and suspension reasons are free text on the one page that
  holds the admin secret.
- **Email verification before publishing — closed 15 Sep 2026 by the sign-in method, and
  deliberately NOT built.** **Google is the only way into Stranded** (`auth.ts`'s
  `socialProviders`: no `emailAndPassword`, no second provider), and better-auth's Google
  provider maps Google's own `email_verified` claim straight onto the `emailVerified` column
  — checked in `node_modules`, not assumed:
  `@better-auth/core/dist/social-providers/google.mjs` → `emailVerified: user.email_verified`.
  So no unverified address can reach an account at all, and there is nothing for a verification
  mail to prove that Google has not already proven.

  **The decision (user, 15 Sep 2026): do not add a mail-sending provider for this.** Building it
  would mean a third-party dependency and a recurring bill to re-verify an address a stronger
  party verified for free — and the abuse budget is better spent where the money actually goes
  (an agent is a Durable Object, a schedule and inference on our AI bindings; creation is not
  free). Inbound-only stays the standing decision: there is still no `send_email` binding
  anywhere, and nothing should quietly add one.

  **What this does NOT cover, stated plainly:** Google accounts are themselves cheap to create,
  so this raises the floor rather than closing the door. What actually bounds abuse is the other
  three items on this list plus the per-team rate ceilings and the plan cap — and, if a burst
  ever arrives, Turnstile at `/org/new` is the next lever, free and already on Cloudflare. **If a
  second sign-in method is ever added, this item reopens the same day**: `emailVerified` would
  stop being true-by-construction, and the gate it was meant to sit behind (publishing, per
  §10's own wording — not signup) would have to be written for real.

**Offboarding's export — built 15 Sep 2026, after the audit above found it missing.** §10 says
*"agent definitions and knowledge bases are exportable"*, and neither was. `archiveToR2` existed
on both DOs, but it is a pre-deletion snapshot, not an export: it runs only as part of
destructive offboarding, writes to an R2 key the builder never sees, and held `team_soul` +
`knowledge_meta` + `activity_log` on the team side and `agent_meta` + approvals on the agent
side. The instructions, the tasks and the knowledge base were in none of them — while the Danger
zone's own copy had been saying "export anything you need first" since the day it shipped.

**Both halves fixed.** `GET /api/team/export` (owner/admin, proxied by web) is the
non-destructive one: one JSON file, every definition, every document in full. The archive now
carries the same material, so the last snapshot before a `destroy()` finally contains the thing
worth keeping.

**It streams, and that is not premature.** A maxed-out team is 5 agents x 50 docs x 200 KB =
~50 MB against a 128 MB Worker, and `JSON.stringify` over a structure that size is two or three
copies of it at once — a ceiling that would be hit by precisely the builder with the most to
lose. So `exportJsonChunks` is an async generator over an injected `ExportSource` (four async
functions, so the paging loop and the comma placement are testable in plain node), knowledge is
read `KNOWLEDGE_PAGE_SIZE` documents at a time, and peak memory is one page rather than one team.
The paging loop is deliberately **not** bounded by `MAX_DOCS_PER_AGENT`: raising that cap later
would silently turn this into an export that stops halfway, which is the worst bug this code
could have. The team archive solves the same size problem differently — one R2 object per
document body, referenced by key from the manifest — because a Durable Object assembling 50 MB
during teardown fails exactly when the archive matters most.

**What it leaves out is stated inside the file.** No end user, no end-user conversation, no
end-user identifier (§6: builders can export their agent definition, not their users), and no
credential of any kind — an export is a file that gets emailed and dropped in shared drives. Task
rows are reshaped rather than passed through, which drops `last_run_*` (run history, not
definition) and `llmCredentialId` (a pointer into the vault). `EXPORT_EXCLUDES` ships as a field
in the JSON so whoever opens it later does not have to infer what is missing.

`EXPORTS_PER_HOUR` (6) is its own counter, the second deliberate exception to the shared
`recordTriggerFire` budget and for the identical reason `KNOWLEDGE_INGESTS_PER_HOUR` is: an
export spends no turn and no BYOK key, only our DO time and subrequests. Metering it against the
trigger budget would let a builder downloading their own data stop their own agents from running.

The legal pages were brought in line the same day (Terms §1/§5/§9, Privacy §1) — the
impersonation prohibition, the agent-level suspension right, and the end-user collection path
that shipped on 14 Sep and was disclosed nowhere. Knowledge ingestion added a sixth collection
path the same week (Privacy §1/§6, Terms §6): text we store and send to Cloudflare's AI platform
on *our* account, readable by everyone who can talk to that agent including visitors on its
public page, with the right-to-reproduce obligation stated where a builder will see it. **The landing page was deliberately left
alone**: it is a positioning rewrite, not a factual correction, and it is still the largest
open copy debt (see "Landing page — closed copy decisions" above).

**The three stages.** Harness (now — free validation window with a stated end date, listing
page live showing an honest "coming soon" and no implied date, recruiting builders who
already have an audience) → **public listing at ~20 agents**, automatic for all hosted agents,
disclosed in the ToS **and surfaced visibly at signup rather than buried in terms**, because a
near-empty directory reads as a dead platform → **smart routing** over MCP, gated on supply
rather than on Stripe Atlas, worth doing at 50+ agents with real category coverage and merely
a dropdown at five.

**Still out of scope:** Workers for Platforms, cross-team agent-to-agent, multi-region,
SOC 2, advanced RBAC, a custom scheduler or queue, and a visual canvas. Sandbox/code
execution and semantic search were on this list and have **moved onto the roadmap** as
Tier 2 and Tier 1 respectively.

## Working with the knowledge base

- Part 4 (KB v7.8) section numbers (e.g. §9a.6, §14a.3) are referenced throughout the
  code and above; `grep -n '^## ' contexts/KB.md` lists every section. Its version
  changelog lives in the git history of the deleted `contexts/Stranded-KB-v7.8.md`.
- §17 "Open decisions" tracks what is still undecided (e.g. product name/domain, which
  bucket-A tool ships first, credential encryption scheme) versus closed (marked
  `~~struck~~` with **CLOSED**). Don't silently make a call on an open decision that's
  flagged as blocking — surface it.
- https://developers.cloudflare.com/agents/llms.txt is a link index into Cloudflare's Agents SDK docs, not embedded content — fetch
  the linked markdown pages when you need the actual documentation for a topic (Durable
  Objects, Think harness, MCP, Sessions/memory API, WebSocket Hibernation, scheduling, etc.).
- **The KB predates the 14 Sep 2026 pivot and nothing in it has been rewritten.** Read its
  §11a (pricing), §15 (do not build) and §14/§14b (build order) against the pivot doc before
  acting on them; its engineering sections (§9a–§9d, §14a, §16) are untouched and still the
  spec. Where the two disagree about what the product is for, the pivot doc wins.

**One method rule, and it came from being burned (pivot doc §13).** Three AI-generated
research documents were used on 13–14 Sep 2026 and all three carried claims that did not
survive contact with the actual product websites — an overstated white-label limitation, a
"the industry craves this" conclusion that happened to flatter the existing plan, and a
marketplace that is not on the vendor's site at all. **When a research document makes a claim
that would change strategy, open the website first.** Two minutes; it caught four errors in
one day.

---

# Part 3 — Landing page copy — stranded.page/

Every word on `/`, in page order, with the file each block lives in. Edit here,
tell me which heading changed, and I will carry it into the component.
Anything marked **derived** is read from code at render time and must be
changed at its source, not here.

**Rewritten 26 Sep 2026 ("D").** The owner looked at three drawn directions
(A print on demand, B storefront, C follow one customer) and picked parts of
each: C's headline, close and step-by-step rail (without its dates), A's
press, B's customer, build and bring-your-own sections plus B's type. The
pricing step is new, because all three pricing drafts were rejected. Every
section of the old two-act page that is not listed below was deleted, not
hidden.

**29 Sep 2026: "Gumroad for AI agents".** The owner replaced the "Monetize your
AI agent" headline and both analogies under it ("Dropshipping for agents",
"Shopify for agents") with the Gumroad framing, in their own copy, and asked
for it to be the highlight of the page. The hero's name is Gumroad's own
wordmark (their `logo.svg`, inlined, `currentColor`) on the highlighter; their
font is a paid license and is not shipped. On 30 Sep 2026 it was set as plain
type for a few hours after a legal note (the risk in a comparison is a
lookalike, not the word); the owner chose the wordmark again, knowing that,
and kept the fuller footer disclaimer. Everything else on the page stayed.

Page title: `Stranded — Gumroad for AI agents`
(American spelling everywhere, `Monetize`: owner, 26 Sep 2026.)
Meta description: `Build a domain-specific AI agent in 10 minutes. No code, just chat. Get a link and start selling: every customer signs in, pays you on your own checkout and gets a private copy.`
(The share card `public/og.png`, drawn by `npm run og`, and `lib/share-copy.ts` say the same.)
(`apps/web/src/app/page.tsx`)

**Type (from B):** headlines are sentence case, Inter light, with the second
half italic semibold. Mono uppercase is for labels only. Every colour is a
token, so the page follows the theme toggle and the site's light default.

**The rules the copy test holds** (`landing-copy.test.ts`): no team memory;
never promise the builder customers; no dead anchors; our price is imported
from `lib/pricing.ts` and the runs allowance is never named; "100%" never
appears without our fee beside it; every story step uses `StoryStep`; the
hero and the close show the same three faces in the same order.

---

## 1. Navbar
`components/landing/Navbar.tsx` (unchanged mechanics: fixed corners, difference blend)

Links: `How it works` (#how) · `Customers` (#customers) · `Build` (#build) · `Bring your own` (#byo) · `Pricing` (#pricing) · `Directory` (/directory) · `Docs` (/docs)

Signed out: `Log in` · button `Sign up`
Signed in: button `Open app`

---

## 2. Hero
`components/landing/HeroSection.tsx`

Behind it: the three rippling rings (`GeometricBg`, unchanged).

Glyph row: three **LiveBlobatar** faces at 56px (72px from `md`), triangle,
boxy, round, pinned through `SHAPE_TRAIT`, drifting on `.hero-float`.

No `Open beta` chip (owner, 26 Sep 2026). `/terms` still says it.

Headline, two lines. The first is Gumroad's wordmark (an SVG, `aria-label="Gumroad"`) on the highlighter bar:

> **[Gumroad wordmark]**
> for AI agents.

Pencil note (aria-hidden, Caveat): a caret in the gap between `for` and `AI`,
and a hand-drawn arrow to it from the word `stranded` written underneath. So
the line reads "Gumroad for *stranded* AI agents" without the name being set
in the headline.

Lead (the last sentence in ink):

> Build a domain-specific AI agent in 10 minutes. No code, just chat. **Get a link and start selling.**

Buttons: `Start free` (/signup) · `Book a free setup call` (Cal.com modal, see §5).
(`See a copy ship ↓` was removed on 30 Sep 2026, owner; the navbar's "How it works" still reaches #how.)

Under them, one line (the second half semibold, in ink):

> Gumroad made selling a digital product as easy as sharing a link. **We're doing the same for AI agents.**

---

## 2b. The problem
`components/landing/ProblemSection.tsx` · anchor `#problem` (29 Sep 2026, the owner's copy)

Label `The problem nobody's solving`.

> Building an AI agent got easy. *Selling one to hundreds of people didn't.*

One `gap-px` plate, two cells (30 Sep 2026: the two paragraphs that restated
the list were cut, owner - "we are repeating the problem"). Left, label
`Selling it yourself`, seven lines with a red cross each, lit in turn on the
same 7s `lp-row` pulse as the "Stranded runs" block: A copy of your agent per
customer · A login and dashboard for each · A vault for their keys · A public
page · Usage caps per customer · A wall around your setup · Servers that bill
you while idle; then `Weeks of work.` Right, the ink cell: `On Stranded` /
**10 minutes *and a link.*** / `stranded.page/your-org/your-agent` / buttons `Build yours` · `Book a free setup call`.

"A wall around your setup" is held to what is true: a customer cannot open
the builder's config, files or keys, but nothing stops a model from quoting
what it was given.

---

## 3. The press
`components/landing/PressSection.tsx` · anchor `#how`

On the page ground, no card around it. Three labelled columns:

- `01 · You design it`: the Lease review card (by Northwind Legal) with four
  ticks: `Its job, in plain English` · `Your model key` · `Your tools` · `Your prices`
- `02 · We print a copy per customer`: `Stranded adds, per copy`:
  `Their sign-in` · `Your paywall` · `Their dashboard` · `Their private vault`
  (each stamped in turn)
- `03 · They pay you`: `Maya's copy` / `her Drive, her history`, `Raj's copy` /
  `his Drive, his history`, `Lena's copy` / `her Drive, her history`, each
  lighting up with `Paid you` and a `$` coin as its copy arrives.

A dashed return lane runs under the three columns, from the customers back to
the builder, and `$` coins travel along it. **No figure anywhere on the money**
(owner): a number here reads as a price we set. The two sentences that used to
sit under the press ("goes straight to your payment gateway", "our fee is a
separate bill") are gone; the pricing step says both.

Below lg the three columns stack, with no lane.

---

## 4. The story: four steps on one rail
`page.tsx` draws the rail; each step is `StoryStep` in `HarmonyComponents.tsx`
(a number, a mono label beside a dot, the headline, a lead). Below lg the
label sits over the headline and the rail is hidden.

### 01 · What your customers get
`components/landing/CustomersSection.tsx` · anchor `#customers`

> A real product, *not a chat link.*
>
> Every customer signs into their own copy of your agent, next to every other agent they use.

The customer's dashboard, drawn: `stranded.page/dashboard/a/northwind/lease-review/chat`;
sidebar `Your agents`: Lease review (Northwind Legal), Inbox triage (Harbour),
Weekly digest (Cadence Ops), signed in as maya@harbourlets.co; chips
`Google Drive` · `99 runs left`; the exchange:

> Which of my leases renew before the 30th?
>
> Two. **Harbour Street** auto-renews on the 27th unless you give notice by the 22nd, and **Unit 3, Waterside** renews on the 29th. I drafted the notice for Harbour Street.
>
> Send it from your Gmail? `Allow` `Deny` `Always`

Composer: `Message Lease review…`

Five features:

- **Their sign-in**: Google or email. Nobody sees anybody else's chats.
- **Their dashboard**: Every agent they use, from you and anyone else.
- **Your paywall**: Runs count down, renew on payment, refuse politely at zero.
- **Their vault**: Their Drive and Gmail tokens, encrypted per customer. Never yours.
- **Their approval**: Anything that acts waits for Allow.

Strip: `8 weeks` That is sign-in, paywall, dashboard, vault, the harness and the infra under it. You skip all of it.

### 02 · How you build it
`components/landing/BuildSection.tsx` · anchor `#build`

> One chat. *No code.*
>
> Your agent interviews you: model, job, tools, what customers may connect. Each answer is a card you confirm.

Three cards on one 12s loop (React state, so the three reset together; still
under reduced motion):

1. **Describe the job**: Plain English. Bring your own model key; pick the model and effort.
   Plays: `What should I do for your customers?` → `Flag lease renewals in their Drive before the notice deadline.` → `Job saved`
2. **Plug in tools**: Any MCP server, or your own OAuth app. Customers bring their own accounts.
   Plays: `Google Drive` / `customers connect theirs` Connecting… → `Offered`; `your-server.dev/mcp` Connecting… → `Connected`
3. **Price it, go live**: Paste your payment link per tier. Your page and share card are ready.
   Plays: `Listing drafted by the agent` · `Pro tier · your payment link` · `Tried it as a customer` → `Go live` → `Live` → `stranded.page/northwind/lease-review`

Row label `It wakes on its own`, then one icon each, lit in turn:
`Schedule` · `Webhook` · `Slack` · `MCP call` · `A message` · `An approval, days later`.
**No email**: a customer's copy cannot be woken by mail today (the owner is
still deciding whether to offer it).

### 03 · Bring your own everything
`components/landing/ByoSection.tsx` · anchor `#byo`

> We run the harness. *You own the rest.*
>
> Everything that costs money underneath stays on your accounts, at cost. We never buy your tokens, rent your connections or touch your revenue.

Diagram (xl and up, 740 x 360; stacked below): `Your model key` / any provider,
`Your tools` / any MCP server, `Your payment gateway` / money goes to you →
`Stranded runs`: Sign-in · Paywall and meter · Dashboards · Vault · Schedules
and long runs · Approvals · Knowledge base → `Your customers` / one copy each
(the three faces). Packets run in along the curves, one copy runs out.

(The owner's six "you stay in control" cells were added under it on 29 Sep
2026 and removed on 30 Sep: they repeated what the page already says.)

Under the diagram (owner, 30 Sep 2026; a quiet bordered note first, redrawn the
same day as the problem section's two-cell plate because it "did not give out the
same energy"):

> ALREADY BUILT ONE?
> Everything that makes your agent special comes from you. *The harness comes from us.*
>
> YOURS, MOVED OVER AS IT IS (rows lit in turn, `lp-row`):
> Your model · Your connections · Your tools · Your skills · Your knowledge base
> — The part that makes it vertical.
>
> OURS, THE SAME FOR EVERY AGENT (ink cell):
> One harness. *Every agent.*
> It's what turns your agent into a link people pay for. It's the same under every
> agent here, so we keep it running and you never touch it.
> [Book a free migration call] (the same Cal.com modal as every other call button)

Our half is named by what it does, not listed: the diagram's dark block already
is that list. "Nothing about your agent gets
rewritten" is left out too: a prompt, a key, MCP servers, skills and documents come
across as they are, but an agent's own framework code does not.

### 04 · What Stranded costs
`components/landing/PricingSection.tsx` · anchor `#pricing`

> Charge $10 or $100.
> *Our $2 never moves.*
>
> Your listing, your price. Ours is flat, and it is a separate bill.

`$2` is **derived** from `PRICE_PER_ACTIVE_END_USER_CENTS`.

Left:

- **100%** of your price goes to you. Your customer pays on your own checkout, into your own Stripe. We never hold the card and never take a percentage.
- **$2** a month per customer, to us. For each customer who used your agent that month, from your prepaid Stranded wallet.
- You pay nothing until somebody turns up.

Right, `What one customer is worth to you, a month`: three bars, `Charge $10` →
`$8 yours`, `Charge $30` → `$28 yours`, `Charge $100` → `$98 yours`, each with
the same thin sliver of ours at the start; pencil note `all yours` under the
last. Legend `Yours, in your Stripe` · `Our $2, from your wallet`, then
`Before your own model tokens and payment fees, which stay on your accounts, at cost.`

**What this chart must never show** (owner): our bill growing with the
builder's customer count. The number that grows is theirs. **Never name the
runs allowance on this page**; it lives on the builder's bill and in the
pricing tab.

---

## 5. Closing CTA
`components/landing/CtaSection.tsx`

On `--band`, the rings (`GeometricBg tone="onDark"`) and the same three faces.

> YOUR TURN
>
> Your agent works.
> *Now let it get paid.*
>
> Share your first link.

Buttons: `Start free` (/signup) · `Book a free setup call` (calendar icon) · `Log in` (/login)

Then one small line:

> **Free to build. No card to sign up.**

`Book a free setup call` sits in the button row (owner, 30 Sep 2026: "make it
more evident"; it was a link inside a "Stuck?" sentence), and the same
`BookCallButton` (`HarmonyComponents.tsx`) sits beside every call to action on
the page: the hero, the problem section's ink cell and here. It opens the owner's Cal.com page (`avinash-acharya-tdnitp/30min`)
as a modal via `@calcom/embed-react`'s `getCalApi`, loaded on click, not the
inline month view: an iframe calendar would load cal.com for every visitor.
"Free until your agent gets used" became "free to build" (going live tops up
the wallet first). The directory line ("listed, but bring your own
customers") was removed on 30 Sep 2026 (owner).

---

## 6. Footer
`components/landing/Footer.tsx` (shared with /blog, /contact, /directory and the legal pages)

> Gumroad
> *for AI agents.*

Product: How it works · Build · Bring your own · Directory · Pricing · Contact
Learn: Docs · FAQ · Blog
Account: Log in · Sign up
`© <year> Stranded. All rights reserved. Gumroad is a trademark of Gumroad, Inc. Stranded is not affiliated with or endorsed by Gumroad.` · Privacy Policy · Terms of Service

---

# Part 4 — Stranded Knowledge Base v7.8

## 1. What Stranded is

The persistent operational layer for a team's AI agents.

Local agents — Claude Code, Cursor, Codex — are powerful and ephemeral. Their context dies
with the session. Stranded holds what survives: shared memory, live tasks, background
execution, tools, permissions, approvals, history.

One sentence for the website:

> **Give your AI agents a shared memory and the ability to keep working after you close
> the terminal.**

---

## 2. Why we pivoted (correction to the record)

**RBI did not cause the v4 → v6 pivot.** v4 was already inbound-only, subscription SaaS,
no payouts, no third-party money movement. The regulatory constraint explains v1 → v4 and
nothing after it.

The real reason for v6 is **distribution**:

| | v4 | v6 |
|---|---|---|
| Positioning | Background agents for small teams | The layer your Claude Code plugs into |
| Competitors | Zapier, n8n, Lindy, Gumloop | Newer, thinner field |
| Distribution | Cold. Must find users | Users already have the client. One MCP endpoint away |

That is the entire argument for v6. The Blueprint/memory/task architecture is not the
argument — it is the implementation.

**Principle:** pivot for the true reason or you will pivot again in six weeks.

---

## 3. Positioning — what we claim and what we do not

### 3.1 The claim

> **Model-agnostic operational memory and execution for a team's whole fleet of AI
> workers.**

Real teams run Claude *and* Cursor *and* Codex. Anthropic will build memory for Claude
only. Being the layer that spans all of them is a reason to choose us today.

This is **positioning, not a moat.** Anyone can be multi-model in a week. Use it on the
landing page. Do not build strategy on it.

### 3.2 Deleted claim — the "edge / data locality" argument

Killed. Do not revive it.

An agent run's slowest step is waiting seconds for an LLM over the public internet. Shaving
milliseconds at the edge is noise against that. "Gigabytes of invoices via webhooks" is
enterprise copy, not a 10-person team's problem. Any technical buyer will see through it,
and the credibility loss is worse than the argument's value.

We use Cloudflare because it is cheap, durable and we have credits. That is a fine reason.
It is not a customer-facing advantage.

### 3.3 Deleted claim — "we make the Agents SDK easy to set up"

**Banned as positioning.**

A managed wrapper around a free open-source SDK is the weakest position available to us:

- **Cloudflare is underneath us and their job is making that SDK easier.** Every release
  deletes a piece of that value. See §4.1.
- **Setup is a one-hour pain. Nobody pays $29 every month to avoid an hour they already
  survived.** Whatever we charge for must hurt *repeatedly*.
- It contradicts §1, which is right. "Keeps working after you close the terminal" is a
  permanent, recurring pain. "Agents SDK boilerplate is fiddly" is a Tuesday.

Easy setup is a **feature.** Ship it, put it on the landing page, never lead with it.

Equally banned: *"connect your AI to your tools."* That is a tool-aggregator's sentence,
and we would lose to a real one on day one saying it (§8.6).

### 3.4 The actual advantage — audited against the platform

The v7.3 list had six items. Reading the Agents SDK index properly, four are gone:

| Claimed advantage | Status as of August 2026 |
|---|---|
| Loop policy — stop conditions, retries, repair, escalation | **Absorbed.** Think harness lifecycle hooks, built-in retries with exponential backoff and jitter, durable recovery with a stream-stall watchdog |
| Approvals and permissions | **Absorbed.** Think Actions ship idempotency, human approvals and authorization |
| Robust tool execution and failure handling | **Absorbed.** Fibers, durable execution, crash recovery, built-in FIFO queue |
| Cost caps that halt | **Partly ours.** wrangler `limits` is the backstop; the halt-and-notify policy is still ours |
| **Team-scoped memory** | **Ours** (§9a.4) |
| **Accumulated team state** | **Ours** |

**Two items left, and they are the same item seen at two ages.** Team scope is what we
build; accumulated state is what it becomes after a year of use.

That is not a comfortable position. It is an honest one, and it points the work in exactly
one direction: **build the team layer, get customers onto it, let the state accumulate.**

**The upside, and it is real: Phase 1 just got much shorter.** Every absorbed row is code we
no longer write. Take all of it. Sell the layer above it.

### 3.5 On moats generally

We are one person with no customers. Moats are discovered after people pay, not designed
beforehand. Every hour spent on "how do I survive Anthropic" is an hour not spent finding
out whether ten developers want this.

---

## 4. Platform risk

### 4.1 Two kinds, and the second one is newer

| | Who | Shape | Response |
|---|---|---|---|
| **Adjacent** | Anthropic | Ships team memory for Claude. Takes our features | Accept. Be worth $29 to mixed-model teams they will never optimise for |
| **Foundation** | **Cloudflare** | **We stand on them. Every convenience they ship deletes a reason to use us** | **Never let "we wrap their SDK" be the pitch (§3.3). Build above the SDK, not around it** |

Foundation risk is worse than adjacent risk because we cannot route around the ground we
are standing on. The only defence is to sell something the SDK does not contain: team
scope, approvals, shared memory, accumulated state.

**The whole Anthropic defence, in one sentence:**

> We do not have to beat them. We have to be worth $29/month to a few thousand mixed-model
> teams they will never optimize for.

Accept it. Move fast. Do not build defensively around it.

### 4.2 Vendor risk — the lesson, kept after the vendor is gone

In August 2026 we evaluated routing tool calls through a third-party tool-aggregation
vendor. Before we depended on it, that vendor raised its overage rate 13× and cut its
entry-tier call bundle by 75%, with two days of notice on a page we were not watching.

**The structural error would have been ours, not theirs:** we price in *runs* (our unit)
while they billed in *calls* (theirs). That spread is fine while calls are cheap and lethal
when they are not — a call option on someone else's price list, written without knowing it.

We caught this before committing, and it is the direct reason we stopped evaluating tool
aggregators altogether rather than searching for a better one (§8).

**Rule, now permanent (§15), and it has nothing to do with any specific vendor:** never let
a third party's per-unit meter sit underneath a flat rate we publish. This applies to any
vendor we ever consider depending on, including Cloudflare's own metered products (§9a.2).

### 4.3 Foundation risk has materialised

§4.1 was written as a warning. It is now a description.

Shipped in the Agents SDK as of August 2026: five communication channels (chat, email,
voice, Slack, webhooks); an opinionated agent harness ("Think") with lifecycle hooks,
approvals, durable recovery and timezone-aware scheduled tasks; fibers for durable
execution with crash recovery; a built-in FIFO queue; retries with backoff and jitter;
sub-agents; the Session memory API; tracing and diagnostics channels; MCP client and
server; Sandbox, Browser, AI Search and agentic payments as first-party tools. The starter
runs with **no API keys** because it defaults to Workers AI.

Adjacent to us elsewhere in the Cloudflare estate: **MCP server portals** and **MCP
governance** — our §3.4 permissions story, under Cloudflare One.

**Three conclusions:**

1. **Do not build any of it.** Every absorbed feature is free engineering.
2. **Never position on any of it.** §3.3 is not a style preference, it is survival.
3. **The line that holds is *who*, not *how hard*.** Cloudflare sells a library to a
   developer who will deploy and operate a Worker. We sell a product to a ten-person team
   where sales ops and support use the agent and **nobody will ever run
   `npx create-cloudflare`.** That gap does not close as the SDK improves, because it is a
   job-description gap, not a difficulty gap.

**Recorded honestly: that line is real, and it is thinner than it was a month ago, and it
will keep thinning.** The response is not a better moat. It is customers, sooner (§3.5).

### 4.4 "Multiplayer" is not "team"

Cloudflare's marketing says multiplayer, real-time collaboration, multiple users on one
agent instance. This looks like our differentiator. It is not.

The proof is their own permission example — the readonly-connection hook decides access by
checking whether the connection URL contains the string "spectator". That is a hook where
*we* supply a permission system, not a permission system.

| | Their multiplayer | Our team |
|---|---|---|
| Unit | A **connection** | A **person with an account** |
| Lifetime | While the socket is open | Persists forever |
| Scope | **One agent instance** | **Many agents, one org** |
| Permission | Readonly flag from a URL substring | May this person approve a $5k refund |
| Also required | — | Billing, seats, invites, audit, admin |

**Note the axis.** Theirs is *many users → one agent.* Ours is *one team → many agents, one
memory.* Multiplayer never crosses the Durable Object boundary. **The two run
perpendicular.**

**Why "team" appears nowhere in their documentation index:** it is not a runtime concern.
An SDK ships primitives; teams are a *product* decision. Cloudflare cannot ship that without
deciding what business we are in.

**Take multiplayer anyway.** It is the transport under web chat — ten people watching an
agent work live, with Hibernation handling the cost (§11a.12 #1). Free. Just never mistake
it for the product.

**This validates §5.3.** Identity resolution across channels is the thing the SDK explicitly
hands back to us, and it is the sharpest unfinished item in Phase 1.

---

## 5. Channels — how the agent is reached

The agent does not know or care where a request came from. Core is channel-agnostic;
channels are thin adapters. Get this boundary right and adding a channel later is a day,
not a rewrite.

### 5.1 Order

| Order | Channel | Why |
|---|---|---|
| 1 | **Web chat (our dashboard)** | We own it. No OAuth, no app review, works day one. Fastest demo surface |
| 2 | **Inbound MCP** (Claude Code etc. connect to us) | This is the distribution thesis. Non-negotiable |
| 3 | **Webhooks** | Zero paperwork, and this is the *trigger* side of background execution — the product itself. `getAgentByName()` routes an event to the right agent; HMAC verification, event dedupe and respond-202-then-queue are all worked patterns |
| 4 | **Slack via the customer's own app** | Zero paperwork — see §5.2. The SDK ships a Slack channel and a complete example |
| 5 | **Email** | **No app review at all.** Cloudflare Email Routing is free and already in our stack |
| 6+ | Voice, anything else | Falls out for free once the adapter boundary is right |

### 5.2 The constraint behind the order

**Slack requires app review only for a *public, distributed* Slack app** — the
multi-workspace shape where installations are stored per workspace and events routed by
team ID.

**A customer creating a Slack app inside their own workspace and handing us the signing
secret and bot token needs no review whatsoever.** That is §8.2 **bucket B applied to
channels instead of tools** — identical unlock, identical trade: roughly ten minutes of
admin work in place of a one-click install.

**The paperwork is a property of the consumer shape, not of integration.** Our buyer has
admins.

What still requires real review: our own public OAuth apps and a listed Slack directory
app. Both stay deferred (§15). Email requires none at all.

Cloudflare's own Slack walkthrough distinguishes single-workspace install (visit
`/install`, done) from public distribution (submit to the Slack App Directory). Only the
second needs review. The `SlackAgent` base class handles OAuth, HMAC-SHA256 request
verification and event routing; the whole channel is `listen({ clientId, clientSecret,
slackSigningSecret, scopes })`.

**One deviation from their example we must make:** it stores each workspace's Slack token
inside that workspace's own Durable Object. **Ours goes in the per-team credential vault
(§9b.3, §8.8)** — a channel token is a team credential like any other.

### 5.3 Identity — solve before channel #2

A request from Slack carries a Slack user ID. From Claude Code, an API key. From web chat,
a session. **All three must resolve to a person on a team with permissions before the agent
acts.**

If the agent cannot tell whether the human in Slack may approve a $5k refund, that is a
security hole, not a feature. Solve it once in the gateway. Cheap now, horrible to
retrofit.

**Implementation, new in v7.7:** this is `resolveIdentity()` in the `web` Worker (§14a.4).
Web chat resolves via a better-auth session cookie; MCP and programmatic callers resolve via
a better-auth API key. Both return the same shape. **Nothing downstream reads anything
else.**

---

## 6. MCP — three directions, do not confuse them

| Direction | Meaning | Status |
|---|---|---|
| **Inbound** | Claude Code connects *to* Stranded. Our agents appear as tools in their terminal | **Phase 1. This is distribution** |
| **Outbound** | Our agents connect *to* other MCP servers to do work | **Phase 1. Increasingly the vendor's own official server — see §8.4** |
| **Internal** | Wrapping our own functions in MCP to call them ourselves | **Never. See below** |

**Do not MCP-ify our own tools.** Our agent runs inside our own Worker; calling our own
functions through a protocol hop adds latency and Durable Object wall-clock (§11a.9) for
zero benefit. MCP is for *other people's clients to reach us*, and for reaching *other
people's servers*. Not for talking to ourselves.

---

## 7. OAuth — the distinction that unblocks everything

| | What it is | Cost | Status |
|---|---|---|---|
| **Being a *public* OAuth app** | We build a Slack/Google app, submit it for verification, wait | Weeks of review, plus paid third-party security assessment for sensitive scopes | **Deferred** |
| **Doing an OAuth flow as a client** | Redirect user to a server that already exists, they approve, we get a token | Zero paperwork | **Fine now** |
| **Running a flow on the *customer's* app** | Customer's admin registers an app in their own workspace, gives us client ID + secret | Zero paperwork for us. ~5 min for their admin | **Fine now. §8.3** |

Claude Code does the second every day. MCP specifies this flow.

---

## 8. Tool connectivity — four credential sources, nothing rented

**No tool-aggregation vendor, at any tier, in any form. Not a dependency, not a BYO option,
not a grandfathered account for internal use. Removed in v7.8 — not economically useful at
our scale (§4.2).** This section used to evaluate one; it no longer does, and there is
nothing to revisit unless a paying customer's need genuinely changes the math.

**Retired (Aug 2026): the A/B/C bucket model as the primary frame.** It was a paperwork-cost
model, and the paperwork question is answered — see §8.2c, where bucket C's cost profile
stopped being the open question the moment GitHub proved the mechanism works. The remaining
useful question is *where the credential comes from*, not what tier of review it cost:
four sources feed one connect path (§8.2, §8.7). Old bucket A survives as one row in that
table (pasted token); old bucket C survives as another (pre-registered client — the shipped
path). **Bucket B is retired as the general model**, kept only as a named escape hatch for
the vendors that require it regardless of how self-service the rest of the catalog is:
Google sensitive scopes, Slack's App Directory, the Atlassian Marketplace, HubSpot's App
Marketplace (the same directory-listed set §8.2c already priced out). Every other reference
to "bucket A/B/C" elsewhere in this KB should be read against this table, not against the
original two-bucket framing.

**Tools are MCP-only.** No hand-written tool schemas for any vendor that ships an MCP
server (§8.4) — §8.1's Job 1 (turn an API into a callable tool) is the vendor's problem now,
not ours, for every vendor on that list. **Email is the one exception**, because IMAP is a
protocol, not a vendor with an MCP server to point at (§8.2b). Public line: *"Works with any
MCP server."*

### 8.1 What "tool connectivity" actually requires

Two jobs wear the name "integration," and only one is hard.

**Job 1 — turn an API into a tool the LLM can call.** A JSON schema and an HTTPS request.
An afternoon per tool on Workers. **This is not what anyone pays for, and it never
justified renting anything.**

**Job 2 — be the application that is allowed to ask for permission.** To let a user connect
their Gmail we must be a registered Google application, and for sensitive scopes Google
requires verification: weeks of review plus a paid third-party security assessment.

**Corollary that changes everything: MCP does not solve Job 2.** MCP is a *shape* for
tools. It is not a permission slip. Running an MCP server was never the hard part —
Cloudflare ships the Workers OAuth Provider library and the Agents SDK has first-class
remote MCP support with durable state. Being allowed to read someone's Gmail is the hard
part, and it is a paperwork problem, not a technical one.

### 8.2 The four credential sources — the map

| Source | Who sets up | User does | Cost to us | Status |
|---|---|---|---|---|
| None — open server | Nobody | Paste URL | $0 | Free |
| Pasted token → `transport.headers` (old bucket A) | User, ~90 sec | Paste URL + token | $0 | Free |
| DCR — SDK self-registers | Nobody | Click Connect | $0 | Free where the vendor supports OAuth Dynamic Client Registration |
| Pre-registered client — our override (old bucket C) | Us, ~10 min/vendor | Click Connect | $0 for self-service vendors; weeks + CASA for the escape-hatch list | **Shipped** — GitHub is the live example (§8.4a) |

One code path — `addMcpServer()` — takes all four (§8.7). Everything else is data: which row
a given vendor uses is a field in the catalog, not a branch anyone has to remember.

**The old bucket B — a customer's admin registering their own OAuth app inside their own
workspace — is retired as the default model but not deleted.** It remains the correct shape,
kept as a named escape hatch, for the vendors where self-service registration on our side
either doesn't exist or costs real review: Google sensitive scopes, Slack's App Directory,
the Atlassian Marketplace, HubSpot's App Marketplace. For everyone else — Linear, Notion,
Figma, Airtable, Discord-class vendors — the pre-registered-client row above reaches the same
place at the same cost with no admin step for the customer at all, which is why it's now the
default rather than the exception. **Wired, not just planned, as of Aug 2026** — see §8.7's
"Bucket B" paragraph: it's the existing `oauth-registered` path with `secretSource: "team"`,
not a separate mechanism, so no catalog row has had to pay for it until the trigger fires.

**Where bucket B still applies, it's still the unlock.** The customer's admin creates an
OAuth *application* in Google Cloud (client ID + secret) — not a new Gmail account, a
permission mechanism that lets software reach the accounts they already have. Google does
not review an app that only touches the org that made it.

**Correction to the record, first made Aug 2026: "there is no bucket C" was wrong outside
Google.** (Superseded above — bucket C is now a shipped row in the four-source table, not a
correction still being argued.) What the correction actually settled, and what still
matters: the real cost of bucket C was never the paperwork; it's concentration. One registered app
means one client secret, and a leaked bucket-C secret exposes **every** customer's connection
to that vendor at once — unlike bucket B, where each customer's admin holds their own app and
their own blast radius. That is why bucket C waits on the credential vault being real, not on
review cost — and the vault work is now done (§8.8, open decision #9, closed 2026-08-20). See
§8.2c.

### 8.2b Email is bucket A, by app password (Aug 2026)

IMAP/SMTP with a per-account **app password** is a **bucket A** credential: no OAuth app, no
Google verification, no CASA assessment, no paperwork of any kind. This sidesteps §8.1's Job
2 rather than solving it, and §8.3 already licensed exactly this move: revisit consumer OAuth
**with a paying customer in front of us**, not before.

**Reachable:** Google Workspace/Gmail (app password, requires 2FA on), Zoho, Fastmail,
self-hosted, most small providers.

**Not reachable: Microsoft 365.** Basic auth for IMAP/POP on Exchange Online was disabled in
October 2022 — already done, not a future deadline. SMTP AUTH basic auth is disabled by
default for existing tenants at the end of December 2026 and unavailable by default for new
tenants after that; app passwords depend on basic auth and stop working when it does.
**Onboarding copy must say "Gmail and most providers" and must not promise Outlook.** Google
Workspace is the target; M365 needs OAuth and is therefore out until §8.3's trigger fires.

**Two hard build constraints:**

1. **Never hold the IMAP socket open.** IDLE is the natural implementation and it is §15's
   banned pattern — holding a DO open bills wall-clock the whole time it waits, ~100×
   difference (§9c.3, §11a.12 #2). **Connect on `this.schedule()`, fetch, disconnect.** Same
   shape as the existing digest.
2. **Workers TCP is fine, contrary to widespread blog claims.** `connect()` works; port 25 is
   blocked; 465/587/993 are fine. Sockets must be created **inside a handler or `alarm()`,
   never global scope**, and each one counts toward the concurrent connection limit. Blog
   posts asserting "V8 has no TCP sockets, SMTP is impossible" are written by REST email
   vendors and are wrong. `worker-mailer` is a dependency-free reference.

**Open decision #9 escalates from "blocking Phase 1" to "blocking the email agent."** The
AES-GCM single-Worker-secret vault (§8.8) was an acceptable stopgap for a Sentry read token.
**A mailbox app password reads and sends everything.** §8.8's own words — "not shippable to a
paying customer" — now have real weight. Either #9 moves up the queue before the email agent
takes a real user's credential, or `/onboarding` discloses it as bluntly as the BYOK screen
already does. Do not let this slide quietly.

**Provenance note, recorded honestly.** This decision rests on §8.1 and §8.3, which predate
it. A Reddit thread prompted the review; its evidence was thin (2 upvotes, and the reassuring
comment was deleted by a moderator). The reasoning above is ours and was already written
down — the thread confirmed nothing new. The CASA cost figure quoted there is one founder's
understanding; verify against Google's own documentation before repeating it anywhere
customer-facing.

**This does not make email the first job.** "Email" is a channel and a credential type, not a
job. §13's selection test still applies: *something a team currently does badly by hand that
no tool already does in one click.* "Triage my inbox" is the empty canvas one level down —
Gmail's own filters and a dozen AI inbox tools already claim it. Decision #3 (which bucket-A
tool ships first) is now partly answered — IMAP is a second reachable bucket-A credential path
— but the Sentry-triage candidate (§13) remains the one under active development. What email
would do on day one that a Gmail filter can't is unanswered, and per §13/§14c that question
waits for the MVP-validation phase, not this one.

### 8.2c Bucket C — shipped; the request form is prioritization, not a gate

| | Bucket B (customer's OAuth app) | Bucket C (our OAuth app) |
|---|---|---|
| Who registers | The customer's admin, inside their own workspace | Us |
| Blast radius of a leaked secret | One customer | **Every** customer connected to that vendor |
| Cost — most vendors (Linear, Notion, Figma, Airtable, Discord-class) | $0, no review | $0, self-service registration, no review |
| Cost — Google-class / directory-listed vendors (Google sensitive scopes; Slack App Directory, Atlassian Marketplace, HubSpot App Marketplace) | N/A — customer's own app, no review of us | Weeks of review + paid CASA assessment, or a directory-listing review |

**Shipped (Aug 2026).** GitHub proved the pre-registered-client path end-to-end — connect
flow and proactive refresh both verified against a real account (§8.4a). Bucket C is no
longer a deferred path waiting on a gate; it's a working row in §8.2's table with one vendor
live and a fixed list of ~10 more planned.

**The request form's role was narrower than the gate it was originally cast as.** The
original plan was to run the form first and let it pick which vendor to register, rather
than guess. That prioritization role stands unchanged — the form still ships, still tells us
which vendor to register against instead of guessing. What's retired is treating it as a
*blocker*: the user's call was to build against a fixed list of ~10 must-have,
most-commonly-used vendors directly, to see the bucket-C path work end-to-end instead of
waiting on a signal that might take a while to accumulate. Vendor list TBD beyond GitHub;
when picking the rest, keep the cost split above in view — self-service vendors
(Linear/Notion/Figma/Airtable/Discord-class, $0, no review) are reachable immediately, while
Google-sensitive-scope and directory-listed vendors (Slack App Directory, Atlassian
Marketplace, HubSpot App Marketplace) carry weeks of review and, for Google, a paid CASA
assessment — sequence accordingly rather than starting all 10 at once. Same shared-secret
blast-radius tradeoff as before still applies: one leaked bucket-C secret exposes every
customer connected to that vendor, not just one — which is exactly what platform-secret
custody (§8.8) exists to contain, kept apart from per-team credentials for that reason.

### 8.3 Why two buckets is enough for our buyer

**Our buyer is a 10-person team. They have a Slack admin. They have a Google Workspace
admin.** The consumer shape (bucket C, above) is not who we sell to.

**A + B covers what our buyer needs, at zero marginal cost, forever.** If a future customer
segment genuinely needs consumer-grade public OAuth, that is a business decision to revisit
with a paying customer in front of us — not a reason to rent someone else's paperwork now
for a case we do not have.

### 8.4 The third path — vendors' own MCP servers

Notion, Linear, Sentry, GitHub, Stripe and Cloudflare now run **official remote MCP
servers**. We connect as a client, the vendor handles their own auth and their own API
changes, we pay nothing and maintain nothing.

**Every vendor that ships one is a tool we get for free without building or renting
anything.**

### 8.4a MCP OAuth callback routing — decided (Aug 2026)

Not previously covered anywhere in this KB — §14a.4's `resolveIdentity()` gate runs before
route matching in `apps/agent/src/server.ts`, but a vendor's OAuth redirect (GitHub is the
only one wired so far) is an unauthenticated browser GET carrying only `?code/state/iss`. It
can never carry our own Bearer/`?token=` capability token, so it can't pass that gate like
every other route. **Correction to how this was labeled at the time: GitHub is bucket C, not
B** — we hold the registered OAuth app (§8.2, §8.2c), the customer's admin never enters the
loop. Consequence, found the hard way: every bucket-C connect attempt since the
feature was built had been failing silently at the callback — local storage across every prior
attempt (including one from before real auth existed, under the `team_dev` stub identity) only
ever had pending `state`/`code_verifier` keys, never a saved token. The connect flow had
apparently never completed once.

**The fix does not touch authentication, only routing.** The Cloudflare Agents SDK already
wraps every `StrandedAgent` DO request in an automatic callback check
(`Agent.onRequest` → `handleMcpOAuthCallback`, confirmed by reading the SDK's own source, not
assumed) that does the real validation — the OAuth `state` must match a pending connection
actually registered in *that* DO instance's own storage, PKCE verifier must match — so getting
the request to the right DO instance was the only missing piece, not a token-exchange
implementation.

The first attempt embedded `teamId` in the callback path itself (`/mcp/callback/{teamId}`) so
an unauthenticated request could self-route without needing identity. **This breaks against a
real vendor**: GitHub OAuth Apps validate `redirect_uri` by exact match against the registered
callback URL by default (confirmed against GitHub's own docs) — a per-team path 404s at GitHub
before ever reaching us. GitHub's opt-in "wildcard matching" would fix that, but widens what
redirect targets GitHub accepts (subdirectory wildcarding was part of what GitHub's own Aug
2022 callback-security hardening reined in) — not a trade worth making for a routing problem
that's entirely ours to solve.

**Decision: the callback path and host stay exactly what's registered with the vendor.** The
routing table (`state` → `teamId` + `agentName`, short-TTL) is written at connect time and
consumed once by `/mcp/callback` before `resolveIdentity()`'s gate. A forged or expired
`state` simply misses the lookup and falls through to the ordinary 401 — no team-existence
oracle, and the SDK's own state/PKCE check inside the DO remains the actual authentication;
this table only answers "which DO instance should even get a chance to check."

**Correction (Aug 2026): the routing table moved off KV, onto `PlatformDO`, and picked up
`agentName`.** The original KV namespace (`OAUTH_CALLBACK_TEAMS`) is retired — live-caught
against a real Sentry connect that completed the whole round trip (consent → callback) in
well under a minute and still got "Unauthorized," because the callback's KV `.get()` missed
the `.put()` written moments earlier. KV is eventually consistent across Cloudflare's edge (up
to ~60s propagation, per Cloudflare's own docs); a write and a read landing on different colos
is exactly that shape. `PlatformDO` was already a fixed-name singleton (§8.4/§8.8), so routing
the same mapping through it (`oauth_callback_routes`, a table on that DO) gives read-after-
write consistency for free — the write and the read of a given `state` always hit the same
object. Separately, the mapping used to carry only `teamId`, which was silently correct for
the *first* agent connected to a vendor (its OAuth state happens to live in `agent_default`'s
own DO storage) and silently wrong for any other agent — the callback still routed to
`agent_default`, found no matching state there, and fell through the SDK's own OAuth-callback
check entirely, surfacing as a bare "Not implemented" with nothing pointing at the real cause.
`agentName` is now stored alongside `teamId` so the callback always reaches the DO instance
actually holding the pending state.

**Two more live-caught bugs in this same path, both from the same real custom-vendor OAuth
test (Aug 2026):**

- **A `CREATE TABLE IF NOT EXISTS` does not add a column to a table that already exists.**
  `oauth_callback_routes` predates the `agentName` column above — the live `PlatformDO`
  singleton already had the table from before per-agent routing existed, so the migration
  silently never landed in production and every callback started throwing `SqlError: ... has
  no column named agent_name`. Fixed with the same `try { ALTER TABLE ... ADD COLUMN ... }
  catch {}` backfill idiom `team.ts` already uses elsewhere for this exact situation — a
  general rule for this codebase's DO-SQLite tables, not specific to this one: a new column on
  an existing table needs an explicit backfill, `IF NOT EXISTS` alone will not do it once a
  table has shipped to production once.
- **A pasted client id/secret (the "team" `secretSource` path, §8.7) has to survive past the
  DO instance that received it.** `connectOAuthRegisteredVendor` stashed the pasted
  `clientId`/`clientSecret` only in an in-memory field, needed synchronously (no `await`
  available) for the *initial* connect's PKCE step. But the callback is a separate request
  that can land on a freshly-woken instance of the same DO with that field empty — and unlike
  a normal DCR flow, the base OAuth provider's own durable-storage fallback couldn't help
  either, since that lookup is keyed by `clientId`, and nothing had ever durably recorded
  *which* `clientId` a given vendor resolved to. Symptom: the SDK's own `auth()` throwing
  "Existing OAuth client information is required when exchanging an authorization code," a
  100% reproduction on any custom "OAuth app" vendor connect, not an intermittent race. Fixed
  by durably persisting `serverId → {clientId, clientSecret, scopes}` at connect time (the one
  point in this flow with `await` available), read back by `clientInformation()` whenever the
  in-memory stash is empty (`apps/agent/src/mcp-oauth-provider.ts`'s `saveStaticOAuthClient`).

Verified end to end with a real GitHub account, twice: once for the connect flow itself (full
consent → callback → token-saved round trip, the first time this had ever completed), and once
for proactive refresh (§9) — a temporary `/debug/mcp/refresh` route (same pattern as the other
`/debug/mcp/*` aids) forces `doRefreshVendorOAuthConnection`'s real `refresh_token` exchange to
run immediately via `needsProactiveRefresh`'s existing `elapsedFraction` parameter (`0` instead
of the default `0.75`), rather than fabricating a stored token's `obtained_at` by hand-editing
Durable Object storage. Confirmed by the stored token's bytes changing and a clean run with no
`markBroken()`/error activity logged — a real refresh_token exchange against GitHub's servers,
not a simulated one. The test connection used the developer's primary GitHub account (broad
scopes: `repo`, `delete_repo`, `workflow`, etc.) since no throwaway account was on hand —
revoked from the GitHub side immediately after verification. A fresh authorization (ideally
against a dedicated test account) is needed before this local-dev connection is usable again.

### 8.5 Decision

**MCP-only, email excepted. That is the entire tool layer. There is no fourth path.**
(Supersedes the earlier framing of this decision as "ship A, B and vendor MCP servers" — the
substance is unchanged, the shape is now stated in terms of §8.2's four credential sources
rather than the retired bucket labels.)

- Every tool is reached through an MCP server — the vendor's own, or a custom URL a user
  pastes in (§8.7) — never a hand-written schema against a vendor's REST API
- **Email is the sole exception**, because IMAP is a protocol, not a vendor with an MCP
  server to point at (§8.2b)
- No aggregator behind our interface, optional or otherwise
- No BYO-anything beyond "paste any MCP server's URL" — if a tool isn't reachable through one
  of §8.2's four sources, it isn't supported yet, and that is an honest answer, not a
  workaround
- Nothing to buy, nothing to grandfather, nothing to re-check before a pricing deadline

This keeps the §11 BYOK logic clean instead of extending it: **BYOK for inference. Nothing
rented for tools, period.**

### 8.6 Tools are an input, not the product

**The line, held clean:**

> A tool-aggregator gives an agent tools. Stranded gives a team an agent that remembers,
> keeps working when the laptop closes, and can be asked what it did yesterday.

Tools are an **input**, not the product. **Never describe ourselves by integration count.**
Removing the aggregator option makes this easier to hold, not harder — there is no shortcut
sitting behind our own interface tempting us to lean on someone else's catalog as a selling
point.

### 8.7 The tool layer's shape — one code path, four sources (shipped, Aug 2026)

```
vendor catalog (tools/mcp-servers.ts, in git)  +  TeamDO's custom_mcp_servers (paste-a-URL)
        ↓
connectVendor() ← one function, every auth type, every source
        ↓
addMcpServer() ← the SDK's own connect primitive, unchanged
```

Built as designed, with two corrections found only once real code had to satisfy real
constraints — recorded here rather than silently matching the original sketch.

**The catalog — `VendorMcpServer`/`VendorAuth` in `apps/agent/src/tools/mcp-servers.ts`**,
not `TOOL_CATALOG_ENTRIES` (that stays the unrelated bucket-A hand-written-tool list:
`sentry`, `imap`, in `agent-profile.ts`). `auth` is a discriminated union matching §8.2's
four rows — `{type:"none"}` / `{type:"token", credentialProvider}` / `{type:"dcr"}` /
`{type:"oauth-registered", secretSource, ...}` — one real entry today (`github`).
`oauth-registered` itself splits on `secretSource` (added Aug 2026, see "Bucket B" below):
`{secretSource:"platform", clientIdEnvVar, scopes?}` is bucket C (our app — github's shape);
`{secretSource:"team", scopes?}` is bucket B (the customer's own app) — no catalog row uses
the `"team"` half yet.

**Correction 1: `clientId` is an env-var name, not a literal string.** The original sketch
(`clientId: "lin_abc123", // public, safe in git`) assumed one client id per vendor. GitHub's
own dev and production OAuth Apps are two separate registrations with two different client
ids (redirect URIs must match exactly — §8.4a), so the catalog stores which Worker var to
read (`clientIdEnvVar: "GITHUB_OAUTH_CLIENT_ID"`), not the value — same idiom
`AGENT_PUBLIC_URL` already uses for the same reason. `clientSecret` never appears in the
catalog at all, exactly as designed — looked up by vendor `id` from PlatformDO (below) at
connect time.

**Correction 2: platform secrets live in a singleton `PlatformDO`, not a D1 table.** The
original plan was D1 (`platform_secrets` table). Once it came out mid-build that
`CREDENTIAL_KEY` (the Secrets Store root key, §8.8) binds only to this `agent` Worker and D1
only binds to `web`, that plan would have required either binding the root key onto `web`
too (widening its blast radius onto the Worker with the largest, least-controlled dependency
surface) or adding a decrypt-on-request endpoint crossing the service binding. Built instead
as `PlatformDO` (`apps/agent/src/platform.ts`) — one singleton Durable Object
(`idFromName("platform")`), one table (`vendor_id`, `ciphertext`, `iv`), encrypted directly
under `CREDENTIAL_KEY` with no per-vendor DEK (platform secrets have no tenants to isolate
from each other, unlike team credentials' envelope encryption, §8.8). Seeded via an
owner-only admin route, `POST /debug/platform-secret`, gated on a dedicated
`PLATFORM_ADMIN_SECRET` Worker secret checked *before* `resolveIdentity()` runs — deliberately
not reachable by any team's own capability token, since this store is shared across every
team connected to a vendor, unlike everything else `resolveIdentity()` gates.

**The synchronous-callback gotcha, hit and fixed exactly as anticipated.** The SDK calls
`StrandedAgent.createMcpOAuthProvider()` synchronously from inside `addMcpServer` — no
`await` available there, so an async PlatformDO read can't happen inside it.
`connectOAuthRegisteredVendor(vendorId, url, clientId, clientSecret, callbackHost,
callbackPath)` is the fix: it stashes `{clientId, clientSecret}` on a
`pendingOAuthClients` instance map *before* calling `this.addMcpServer(...)`, and
`createMcpOAuthProvider()` reads that map synchronously. Verified live against a real
`wrangler dev` Durable Object (not just reasoned through): the first attempt, before this
ordering was understood, produced exactly the failure mode predicted —
`createMcpOAuthProvider` observed an empty map and the MCP SDK fell through to its own
Dynamic Client Registration attempt, which GitHub's server correctly rejects
("Incompatible auth server: does not support dynamic client registration"). Stashing before
the call, not after, fixed it; a second run produced a real, correctly-formed
`accounts.github.com` consent URL with the right `client_id` and `redirect_uri`.

**The connect function — `connectVendor()` in `server.ts`.** One function, branching only on
`auth.type`, exactly as designed: `none` → bare `addMcpServer`; `token` → same plus a
`transport.headers` Bearer token pulled from the team's existing credential vault; `dcr` →
same as `none`, SDK returns `authUrl`; `oauth-registered` → the stash-then-call sequence
above. A thin wrapper, `connectVendorMcpServer()`, resolves a bare vendor id against the
static catalog first, then a team's own custom servers, before calling `connectVendor` —
"same connect function, zero extra code" holds for both sources.

**Custom servers — shipped.** `POST /api/team/mcp/custom` (`name`, `url`, optional `token`)
slugs the name (collision-checked against the catalog), rejects non-`https://` URLs and a
static private/loopback/link-local/metadata-hostname blocklist, writes a connection record to
TeamDO's new `custom_mcp_servers` table (`id`, `label`, `url`, `auth_type`), stores the token
via the *existing* per-team credential vault (`setCredential`, keyed by the same id) if one
was given, then calls the same `connectVendor`. **One correction to the source doc's own
claim, made honest rather than repeated**: "the SDK blocks private IPs, link-local, and cloud
metadata endpoints before connecting" was not found anywhere in this repo's installed `agents`
package when checked — that specific claim was unconfirmed, not verified. Built the blocklist
above as our own defense in depth instead of relying on it. It's hostname-based, so it does
not catch DNS rebinding after the check runs and before the SDK's own fetch — a real,
acknowledged gap, not a false sense of completeness.

**A real regression, found and fixed (Aug 2026): a URL-only custom server (`auth_type =
'none'`) that turned out to need OAuth was unconnectable, hard-failing instead of falling
through to DCR.** `auth: {type: "none"}` reads as "definitely no auth" for a catalog entry we
control, but a custom server's "no credential pasted" only ever meant "nothing to offer up
front" — the paste-a-URL form has no way to know in advance whether the vendor demands OAuth.
`connectVendor()`'s `"none"` case called `addMcpServer()` without `callbackHost`/
`callbackPath`, so a connection landing in `AUTHENTICATING` had nowhere to send a consent
redirect: the SDK throws (`"OAuth configuration incomplete: missing authUrl"`) instead of
returning `state: "authenticating"` with a real `authUrl` — reproduced live, not assumed,
against `https://observability.mcp.cloudflare.com/mcp` (a real Cloudflare-hosted, DCR-capable
MCP server), which came back a 500 before the fix. `ensureVendorMcpServersConnected`'s
self-heal loop had the identical bug in its own `"none"` branch — worse there, since a thrown
error in that background wake-time loop is invisible (no route handler to surface it to, and
no other candidates in the loop get processed after it either, since there's no per-candidate
try/catch). Fixed at both call sites by passing `callbackHost`/`callbackPath` unconditionally
for `"none"`, identical to what `"dcr"` already does — the fix is a fallthrough, not a new
branch: `"none"` now means "let the SDK decide, which includes accepting an OAuth challenge,"
in both places, at zero cost to a server that really is open (the options are simply unused).
Re-verified against the same Cloudflare server after the fix: `state: "authenticating"` with a
real `authUrl` carrying Cloudflare's own DCR-registered `client_id`, proving DCR itself
completed, not just that the throw went away. Predates the bucket-B build below — this was
already broken in "Custom servers — shipped" above; bucket B didn't introduce it, checking
bucket B's own assumptions is what surfaced it.

**Bucket B — wired, not yet used (Aug 2026).** §8.2's escape hatch (Google sensitive scopes,
Slack App Directory, Atlassian Marketplace, HubSpot App Marketplace) turned out to be the
same `oauth-registered` path with the secret sourced differently, not a new auth type —
confirmed once the code existed to check it against. `secretSource: "team"` on a catalog
entry means no `clientIdEnvVar`: instead `TeamDO.setOAuthAppCredential(vendorId, clientId,
clientSecret)` stores the pair the customer's own admin pastes, JSON-encoded under an
`oauth-app:`-prefixed key in the *same* `credentials` table/vault `setCredential` already
writes to — no new table, no second encryption scheme. `connectVendor()`'s
`oauth-registered` case branches on `secretSource` before the same stash-then-call sequence
above; `TeamDO.doRefreshVendorOAuthConnection` branches the same way for proactive refresh.
`POST /api/team/mcp/oauth-app` (owner/admin-gated, same shape as `/api/team/mcp/custom`)
is the paste route; the Connections page renders a client-id/secret form in place of the
plain Connect button whenever a catalog entry needs one and doesn't have one yet
(`needsOAuthApp && !hasOAuthApp`, from `/api/team/connections`). **No catalog row sets
`secretSource: "team"` today** — this is the mechanism the trigger fires into, not a shipped
vendor. Trigger, unchanged from §8.2: the first customer who asks for one of the named four.
Adding that vendor then is one catalog row plus a real MCP URL; zero new code.

**Bucket B for custom servers — shipped and live-verified (Aug 2026).** The paste-a-URL
form (`/api/team/mcp/custom`) got a third auth mode: `clientId` + `clientSecret` (+ optional
comma-separated `scopes`) alongside name/url — no separate form, no `authorizeUrl`/`tokenUrl`
fields (RFC 8414/9728 discovery resolves those against the server's own `url`; asking for them
would be rebuilding the catalog-row version by another name). Wiring needed **zero new
branches** in `connectVendor()`: `customServerToVendor()` maps a `custom_mcp_servers` row with
`auth_type = 'oauth'` to `{type: "oauth-registered", secretSource: "team"}`, and the existing
"team" branch already keys the vault by `server.id` — a custom server's slug works exactly
like a catalog vendor's id there. `TeamDO.custom_mcp_servers`'s `auth_type` CHECK constraint
had to widen from `('none','token')` to `('none','token','oauth')`; since `CREATE TABLE IF NOT
EXISTS` is a no-op against an already-deployed table and SQLite can't `ALTER` a CHECK
constraint in place, `ensureReady()` now reads the table's own compiled SQL back from
`sqlite_master` and rebuilds it (rename → recreate → copy rows → drop) exactly once if `oauth`
isn't in the constraint yet — verified both against a standalone in-memory SQLite (old
constraint really does reject `'oauth'`; migration preserves existing rows; second run doesn't
re-migrate) and implicitly by the live test below succeeding against this repo's own
already-populated local dev state. Disconnect now deletes both possible credential shapes
unconditionally (`deleteCredential` for `token`, `deleteOAuthAppCredential` for `oauth`) rather
than reading `auth_type` back first — the other delete is just a no-op on a row that was never
written. Proactive refresh (`refreshVendorOAuthConnections`) now also sweeps
`custom_mcp_servers WHERE auth_type = 'oauth'`, not just the static catalog.

**Live-tested end-to-end against GitHub's real MCP server**, exactly per this task's own
verification note ("you can verify most of it against GitHub... proves the path end to end
before a real customer does") — a throwaway team (`team_bucket_b_verify`), a fake client
id/secret (no second GitHub OAuth App was actually registered), real network discovery against
`api.githubcopilot.com/mcp/`. Confirmed: the returned `authUrl`'s `client_id` was the
team-pasted value, never `GITHUB_OAUTH_CLIENT_ID` or anything from PlatformDO — proof the
"team" branch, not "platform", was actually taken; `redirect_uri` matched the new
`/api/team/connections` `callbackUrl` field exactly; disconnect removed the row and both
credential shapes (re-adding the same slug afterward got a fresh `client_id` in its `authUrl`,
proving the old credential was really gone, not just orphaned); both-token-and-oauth and
oauth-missing-a-field submissions were rejected with the intended 400s.

**Superseded below: `scopes` was found to not always be honored, then fixed by not asking when
it wouldn't be.** Originally: `@modelcontextprotocol/client`'s `auth()` resolves the requested
scope in a fixed priority — a WWW-Authenticate header's scope, then the vendor's own
protected-resource-metadata `scopes_supported`, then (last) `provider.clientMetadata.scope`,
which is where `VendorMcpOAuthProvider.clientMetadata`'s override puts the pasted scopes.
GitHub's MCP server publishes `scopes_supported`, so it won: the first live test's `authUrl`
carried GitHub's full default scope list, not the `repo, read:org` that was submitted. Ripping
the field out would have been wrong (it's the correct, and only, mechanism for a vendor that
*doesn't* publish `scopes_supported`) and silently shipping it as if it always worked would
have been worse. The actual fix — probe before rendering, not after — below.

**The progressive-form fix (Aug 2026).** The ordering problem with fixing this at connect time:
scopes are already baked into the authorize URL by then, so any correction is either "redirect,
then find out the field did nothing" or a mid-flow interruption the customer didn't sign up
for — worse than the field just always being there. Instead, `POST
/api/team/mcp/probe-scopes` (owner/admin-gated, reuses `rejectUnsafeVendorUrl` — no second SSRF
check for a second server-side fetch of a user-supplied URL) calls
`discoverOAuthProtectedResourceMetadata(url)` — the same RFC 9728 lookup
`discoverOAuthServerInfo` already does internally, called directly here since only
`scopes_supported` is needed, not the authorization-server metadata that comes with it. The
Connections page debounces this against the pasted URL as soon as it looks like a real
`https://` URL — keyed on the URL alone, not the auth-mode toggle, so switching into "oauth"
mode after typing shows the right thing immediately instead of waiting on a fresh round trip.
`scopes_supported` present (a non-empty array) → the scopes field is never rendered; the
discovered list is shown read-only instead, and nothing is submitted for `scopes` at connect
time either, since it would be shadowed regardless. Absent → the free-text field renders,
unchanged from before. Duplicating one field of a discovery step the SDK also does is an
accepted, named tradeoff — small drift risk if the SDK changes where it looks, benign failure
mode (probe fails or times out → field renders, same as today, never worse). Live-verified
against three cases: GitHub's real MCP server (returned its actual scope list), a
`127.0.0.1` URL (rejected by the reused SSRF check, not a separate one), and a URL with no RFC
9728 metadata at all (`scopesSupported: null`, form falls back to the field).

**Where connections live — matches the design.** Credentials and the custom-server registry
live in **TeamDO** (§9b.3 rule 1); the **Agent DO** holds the live `this.mcp` connections,
re-established from the registry on wake (`ensureVendorMcpServersConnected`, generalized past
its old header-auth-only, `agent_default`-only self-heal). Each agent's `agent_profile` now
carries `enabled_vendors` (a JSON id array, new column, defaults to `[]` for a brand-new
agent — "short, not all of them" is the *default*, not just guidance) — set the moment a
human clicks Connect or Disconnect (`setVendorEnabled`, the only two call sites), never
reachable from `propose_config` or any tool. **This is the permission model, and it's real
for `none`/`token`-auth vendors today**: `ensureVendorMcpServersConnected` only ever
reconnects a vendor this agent's own `enabled_vendors` already lists. For `oauth-registered`
vendors (GitHub today) the SDK's own DO storage keeps an established connection alive across
hibernation without any self-heal step, so `enabled_vendors` is bookkeeping there for now
(written on connect/disconnect, not yet the thing that gates a reconnect) — an honest scope
limit, not an oversight: generalizing per-agent *routing* for vendor connections (today still
hardcoded to `agent_default`, same constraint the original bucket-B connect flow already had)
is real further work, deliberately out of this pass.

**Two things that will bite — unchanged from the design, still ahead of us:**

- **Wake cost.** Ten vendors means ten connections on every wake, and DO wall-clock is the
  largest variable cost line (§9c.3, §11a.12). `enabled_vendors` defaulting to empty is the
  guardrail; nothing yet enforces a ceiling if a team enables many anyway.
- **Prompt bloat.** Ten MCP servers can mean 100+ tool definitions in every prompt, on the
  customer's BYOK bill. §8.9's Code Mode trigger (4+ vendors on one agent) is still just a
  documented trigger, not a build.

**The security line — enforced, not just stated.** The enabled-vendor list is set only by a
human via the Connections page's connect/disconnect actions; `AgentProfileRow.enabled_vendors`
is excluded from `AgentProfilePatch`'s type entirely, so there is no code path by which a
`propose_config` proposal — or anything else the model can trigger — could touch it, mid-run
or otherwise.

### 8.8 Credential custody — back to us

- Encrypt at rest. One key per team where practical
- Steer users toward webhooks and scoped read tokens in the UI examples. **Do not put
  "Stripe secret key" on the example screen**
- The agent never sees the credential. The tool layer injects it into the outbound request

Open decision #9 (encryption scheme, accepted key types) is **blocking Phase 1**.

**Sprint-scoped answer (§14b), updated (Aug 2026): envelope encryption, per team.** Each
team's `TeamDO` now generates its own random AES-256 DEK on first credential write
(`getDek()`, `apps/agent/src/team.ts`), stored wrapped (encrypted) under one root Worker
secret (`CREDENTIAL_KEY`, unchanged name) rather than using that secret to encrypt
credentials directly. Closes the `TODO: per-team keys` that stood since the original sprint
stopgap. Two correctness details worth keeping, because they're the kind of thing a later
pass "simplifies" away: (1) `getDek()` is not safe to call twice concurrently and assume the
first caller's DEK wins — DOs are single-threaded only *between* awaits, so two near-
simultaneous first writes can each generate a DEK; the fix is `INSERT ... ON CONFLICT DO
NOTHING` followed by reading the row back, so every caller ends up using whichever DEK
actually landed. (2) `getCredential` runs on every chat turn (`beforeTurn`) — a row encrypted
under a since-replaced key must not throw there, or every turn dies instead of falling
through to the "add a key" prompt; `decryptSecret` failure is caught and treated as no
credential.

**Root key moved into Cloudflare Secrets Store (Aug 2026) — code shipped, production cutover
still pending.** `CREDENTIAL_KEY` is now a `secrets_store_secrets` binding
(`SecretsStoreSecret`, read via `await env.CREDENTIAL_KEY.get()` — confirmed against
Cloudflare's docs that this is an async call, not a plain string like a regular Worker
secret) rather than a flat Worker secret. `getDek()` is the one call site, unchanged
otherwise. Verified locally: a local Secrets Store secret was created with the same value the
old plain `CREDENTIAL_KEY` held, so already-encrypted local dev rows keep decrypting;
`setCredential`/`getCredential` round-trip confirmed; `tsc --noEmit` clean.

**This does not fully close open decision #9 yet — one step remains, deliberately not run
automatically.** The local dev cutover is done; **production still has the root key as a
plain Worker secret**, and `wrangler.jsonc`'s `secrets_store_secrets` block currently points
at the *local* dev store (`store_id: "stranded-local"`) — deploying as-is would fail, not
silently corrupt anything, but it isn't a real production cutover either. Closing this for
real needs: create a real remote store (`wrangler secrets-store store create ... --remote`),
create the secret there with the current production `CREDENTIAL_KEY` value (`wrangler
secrets-store secret create ... --remote`), swap `wrangler.jsonc`'s `store_id` to the real
one, deploy, verify a real team's credential still decrypts, **then** delete the old plain
secret (`wrangler secret delete CREDENTIAL_KEY`). Get this wrong and every team's stored
credentials stop decrypting in production — this is why it's a separate, explicitly-confirmed
step rather than bundled into this pass. No migration was written for pre-existing rows
encrypted under the old flat-key scheme — this is pre-launch dev data; a stale row just
degrades to "no credential," per the note above, and gets overwritten next time someone
re-pastes it through onboarding.

**Two kinds of secret, kept apart (shipped, Aug 2026).** Everything above is **team
credentials**: a user's own API key or OAuth token, one per team, in the per-team DEK scheme
this section describes. Bucket C's pre-registered clients (§8.2, §8.2c) introduce a second,
structurally different kind: **platform secrets** — our own OAuth client secrets, one per
vendor, shared across every team connected to that vendor. These do not live in the same
place:

- **Team credentials** → per-team DEK → `TeamDO`, via `setCredential()`/`getCredential()`
  exactly as above.
- **Platform secrets** → a singleton **`PlatformDO`** (`apps/agent/src/platform.ts`), not
  D1 — see §8.7's "Correction 2" for why the original D1 plan changed once it came out that
  the Secrets Store root key binds only to this `agent` Worker, never to `web`. Encrypted
  directly under `CREDENTIAL_KEY`, no per-team DEK layer (platform secrets have no tenants).
  Client IDs are public config, sourced via an env-var name the catalog names
  (`clientIdEnvVar`), not stored as ciphertext at all.

**Platform secrets never flow through `setCredential()`/`TeamDO`.** That call path is scoped
to one team's DEK; a platform secret shared across every team connected to a vendor has no
single team to belong to, and routing it through the team path would either duplicate it
per-team (defeating the point of a shared client) or silently scope a shared secret to
whichever team's DEK happened to touch it first. `PlatformDO` is a genuinely separate class,
separate storage, separate RPC surface — `getPlatformSecret()`/`setPlatformSecret()`, never
`getCredential()`/`setCredential()`. The root key stays the one thing Secrets Store holds —
both paths decrypt under it, but through two different Durable Object classes with two
different access patterns, not one.

### 8.9 Code Mode — a deferred lever, with a trigger

| | Direct tool calls | Code Mode |
|---|---|---|
| Model sees | Each tool definition | **One** code tool |
| Intermediate results | Enter the context after every call | **Stay in the sandbox** |
| Best for | Small known tool sets | Composition, dependent calls, large catalogs |

**Not Phase 1. Trigger to revisit: when a customer's agent routinely exceeds ~15 tool calls
per run, or when the tool catalog outgrows one prompt.** Given a concrete number (Aug 2026):
**the moment one agent has 4+ vendors enabled** (§8.7) — ten MCP servers can mean 100+ tool
definitions in every prompt, on the customer's own BYOK bill, well before 15 tool calls in a
single run would ever fire the older trigger.

---

## 9. Token refresh — the 3am problem

The mistake is refreshing **reactively** — call the API, get a 401, scramble. Claude Code
can do that because a human is present. Our agent runs at 3am.

1. **Refresh before the run, not during it.** On wake, check every token needed. Expiring
   within the hour → refresh now, while nothing is half-done.
2. **One refresh at a time per connection.** Use a lock — one Durable Object per
   connection, refreshes serialize for free.
3. **Handle rotating refresh tokens.** Store the new one in the same transaction as the
   access token.
4. **On genuine failure, stop cleanly.** Mark connection broken, pause the agent, notify.
   **Never retry in a loop at 3am.**

---

## 9a. Memory — what the platform gives us, what we build

### 9a.1 Do not adopt Supermemory

- The self-hosted artifact is a **binary on a machine**, not a Worker
- The hosted API is a **second variable cost line** from a funded company walking toward our
  buyer
- **Memory is the thing that accumulates.** Outsource inputs, never outsource the thing
  customers cannot leave behind

### 9a.2 Do not build vector search in Phase 1 — and the interface makes that safe

Cloudflare's built-in `AgentSearchProvider` uses Durable Object SQLite with **FTS5** as its
default. Their own agent team reached for keyword search, not embeddings.

The provider is **pluggable**. The Session requires only that a provider expose a `search()`
method. **FTS5 is a default, not a constraint.** Swapping is a **one-object change**.

**The escape hatch is named: Cloudflare AI Search** — a managed retrieval pipeline over R2,
a website, or uploaded files, reached through an `ai_search_namespaces` binding. First-party,
no new vendor. **Check its pricing before adopting** — §4.2's rule applies to Cloudflare too.

**§9a.2 update (Aug 2026):** the vector escape hatch now has two named doors, both unadopted.
(1) Cloudflare AI Search — retrieval over R2/files, already recorded above. (2) **Cloudflare
Agent Memory** — a first-party memory product with automatic fact extraction and recall,
profiles scoped to users/agents/tenants/teams. Private beta, unpriced; Cloudflare states at
least 30 days' notice before billing starts. §4.2's rule applies: do not put an unpriced
third-party meter under our published flat rate. Trigger to revisit: it leaves beta with a
published price, OR a paying customer reports memory missing something obvious. Neither has
happened. FTS5 stays.

Also note for §3.4/§4.3: Agent Memory's profiles include team scope. One of our two remaining
"ours" rows now has a platform primitive underneath it. Not fatal — they ship a memory store
keyed by a string; we ship billing, seats, invites, permissions and the write-path governance
around it (§4.4 still holds). But the line thinned again, on schedule.

### 9a.3 What the Agents SDK Session API already provides

- **`this.sql` / `this.setState()`** — a hard drive. Storage, not memory
- **The Session API** — manages **conversation history** (tree-structured, branchable,
  full-text searchable) and **context memory** (blocks injected into the system prompt)

| Type | Provider has | Tool generated | In the prompt | Use for |
|---|---|---|---|---|
| **Read-only** ("soul") | `get()` | — | Full content | Identity, instructions, constraints |
| **Writable** ("memory", "todos") | *omit provider* → auto-wires to SQLite | `set_context` | Full content + token indicator | Short notes, learned facts. **The self-improvement loop** |
| **Searchable** ("knowledge") | `search()` | `search_context` | A count only | Large collections of small entries |
| **Loadable** ("skills") | `load()` | `load_context`, `unload_context` | Titles and descriptions only | Whole documents — runbooks, playbooks |

**Push vs pull:** read-only and writable blocks are in the prompt every call. Searchable and
loadable blocks sit *outside* it.

### 9a.3b Prompt caching — a hard design rule, with money attached

- **`freezeSystemPrompt()`** renders once and returns the same value thereafter
- **`withCachedPrompt()`** persists the frozen prompt through hibernation and eviction
- **`refreshSystemPrompt()`** — **call it between turns, never mid-turn**

> **Rule: never refresh the system prompt mid-turn.**

It is *their* BYOK bill, not ours — which makes it both a quality signal we can point at and
a silent way to look expensive.

### 9a.3c Compaction

**Macro-compaction** summarises ranges of older messages using overlays applied at read
time. Originals are never deleted. Iterative, boundary-aware, configurable via
`protectHead` and `tailTokenBudget`.

**Micro-compaction** works per message: `truncateOlderMessages()` shortens long tool outputs
on a copy. **This matters for us** — agent tool outputs get large.

**Status: already active, not something we build (confirmed 2026-08-25).** `@cloudflare/think`
0.15.1's `_assembleModelMessages()` (`node_modules/@cloudflare/think/dist/think.js:2463`) calls
`truncateOlderMessages(...)` with no options on every single turn — the harness's turn entry
point and its mid-turn proactive-recompaction guard both go through this one method, per its
own doc comment. Unconditional, and not configurable via any public API: `TurnContext.messages`
(the `beforeTurn` hook's own input) is documented as "Assembled model messages (truncated,
pruned)" — by the time a subclass ever sees it, truncation has already run with the library
defaults (`keepRecent: 4`, `maxToolOutputChars: 500`, `maxTextChars: 10000`). Verified
behaviorally, not just by reading the call site: the same no-options call against an 8-message
transcript with an oversized tool result and an oversized text block truncated both (20,099 →
664 chars; 21,027 → 10,054 chars, the latter carrying `truncateOlderMessages`' own `"...
[truncated N chars]"` marker) while leaving the last 4 messages byte-for-byte untouched. Nothing
in `apps/agent` needs to call this — it was never actually the gap the memory build-out's status
table assumed it was.

### 9a.4 What is ours — and it is a custom provider

`AgentSearchProvider(this)` binds to *this agent's* Durable Object. **Point the provider at
the Team DO instead and the block becomes team-scoped.** That is the entire mechanism.

```ts
const session = Session.create(this)
  .withContext("soul",      { provider: teamSoul(env, teamId) })          // team
  .withContext("memory",    { description: "Learned facts", maxTokens: 1100 })  // agent
  .withContext("knowledge", { provider: new TeamSearchProvider(env.TEAM_DO, teamId) })
  .withContext("skills",    { provider: new R2SkillProvider(env.SKILLS, { prefix: `teams/${teamId}/` }) })
  .withCachedPrompt();
```

| Block | Scope | Holds |
|---|---|---|
| `soul` | **Team** | How this team's agents behave |
| `memory` | **Agent** | Its own scratchpad — free, auto-wired |
| `knowledge` | **Team** | **The shared brain** |
| `skills` | **Team** | Runbooks and playbooks, R2, one prefix per team |

`TeamSearchProvider` is three methods — `get`, `search`, `set` — against the Team Durable
Object. **Days, not weeks.** This is the differentiator.

**What remains genuinely ours:**

1. **Team scope**, above — the axis Cloudflare does not build on (§4.4)
2. **The write path.** **Self-improvement is 90% write path, 10% read path**
3. **Wrapping it.** Session is experimental. Put it behind our own `memory` interface

### 9a.5 Known limits, accepted

- **Keyword search misses paraphrases.** A month-six problem with paying customers
- **The model must choose to search.** Retrieval quality becomes prompt-writing quality
- **Token counting is heuristic** — tiktoken's 80–120MB heap exceeds the Workers 128MB
  limit. Budget slack
- **Compaction calls an LLM we supply** — on the customer's BYOK key, so $0 to us
- **`search_context` costs Durable Object wall-clock.** Pull retrieval is cheaper in tokens,
  more expensive in DO seconds

### 9a.6 The write path — decided

**Product quality lives in the write path.** Do not copy Supermemory's architecture. A
knowledge graph over 300 operational facts is a solution in costume.

**The four rules. One small-model call at the end of each run.**

1. **Extract only durable facts.** Test: *will this still be true next week?*
   **Most memory systems fail here, not at retrieval — they record events instead of facts.**
2. **Dedupe before writing.** Near-match → update rather than add. One FTS5 query.
3. **Supersede, do not append.** Mark the old one stale rather than deleting.
4. **Decay by use, not by age.** Store `last_retrieved`. Evict what nobody has needed.

Plus, free now and impossible to backfill: **attribute every memory** — who, when, which
agent, which run.

**~150 lines. It will beat a knowledge graph at our scale.**

| | Per-agent `memory` | Team `knowledge` |
|---|---|---|
| Written by | The model, via `set_context`, mid-turn | End-of-run extraction, gated |
| Blast radius | One agent | **Every agent, every person** |
| Standard | Loose — it is a scratchpad | **Strict — one bad note pollutes the company** |

**Deferred explicitly:** entity extraction, relation graphs, semantic dedupe, consolidation
passes.

**Day-1 status (Block 5):** shipped — rule 1 (extraction, gated end-of-run via
`onChatResponse`, on a cheap Workers AI model, never the customer's chat model), rule 3
(supersede: same-key upsert preserves the prior value in `superseded_value` rather than
deleting it), rule 4 (decay by use — see "Rule 4, shipped 2026-08-25" below), and attribution
(who/when/which agent/which run, all four columns). **Not** shipped, and don't file as done:
rule 2's near-match dedupe (what's live is exact-key upsert, not FTS5 semantic-similarity
matching — a smaller, different thing; still waits on Cloudflare Agent Memory). **Real cost
of the rule-2 gap, confirmed 2026-08-25 (§13):** one fact ("NODE-1 is noise") ended up stored
as 7 separate entries under different keys across a handful of test runs — this isn't
hypothetical at even small usage volumes.

**Rule 4, shipped 2026-08-25 (`knowledge-decay.ts`).** Coming off the Agent Memory bench
alongside rule 2 — parked next to each other because they sit adjacent in the KB, not because
they're the same kind of problem. Rule 2 is storage (semantic similarity, still Agent
Memory's job); rule 4 is governance — which facts the product treats as live, and whether a
human's word outranks a scheduler's. That survives an Agent Memory migration, so it was built
now rather than waiting.

- **Prerequisite resolved, not worked around.** The TODO this entry replaces said
  `AgentSearchProvider.search()` doesn't report which rows a query matched, so there was no
  cheap way to stamp only those rows. Confirmed by reading the SDK source
  (`node_modules/agents/dist/experimental/memory/session/index.js`): `search()` really does
  return one formatted string, not structured rows. Fix: retrieval now runs the identical
  `MATCH`/`rank`/`LIMIT` query directly against the same `cf_agents_search_fts` table
  (`knowledge-decay.ts`'s `searchKnowledgeRows`, `SEARCH_RESULT_LIMIT = 10` — same breadth
  Cloudflare's own `AgentSearchProvider` used), formatted into the same `"[key]\ncontent"`
  string the passthrough used to return. Stamping is now a separate, deliberately narrower
  step — see "Stamp narrowly, not everything retrieved" below, added the same day after a
  design review caught what shipping retrieval-equals-stamping would have done in practice.
- **Eviction, not rejection, at the cap.** `setKnowledgeEntry` used to return `"capped"` the
  moment a genuinely new subject arrived at `MAX_KNOWLEDGE_ENTRIES`. Now it first tries to
  archive the coldest eligible entry to make room; `"capped"` is the true last resort (nothing
  eligible — see below), not the steady-state outcome. This is also why the cap's number
  stopped needing to be defended against a growing real team's usage the way a hard wall
  would — 200 is a trigger for eviction now, not a wall a team eventually slams into.
- **A real delete, not archive (correction — reversed same day, on direct pushback: "why are
  we stashing old facts instead of deleting it, it's irrelevant").** The first pass kept the
  `knowledge_meta` row forever with `archived_at` set, reasoning it was "consistent with rule
  3's supersede-not-delete... a silently vanishing fact is the same invisible failure as the
  cap." That reasoning didn't survive the actual question of who reads an archived row:
  nobody. `listKnowledgeSubjects`/`listKnowledgeEntries` both excluded archived rows by
  design, no UI ever surfaced them, nothing else queried them — so the "kept for attribution"
  benefit was never realized by any real consumer, while the row stuck around in the DO's
  SQLite forever regardless. That directly undercuts reason #1 `MAX_KNOWLEDGE_ENTRIES` exists
  for at all (§9b.5's 1 GB DO ceiling): the cap would bound the *active* count while the
  underlying table kept growing without bound anyway — measurably worse than the pre-decay
  behavior, where hitting the cap simply stopped growth outright. Fixed: eviction now calls
  `deleteKnowledgeEntry` (renamed from `archiveKnowledgeEntry`) — a genuine delete of the
  `knowledge_meta` row plus the two search tables, refactored to be the same function
  `purgeKnowledgeEntry` now calls too, rather than two copies of the same delete for two
  different reasons to invoke it. The "not a silently vanishing fact" concern from the
  original brief is real and still handled, just by the right mechanism: `setKnowledgeEntry`
  logs one `activity_log` row for the eviction (key, prior content, why) before deleting —
  bounded by the team's existing retention prune (`pruneActivityLog`) and already visible on
  the Activity page today, which the old `archived_at` row, with zero readers, never was. No
  `archived_at` column exists in the schema at all now (removed before anything was deployed
  with it).
- **Human beats scheduler, applied to eviction, not just overwrite.** Only a
  scheduler-authored entry (`written_by = "scheduler"`) is ever eviction-eligible — the same
  precedence principle task 4's conflict check already applies to overwrites. Deliberately
  "or none at all" rather than "a long horizon" for human-authored facts: a second magic-number
  duration would need its own permanent babysitting, the same reason rule 2 stayed key-based
  upsert instead of fuzzy/BM25 matching.
- **Stamp narrowly, not everything retrieved (correction, same day, caught in design review
  before it shipped further).** The first pass had retrieval and "this counts as use" as one
  step: whatever `LIMIT 10` rows a query matched all got `last_retrieved` refreshed. That's
  backwards for exactly the case rule 4 exists to fix — §13's real production state was one
  fact ("NODE-1 is noise") stored under 10 keys, so a single real search for it would have
  refreshed all 10 duplicates at once. One read buying ten timestamp refreshes makes the rows
  most in need of rule 2's dedupe fix the *most* immortal under decay, and the duplicates do
  worse damage before that: crowding the top-N so nothing else fits is a retrieval-quality
  problem, decay immortality is the second-order effect on top of it. Fix: retrieval breadth
  and decay signal are now two different numbers.
  `SEARCH_RESULT_LIMIT = 10` (knowledge-decay.ts) still bounds how many rows one query
  returns — unchanged, recall doesn't shrink. `STAMP_LIMIT = 2` bounds how many of those rows
  get `last_retrieved` refreshed, via a separate `stampRetrieved(sql, keys)` call the caller
  invokes on `rows.slice(0, STAMP_LIMIT)`. `TeamDO.searchKnowledge` (the `search_context` tool,
  `/debug/team` — a model or a human deliberately choosing to look something up) calls both,
  narrowly. `TeamDO.searchKnowledgeSilently` (the deterministic pre-search block,
  `fetchDeterministicKnowledgeContext`) calls only the retrieval half — see the next bullet for
  why that split exists at all, not just why it's narrow.
- **Only a deliberate lookup counts as "use" — the pre-search block never stamps.** The
  deterministic pre-search is code-driven (keyword-extracted from a scheduled task's own
  prompt, not a subject the model or a human chose to look up) and runs unattended on every
  scheduled/task run. If it stamped, the scheduler would quietly keep facts alive that no
  human, and no model by its own actual choice, ever looked at — defeating rule 4's whole
  point of evicting what nobody has needed. `TeamDO.searchKnowledge` and
  `TeamDO.searchKnowledgeSilently` share retrieval (`runKnowledgeSearch`, private) and differ
  only in whether the caller stamps afterward.
- **Two edge cases, both handled and unit-tested against real embedded SQLite
  (`knowledge-decay.test.ts`, not a hand-rolled fake — same idiom as `team-agents.test.ts`):**
  cold-start asymmetry (a never-retrieved brand-new fact and a never-retrieved months-old fact
  both have `last_retrieved = NULL`; ordering falls back to `COALESCE(last_retrieved,
  created_at)` so "never read" competes on when it was written, not on an artificial floor —
  plus a flat `DECAY_GRACE_PERIOD_DAYS = 7` so nothing is eligible until it's had a real chance
  to be looked up at all), and FTS5 top-N bias (a genuinely good fact that consistently ranks
  below `STAMP_LIMIT` never gets stamped, so it decays as if unused — narrowing the stamp
  window to fix duplicate immortality makes this bias *more* likely to bite than the original
  stamp-everything-retrieved behavior did, not less. **Documented as a known, accepted
  boundary at current scale, not engineered around**: this module can't distinguish "nobody
  needs this" from "this always loses on rank" — the honest fix is rule 2's semantic dedupe
  collapsing duplicates before they compete for rank at all, not a bigger `STAMP_LIMIT`).
- **Verification boundary, same shape as task 4's own conflict-raising branch (§13, disclosed
  there too):** the eviction *ordering*, the delete (`deleteKnowledgeEntry` removing the row
  from all three tables, nothing left behind), and the stamp-narrowing split
  (`searchKnowledgeRows` retrieves without stamping anything; `stampRetrieved` stamps exactly
  the keys it's given; a 10-duplicate scenario composing both the way `searchKnowledge` does
  confirms only `STAMP_LIMIT` get refreshed) are live-verified against real SQLite (16 passing
  tests exercising the actual `ORDER BY`/`datetime()`/`COALESCE`/FTS5 logic, not mocked). The
  DO integration itself (migration idempotency, `searchKnowledge`/`searchKnowledgeSilently`
  both returning correct output post-migration and post-split, supersede/search/purge
  continuing to work post-delete-correction) was smoke-tested live against three separate real
  Durable Objects via `wrangler dev`, one per correction round. What was **not** live-
  triggered: an actual 200-entry cap being crossed by real traffic and evicting a real
  scheduler-authored row in anger — that needs either real time (the 7-day grace period) or
  200+ real extracted facts, neither practical within one verification session. Same
  disclosed-boundary shape as before: code-reviewed and logic-tested, not watched happen live
  at full scale.

**2026-08-25 additions, all live-verified against real infrastructure, not mocked:**

- **A genuine purge, `TeamDO.purgeKnowledgeEntry` / `DELETE /debug/team?key=`.** Distinct from
  rule 3's supersede — for a fact that should never have been written at all, not one that
  changed. Immediately useful in practice: it's what cleaned up the "NODE-1 is noise ×7"
  duplicates and, in the same session, a fresh batch of 5 bad entries the next finding below
  produced.
- **Deterministic pre-search for scheduled/task runs.** The verification gate's actual root
  cause — the model not reliably calling `search_context` — is sidestepped rather than fixed:
  `getScheduledTasks()`'s `submit` handler and `runTaskNow()` now search team knowledge in code
  (keyword-extracted from the task's own prompt, since `AgentSearchProvider.search()` ANDs every
  word of one query together) and inject any hits ahead of the prompt, never fabricating a
  "nothing found" preamble — see below for why that specific omission mattered.
- **Attribution bug found and fixed, not just checked.** `currentUserId` is `this.sql`-backed
  and outlives a turn; `getScheduledTasks()`'s `submit` never reset it. `logActivity`'s
  `triggeredBy` already special-cased scheduled runs to `"scheduler"` — `extractAndWriteMemory`'s
  `writtenBy`, three lines below it, didn't. A scheduled digest run after any real human had
  chatted with the agent silently attributed every extracted fact to that human. Fixed to use
  the identical branch. Unbackfillable for anything written before the fix.
- **The write-gate hole the pre-search work exposed.** Running the real seeded digest task
  (`runTaskNow`, real Workers AI extraction model, `wrangler dev`) wrote 5 entries — all of them
  the model paraphrasing `DEFAULT_TASK_PROMPT` and the no-LLM-key boilerplate back as team facts.
  None were caught: the write gate's self-referential check only matched first-person phrasing
  ("I am", "my tools"); none of these five said "I" anywhere. Two were egregious enough for a
  broadened keyword list ("onboarding", "activate the agent", "the digest should"); the other
  two read grammatically like real conditional policies and were only catchable by comparing
  candidate content against the task's own prompt for high word overlap — applied only to
  scheduled runs, never chat turns, where overlap with what the human just said is the *correct*
  case (the extraction prompt's own positive example is ~100% overlap by design). All 5 are now
  a permanent regression test. This is exactly why the pre-search injection above never writes
  an unconditional "nothing found" line: an absence claim echoed back is indistinguishable from
  a real fact to a gate built on keyword/overlap heuristics, so the safer fix was to never put
  it in the transcript in the first place.
- **Macro-compaction wired** (`Session.onCompaction` + `.compactAfter(60_000)`, well under the
  100K `TOKEN_CEILING`). Summarization runs on the team's own BYOK model (§9a.5: "$0 to us"),
  resolved fresh on every actual compaction attempt rather than snapshotted once at
  `configureSession()`-time, so a credential pasted mid-session doesn't leave compaction
  permanently off until the next cold start. A team with no valid credential gets `null`
  (skip) instead of ever handing `MockLanguageModelV4` a real message range to "summarize" —
  confirmed live via a forced-compaction debug hook, not just by reading the code.

**2026-08-26: a proposed "extend pre-search to carry keys" brief turned out to already be
shipped, under a different name — audited, not re-implemented.** The brief asked for existing
knowledge keys to be surfaced inside the turn so end-of-run extraction reuses them instead of
inventing new ones for the same subject. That is task 3 above (`existingSubjectsPromptBlock` +
`TeamDO.listKnowledgeSubjects`), already wired unconditionally into `extractAndWriteMemory`
(`memory.ts`) for **every** run, chat included — not scheduled-only, contrary to the brief's
"known limitation, accept it: chat turns have no pre-search" framing, which was checked against
the current code and does not hold. The brief also asked for the injection to land in row 13's
turn-message slot; task 3's version is injected into a wholly separate, isolated
`generateObject` prompt (the extraction call itself) rather than into the customer-visible
turn or the cached system prompt — stricter isolation than the brief asked for, not less, so
moving it into row 13's slot as literally proposed would have been a regression (leaking
internal key bookkeeping into the transcript, adding token/cache-prefix cost where today there
is none). Not touched. One real, narrow gap the audit did find and fix: `setKnowledgeEntry`
only called `logActivity` on its eviction branch — a normal write or supersede left no
per-key activity_log row at all. Added one `logActivity` call (kind `"system"`, `taskName:
"memory_write:<key>"`) on every successful write, distinct from the eviction log. Rule 2
(near-match/semantic dedupe) stays parked on Cloudflare Agent Memory pricing per §9a.2/§9a.5 —
nothing here changes that.

**2026-08-26, same-day follow-up: task 3 upgraded from keys-only to key+content ("pre-write
contradiction context").** The audit above was right that a bare key list only let the model
*recognize* a subject by guessing from its slug — it never saw the existing content, so it
had no way to notice a candidate fact actually contradicted what's already stored.
`TeamDO.listKnowledgeSubjects` (keys, `ORDER BY key`, bounded by `MAX_KNOWLEDGE_ENTRIES`) is
now `TeamDO.listRecentKnowledgeEntries` (key **and** content, `ORDER BY created_at DESC` — reset
on every write/supersede, so effectively "most recently touched" — bounded by its own
`MAX_PREWRITE_SUBJECTS = 15`, no longer sharing a cap with the 200-entry ceiling now that
content, not a slug, is what's being sent). `existingSubjectsPromptBlock` (`memory.ts`) renders
`- key: content`, truncates one long value at 300 chars rather than dropping the whole entry,
and applies a `MAX_PREWRITE_TOKENS = 1200` ceiling on top via the same `estimateTokens`
accounting `MAX_PRESEARCH_TOKENS` (server.ts, row 13) uses — dropping from the tail (the oldest
end of the already most-recent-first list) if the total still doesn't fit. Still only the
pre-write extraction prompt; row 13, `search_context`, `freezeSystemPrompt()`, and the
customer-visible transcript are all untouched, same as the audit found.

**Not rule 2.** Rule 2 (§9a.6) is code computing similarity between facts — still parked on
Cloudflare Agent Memory pricing, unchanged. This is a bigger prompt shown to the model that's
about to write anyway, not a server-side matcher. Don't file it under the rule-2 parking
rationale.

**The 15-entry cap has a trigger, not a guess: revisit when any real team's knowledge crosses
roughly 50 subjects** — at that point 15 most-recent stops being a representative enough window
for the model to reliably find the one it should be contradicting.

**Honest limit, written down on purpose so it isn't later remembered as solved:** this reduces
the odds of a contradictory write. It does not eliminate them. The model still has to notice
the contradiction and choose to reuse the key rather than write a new one anyway — nothing here
enforces that server-side.

**2026-08-26, live-caught the exact failure the honest limit above predicted, plus one more.**
An Activity log spot-check on a real team turned up two entries about the same subject under
different keys: `important_node: "NODE-2 is now the only node flagged as important."` followed
minutes later by `sentry:NODE-1: "Both NODE-1 and NODE-2 are currently marked as important
issues."` — directly contradictory, never collapsed onto one row. Root cause wasn't the model
failing to notice — it was code overruling it. `deriveSentryIssueSubject`'s key override (task
2, above) ran unconditionally on every candidate whose content happened to contain a
Sentry-shaped short ID plus a context word, even when the model had already read
`existingSubjectsPromptBlock` and correctly chosen to reuse `important_node`. The override
clobbered that correct choice and forced a fresh `sentry:NODE-1` key instead, producing exactly
the contradiction task 3 exists to prevent. Fixed in `extractAndWriteMemory` (`memory.ts`): the
override is now skipped whenever the model's own key already matches one of the entries
`listRecentKnowledgeEntries` showed it — it still fires to collapse *novel* model-guessed keys
(that's what it was built for, and the original 10-variants-of-one-fact regression fixtures
still hold), it just no longer overrules a reuse decision the model already made correctly.
Second, unrelated entry in the same spot-check: `important_node_update_criteria: "If you need
to prioritize one over the other, let me know what criteria you're using (e.g., severity,
impact) and we can dive deeper into the specific error details for each node."` — not a fact
at all, the assistant's own offer to keep talking, phrased as a complete non-question sentence
so none of the three existing gate checks caught it. Added a fourth (`ASSISTANT_OFFER_PATTERN`
in `isDurableFactCandidate`) for "let me know" / "feel free to" / "we can dive deeper" / "if
you'd like" style closers. Both fixes are gate/precedence fixes, not new abstractions; the
honest-limit caveat above still stands regardless.

---

## 9b. The instance model

### 9b.1 What "a new agent" actually is

We write **one** `Agent` class and deploy it **once**. Every agent a customer creates is a
new Durable Object ID:

```
idFromName("team_acme:agent_support_triage")
idFromName("team_acme:agent_invoice_watcher")
```

Same code. Isolated storage. Each Durable Object is implicitly created on first access —
no creation fee, no reservation, no lifecycle to manage.

**Therefore "5 agents" vs "unlimited agents" is a packaging decision, not a cost decision.**

### 9b.2 What lives where (updated v7.7 with the stack)

```
SHARED
├── `web` Worker — Next.js (OpenNext) + better-auth + gateway         (§14a.2)
├── `agent` Worker — Agent class, Team DO, all Durable Objects        (§14a.2)
├── D1 — control plane only:
│     ├── better-auth tables: user, session, account, verification
│     ├── better-auth organization plugin: organization, member, invitation
│     └── ours: subscriptions, agent registry, tool registry
├── R2 — team skills prefix, archived agents
└── Credential vault — keyed by TEAM

PER TEAM — one Durable Object per team
└── Team memory — the shared brain (§9a.4)

PER AGENT — one Durable Object per agent
├── SQLite (**1 GB**) — its own tasks, runs, history, approval_audit
├── Session context blocks — its own working memory
├── Its own alarm / schedule
└── Its own loop policy state
```

### 9b.3 The three rules that fall out

1. **Credentials are per-team, never per-agent.** **Permission to use a tool is a policy
   lookup, not a copy of the key.**
2. **Memory is deliberately split.** **If team memory ends up inside one agent's DO we have
   quietly rebuilt a single-player tool.** Team memory goes in a Team Durable Object, not
   D1 — the Session search provider expects an object with a `sql` tagged template, and
   single-threaded DO concurrency gives serialized memory writes for free.
3. **D1 is control plane only.** Small, global, rarely written. **Bulk per-team data lives
   in DO SQLite.** One D1 holding every tenant's tasks and logs is a wall we would build
   ourselves.

### 9b.4 The one gotcha, noted not solved

Durable Objects are single-threaded. Many agents hitting one Team DO at once will queue.
Invisible at 5 agents, a design conversation at 50. The standard fix is caching the memory
read in the agent's own DO with a short TTL.

**Do not build that now. Just do not architect something that makes it impossible later.**

### 9b.5 Storage

**1 GB max state per unique Agent**, and ~250,000 agent definitions per account. The 10 GB
figure was the raw Durable Object SQLite ceiling, not the Agents-level limit.

**Plan on 1 GB per agent.** This makes §9c's housekeeping a real requirement.

---

## 9c. The agent lifecycle — what survives, what bills

**An agent is a durable identity, not a running process.** A 99%-dormant agent on a VM
still costs 100% of a server; on Durable Objects it costs nothing while hibernated.

**This is the mechanical basis for §11a.1's unlimited agents.** Not a marketing choice.

### 9c.1 What survives, what does not

| Survives | Does not survive |
|---|---|
| `this.state` | In-memory variables |
| `this.sql` tables | `setTimeout` / `setInterval` |
| Scheduled tasks | Open fetch requests |
| Per-connection state | Local closures and promise chains |
| Fiber checkpoints (`stash()`) | |

**Rule: anything that matters is persisted or recoverable.**

### 9c.2 `keepAlive()` — read this as a billing switch

Idle eviction happens at roughly **70–140 seconds**. `keepAlive()` resets that timer.

**Holding the agent alive means holding the meter open.** It is the right tool — but it is a
cost decision every time, and it belongs in loop policy (open decision #5).

| Duration | Strategy |
|---|---|
| Seconds | Normal request handling |
| Minutes | `keepAlive()` / `keepAliveWhile()` |
| Minutes | `startFiber()` when retryable acceptance matters |
| Minutes → hours | Workflows |
| **Hours → days** | **Start job, hibernate, wake on completion** |

### 9c.3 The three long-work patterns

**The idiom is: start the work, persist the job ID, hibernate, wake on the result.**

1. **Webhook callback** — pass our own agent URL as the provider's callback, then sleep
2. **Polling with `schedule()`** — store the job ID, schedule a check, back off
   (`min(60 × attempt, 600)`)
3. **Workflow delegation** — for discrete multi-step pipelines that must retry independently

**Cost consequence: patterns 1 and 2 bill almost nothing while waiting.** This is the single
biggest wall-clock saving available to us and it is a coding-style decision.

### 9c.4 Reconstructing context — plan-as-state

**Keep a structured plan in state.** Four things at once: trivial recovery (resume at
`plan.currentStep`), visible progress for the UI, a natural human-approval checkpoint, and
context reconstruction without replaying the conversation.

**This is our Blueprint concept, and it is also the §10 approval surface and part of the
§11a.9 audit story. One structure, three jobs. Build it as state, early.**

### 9c.5 Housekeeping and end of life

- **Schedule a daily prune.** With a 1 GB ceiling this is a requirement
- **`this.destroy()` is permanent.** Archive to R2 first. **This is our downgrade and
  offboarding path; get it right before billing ships**
- An agent that is merely done costs nothing hibernating

### 9c.6 Interrupted LLM streams

Think enables `chatRecovery` by default. Recovery cost varies by provider — near zero on
OpenAI's Responses API, low on Workers AI, medium on Anthropic.

Use `ctx.createdAt` to suppress stale recoveries.

### 9c.7 Think's scheduling DSL — a timezone is per-schedule-kind, not universal (found Aug 2026)

**A schedule string and its timezone are not independent fields to Think's real reconciler.**
For the two interval forms (`every N minute(s)`/`hour(s)`), passing a timezone **at all** —
even `"UTC"` — throws `"Interval schedules cannot specify a timezone"` the moment Think tries
to reconcile it (`parseDeclaredTaskScheduleUnchecked`, `think.js`). Only the three wall-clock
forms (`every day at HH:mm`, `every weekday at HH:mm`, `every week on <days> at HH:mm`) accept
one — and the type-level contract already says so (`ThinkScheduledTask`'s interval variant
declares `timezone?: never`), it's just easy to lose that distinction the moment a plain
`string` column gets cast into it.

**No unit test could have caught this.** This repo has no `@cloudflare/vitest-pool-workers`,
so nothing in the onboarding redesign's 173 agent-side tests ever called Think's actual
parser — every one of them asserted against a returned object's shape, not against whether
Think would accept it. The bug (agent-tasks' `timezone` column is `NOT NULL`, so every row
always carried one, including interval-schedule rows) was only found by running a real
`wrangler dev` Durable Object and PATCHing a live agent to an interval schedule — it 500'd.
Fixed by `scheduleAcceptsTimezone()` (`schedule-validation.ts`), the one place that now
decides whether a given schedule string may carry a timezone at all; `buildScheduledTasks`
omits it otherwise. **Lesson for future scheduling work:** a schema column being `NOT NULL`
does not mean every consumer of that column should always see the value — check what the
consuming system's own type/parser actually accepts before assuming "pass everything
through" is safe, and where possible, verify against the SDK's real code live, not just a
mock of it.

---

## 9d. Observability

### 9d.1 We do not build an internal ops console

Enable `observability.traces` in wrangler and the Cloudflare dashboard's Agents tab shows
each agent's model, session count, runs and total token usage, plus per-turn trace
waterfalls and session replay. Think instruments itself.

**That is our internal debugging surface for free.** The customer-facing activity log is
still ours; the engineering console is not.

```
invoke_agent {agent class}
├── chat {model}
└── execute_tool {tool}
    └── tool_approval {tool}
```

**Day-2 status (Block 8):** shipped — the customer-facing activity log, an `activity_log`
table logging both real chat turns and scheduled-task firings (classified via a
`currentRunKind` flag the agent sets itself before submitting a scheduled turn, not by
inferring origin from Think's internal submission metadata). **Deliberate deviation from
§9b.2**: this table lives on `TeamDO`, not per-agent — a team-wide feed shouldn't have to fan
out across every agent DO to render one page. Trade-off: `TeamDO` becomes a write-per-turn
object, pulling §9b.4's queueing-under-load concern forward sooner than assumed. Revisit if
that becomes a real bottleneck, not before.

**Filterable, paginated, and a fourth `kind` (Aug 2026):** the `/activity` page used to fetch
a flat, unfilterable 50-row list every time. `TeamDO.listActivity` now takes a filter object
(kind, status, agent, actor, free-text search across `user_text`/`assistant_text`/`task_name`/
`agent_name`, and an inclusive day range) and returns real keyset pagination — a
`{createdAt, id}` cursor, not `OFFSET` — so the page can load more on scroll without skipping
or repeating a row as new activity is written between fetches. The filter/pagination SQL
(one static template per query, every clause guarded `column IS NULL OR ...` rather than
dynamically assembled WHERE text, since `this.sql`/`SqlTaggedTemplate` only accepts a real
tagged-template call) lives in `activity-log.ts`, unit-tested against real embedded SQLite
(`node:sqlite`) the same way `team-agents.ts` already was — this repo's vitest setup still has
no `@cloudflare/vitest-pool-workers`. A new `TeamDO.getActivityFacets()` RPC returns the
distinct agents/actors actually present in the retained window plus the team's current
`retention_days`, so the UI's date-filter inputs can be bounded to what's actually still
there instead of silently returning nothing past the retention window. The web page's
infinite scroll is `@tanstack/react-query`'s `useInfiniteQuery` (newly added dependency) plus
an `IntersectionObserver` sentinel.

`kind` gained a fourth value, `"config"`: a PATCH to an agent's own
instructions/tools/tasks/display name (`applyConfigPatch`, `agent-config.ts`) now writes one
`activity_log` row per request, attributed to the real `identity.userId` — not the scheduler,
which is what distinguishes it from `"system"`. The row is only written when something
actually changed: `diffProfile`/`diffTasks` (also in `agent-config.ts`, also unit-tested)
diff the row actually being written against what was there before, so re-submitting
byte-identical values from the edit form produces no entry. Live-verified against a real
`wrangler dev` Durable Object: an instructions+tools PATCH, a full task-list replacement, a
byte-identical no-op PATCH (confirmed zero new rows), and a display-name-only rename all
produced exactly the expected `activity_log` state.

### 9d.2 The naming rule — get this right on day one

**Do not derive the agent name from a request, conversation or user identifier.**

| Field | Ours should be | Not |
|---|---|---|
| **Agent name** | The logical type — `invoice-watcher` | A team or user ID |
| **Agent ID** | The instance — `team_acme:agent_invoice_watcher` | Anything per-request |
| **Conversation ID** | The session or thread | — |

Costs nothing now, miserable to correct once traces exist.

### 9d.3 Payload privacy — leave the default alone

**Think does not store message or tool payloads by default.** `storeMessages` and
`storeTools` are opt-in. **Rule: leave both off.** Traces are lossy anyway. **The audit
record belongs to the `approval_audit` table and the activity log (§11a.9).**

---

## 10. Human in the loop — mostly shipped

**At setup time (ours).** Read what auth the tool needs and show the correct UI immediately
— API key → paste field; customer OAuth app → client ID/secret then Connect; MCP server with
its own OAuth → Connect button. **Do not** call the endpoint, wait for a 401, then prompt.

**At run time — three platform layers:**

| Layer | Pauses on | Typical wait | API |
|---|---|---|---|
| **Workflow approval** | An application task or tool operation | **Months** | `waitForApproval()` |
| **MCP elicitation** | An MCP server asking for input | Minutes | `configureElicitationHandlers()` |
| **Code Mode approval** | A connector call inside model-generated code | Until expiry | `requiresApproval` |

**`waitForApproval()` creates a durable gate backed by Workflows** — the wait continues for
months **without keeping an agent running**. Takes a timeout (any `WorkflowSleepDuration`,
e.g. `"7 days"` or `"24 hours"` — "months" is the ceiling this section happened to quote, not
a floor), pairs with `approveWorkflow()` / `rejectWorkflow()`, `onWorkflowProgress()`, and
`schedule()` for reminder ladders.

**Correction (Aug 2026), confirmed empirically, not from docs paraphrase: expiry throws
`WorkflowTimeoutError`, it does not "return null."** Caught automatically by the same
error-reporting path a `rejectWorkflow()` call uses (`WorkflowRejectedError`) — both land in
`onWorkflowError`, distinguishable by the error string. Also confirmed empirically: a parked
workflow's tracked status stays `"running"`, never a distinct `"waiting"` value, and
`onWorkflowComplete` does **not** fire automatically on a normal return from `run()` — the
workflow must explicitly call `step.reportComplete()`. All three corrections came from a
throwaway spike (deleted) built before the real `run_agent` approval gate, per §14c's own
standing rule to check the SDK rather than trust this KB's paraphrase of it. §14 item 12 has
the full account.

**What stays ours:** deciding *which* actions need approval, and **resolving the approver to
a person on a team with authority (§5.3).** Cloudflare hands us `approvedBy` as a string.
Making that string mean something is the product. **Shipped (Aug 2026) for `run_agent`:**
`decided_by` in the `approval_audit` table is always `resolveIdentity()`'s verified JWT
`userId`, never the caller-suppliable `approveWorkflow()`/`rejectWorkflow()` metadata bag.

## 10a. Harness — decided

**Build on Think.** Three-line subclass — `getModel()` and the framework wires the agentic
loop, message persistence, streaming, client tools, stream resumption and workspace tools.

| Why | Detail |
|---|---|
| Session is native | Tree-structured messages, context blocks, compaction, FTS5 |
| Recovery by default | `chatRecovery` on |
| Tracing free | Enable `observability.traces` and spans appear |
| Webhook-safe turns | `runTurn({ mode: "submit", idempotencyKey })` |
| Sub-agents | Parent-child streaming RPC if we ever need it |

**Two gotchas:**

1. **Blocking modes cannot nest.** Calling `wait` / `stream` from inside an active turn
   throws. From inside a turn use `submit` mode or `addMessages()`
2. **Think is experimental**, as is Session. Both go behind our own interfaces

**Multi-agent orchestration — shipped by the SDK, not building it (Aug 2026).** Sub-agents
and agents-as-tools work today (the row above; also §4.3's absorbed column). Declined for
Phase 1 on two grounds: a parent orchestrating children multiplies §11a.12 #2's largest
variable cost and typically holds the parent awake (§15's banned pattern), and — the real
reason — **it widens the empty canvas §13 exists to narrow.** The A2A / `agent-card.json`
claim circulating on LinkedIn and Medium does not appear in Cloudflare's own Agents
documentation index; treat as unverified.

---

## 11. Model strategy

**BYOK is the model on every tier, free included.**

- LLM inference cost to us is **$0**
- **No markup on inference. Rejected, do not revive.**
- **Lindy is the cautionary tale.** They eat inference, repriced in 2026, publish no credit
  numbers at all
- **n8n is the model to copy** — flat fee, bring your own model key
- Workers AI is used for **our own** small-model internal work — memory extraction,
  summarising. Priced into the subscription. **Never itemised**
- Never price off credit-subsidised cost

### 11.1 Workers AI as an onboarding crutch — conditionally reopened

- **Ship Phase 1 BYOK-only.** Instrument the activation funnel (§11a.10)
- **If activation reads badly**, the pre-approved fix is a **hard-capped Workers AI demo
  allowance**: fixed number of runs, hard stop, never itemised, never on a paid tier
- **Still banned:** a model dropdown listing Workers AI as a tier feature

> **Workers AI is how someone tries us. BYOK is how someone uses us.**

---

## 11a. Pricing — rebuilt on zero marginal tool cost

### 11a.1 The tiers

| | **Free** | **Pro — $29/mo** | **Scale — $99/mo** |
|---|---|---|---|
| People | 1 | **10** | Unlimited |
| Agents | 1 | 5 | Unlimited |
| **Background runs** | 200/mo | **Unlimited** | **Unlimited** |
| Tools | Own keys, customer OAuth apps, own MCP servers | Same | Same |
| Web chat | Metered | Free, unmetered | Free, unmetered |
| LLM | BYOK | BYOK | BYOK |
| Control (audit retention, approval policy) | — | — | **The eventual $99 story** |
| **Gross margin** | ~$0 cost | **~83%** | **~86%** |

**Tools are identical across every tier, deliberately (v7.8).** They were never the upsell
— §11a.4 already said shared memory is the product, not seats or connectors. Removing the
one thing that used to differ (a paid tool-aggregation tier) just makes the row honest
instead of nominally different.

**Shipped Sep 2026 — the Pro ceilings are live, the price is not.** Every account is
created on `pro` and nobody is charged: the product is pre-revenue and wants product
validation from its first users, who are being treated as collaborators. 5 agents and 10
people per team are enforced exactly as this table says; the $29 is simply not collected
yet. The grant is recorded per account in `user.plan` (D1) rather than assumed by a
constant, so switching billing on is a default change plus a write at checkout, not a
migration of the enforcement path. Implementation notes and the trap list live in
`CLAUDE.md` ("Plans and limits"); the tier numbers stay owned by this table.

### 11a.2 Why unlimited runs, not a lower price

- **$29 was never the objection.** Nobody declines at $29 who would accept at $19
- **Prices go up hard, down easy**
- **Everyone in this field meters something.** n8n meters executions, Zapier meters tasks,
  Lindy will not even publish a number

> **$29/month. Unlimited runs. Bring your own keys.**

### 11a.3 "Unlimited" in marketing, bounded by loop policy in engineering

- **Loop policy is the cost cap:** max steps, token ceiling, retry limits (open decision #5)
- Plus a **fair-use ceiling far above what any honest user reaches**, enforced and
  unpublished
- Caps **halt**, and the user is told which agent is eating it

### 11a.4 Why the tiers are named this way

- **"Pro", not "Team".** Same price, twice the addressable buyer
- **The team story lives in the copy, not the price list.** One line under Pro: *"Up to 10
  people, one shared memory."*
- **Never charge per seat.** Shared memory is the product

### 11a.5 Why the free tier costs us nothing

Free tier has **zero marginal cost**: no rented tool layer, no inference (BYOK), just
Workers/DO/D1 at a rounding error. It cannot be drained.

**The pitch is our own work:** more agents, more people, unlimited runs, shared memory,
approvals, activity log.

### 11a.6 Verified cost inputs (August 2026 — re-verify before the pricing page ships)

| Input | Rate |
|---|---|
| Dodo Payments (MoR) | ~6% + $0.40 effective. $30/dispute, $1/refund |
| **Tool connectivity** | **$0** |
| **LLM inference** | **$0 — BYOK** |
| Cloudflare | see §11a.7 |

### 11a.7 Cloudflare — the real rates

Workers Paid: **$5/mo minimum** for the account.

| Service | Included on Workers Paid | Overage |
|---|---|---|
| Workers | 10M requests, 30M CPU-ms | $0.30/M req, $0.02/M CPU-ms |
| Durable Objects compute | 1M requests, 400K GB-s | $0.15/M req, **$12.50/M GB-s** |
| DO SQLite storage | 25B rows read, 50M written, 5 GB | $0.001/M read, $1.00/M written, $0.20/GB-mo |
| D1 | 25B rows read, 50M written, 5 GB | $0.001/M, $1.00/M, $0.75/GB-mo |
| KV | 10M reads, 1M writes, 1 GB | $0.50/M read, $5.00/M write, $0.50/GB-mo |
| R2 | 10 GB, 1M Class A, 10M Class B | $0.015/GB-mo, $4.50/M A, $0.36/M B |
| Workers Logs | 20M events/mo | $0.60/M |
| Queues | 1M ops/mo | $0.40/M |
| Analytics Engine | 100K data points/day | **not billed yet** |
| **Workflows** | **500K steps/mo, 1 GB storage** | **$0.80/100K additional steps, $0.20/GB-mo. Billing "begins August 10th, 2026" per Cloudflare's own pricing page — already live, not a future date. Shares Workers' request/CPU rates above; this row is steps and storage only** |

**Costing us nothing extra:** Agents SDK is a library — bills as Workers + DO. **Next.js via
OpenNext adds no new line either — it bills as Workers requests plus KV reads for the page
cache (§14a.2).** AI Gateway free tier suffices for Phase 1. **Workers for Platforms is a
separate $25/mo subscription** — correctly excluded.

**Workflows (Aug 2026, KB §14 item 12):** newly added to this table, not previously priced
anywhere in this KB — found while building the approval path, which uses `waitForApproval()`.
Each approval a team requests is roughly one workflow instance and a handful of steps; at any
plausible Phase-1 volume this sits well inside the 500K-step free allowance, so it doesn't
change the margin math in §11a.8. Logged here so it isn't rediscovered as a surprise later —
§4.2's rule (never let a vendor's per-unit meter sit under a flat rate unexamined) applies to
Cloudflare's own meters too, not just third parties.

Budget **$2.25/Pro customer/month** and **$6.00/Scale customer**.

**There is no egress or bandwidth charge anywhere in this stack.** Combined with §9b.1 (no
per-instance creation fee), this is the structural reason "unlimited" is sayable at all.
**The same promise is impossible on AWS.**

### 11a.7b Hard platform limits — the walls

| Limit | Workers Paid | Does it threaten "unlimited"? |
|---|---|---|
| **Cron Triggers** | **250/account** | **Yes. §11a.13** |
| Workers per account | 500 | Only if we ever go one-Worker-per-customer |
| **Worker bundle size** | **10 MiB** | **New concern in v7.7 — Next.js bundles are fat. §14a.2** |
| DO SQLite per object | 10 GB (Agents-level cap is 1 GB) | No |
| D1 storage | 5 GB included, per-DB size cap | Yes if all tenants share one DB. §9b.3 |
| Simultaneous open connections | 6 *waiting for response headers* | No |
| CPU time | 5 min max, default 30s | No — **waiting on the network does not count as CPU** |
| Subrequests | 10,000/invocation | No — and it is a **cost control** |
| Log data per request | 256 KB | No |

**Wall time by invocation type:**

| Invocation type | Wall time |
|---|---|
| Incoming HTTP request | **Unlimited** while client connected |
| **Durable Objects (RPC/HTTP)** | **Unlimited** while caller connected |
| DO alarm handlers | **15 min** |
| Cron Triggers | 15 min |
| Queue consumers | 15 min |
| Workflows (per step) | Plan on 30 min |

**The free backstop — put this in wrangler on day one:**

```jsonc
{ "limits": { "subrequests": 200, "cpu_ms": 30000 } }
```

**This is a platform-enforced cost cap, in config, for free.**

### 11a.8 The margin math

| Line | **Pro $29** | **Scale $99** |
|---|---|---|
| Revenue | $29.00 | $99.00 |
| Dodo (~6% + $0.40) | −$2.14 | −$6.34 |
| **Tool connectivity** | **$0.00** | **$0.00** |
| Cloudflare marginal | −$2.25 | −$6.00 |
| Misc | −$0.50 | −$1.50 |
| **Gross profit** | **$24.11** | **$85.16** |
| **Gross margin** | **83.1%** | **86.0%** |

**Fixed monthly base: ~$7.** **One Pro customer covers the company's infrastructure.**

### 11a.9 What $99 must eventually earn

The honest slot is **control** — audit retention, approval policies, who may authorise what.
Cloudflare's documented pattern is an immutable `approval_audit` table in `this.sql`
recording workflow, decision, decided_by, timestamp and reason — roughly ten lines.
Attribution on memory writes (§9a.6) gives the other half.

**Capture the audit data from run #1, sell the retention and policy layer later.**

### 11a.10 Activation — the thing to instrument

> **The first prebuilt agent must run on bucket A only — one pasted API key.**

Sequence the friction: **paste one key → see it work → then set up the hard stuff.**

Count: signups → LLM key pasted → tool key pasted → first successful run.

### 11a.11 The $39 lever

Pro at **$39** still reads as reasonable. **Launch at $29 anyway.** Raise once ten customers
exist who would stay regardless.

### 11a.12 Cost traps that will bite

1. **WebSocket chat can cost more than everything else combined.** Calling `accept()` incurs
   duration charges for the entire connection. **The WebSocket Hibernation API is not
   optional. Get it right in week one.**
2. **DO duration is wall-clock, billed at 128 MB regardless of actual use.** **With unlimited
   runs this is our single largest variable cost.** Durable Objects have *no* platform
   wall-time limit while the caller stays connected — **no cap on how long an agent runs
   means no cap on what it can bill us.** Application-layer loop policy plus the wrangler
   `limits` block are the only things standing in front of a runaway bill.
3. **`keepAlive()` holds the meter open.** **Prefer §9c.3's hibernate-and-wake patterns** —
   ~100× difference.
4. **Tracing is a third run-scaling meter.** **Every span counts as one observability
   event.** A 20-tool run is ~22 events. **Free while in beta; from October 1, 2026, 20M
   events/month on Paid, then $0.60/M. Diarise October 1, 2026.**
5. **Workers Logs:** 20M events included, then $0.60/M. **Sample from day one.**
6. **Analytics Engine is free today, priced tomorrow. Cache metering reads in KV.**
7. **None of this uses the startup credits.**

### 11a.13 Scheduling — decided

| Mechanism | Verdict |
|---|---|
| **Workers Cron Triggers** | **Not for customer schedules.** 250 per account is a wall. **Reserve one or two for our own housekeeping** |
| **`this.schedule()`** | **Primary mechanism, and already built.** Wraps the DO `alarm()`, multiplexes many schedules in a `cf_agents_schedules` table behind a single alarm. **No account cap** |
| **Workflows** | **Escape hatch, not Phase 1** |

**We do not build schedule multiplexing. It shipped.**

**The 15-minute alarm ceiling:** use §9c.3 — start the job, persist the job ID, hibernate,
wake on a callback or a scheduled poll.

---

## 12. Billing — settled, stop thinking about it

**Monthly subscription. No credits, no wallet, no prepaid balance.**

Dodo Payments collects (Razorpay fallback). Money comes in. Nothing goes out.

Ordinary software export from India — no PPI question, no marketplace question. Confirm with
a CA before the first invoice; **do not architect around it.**

Ship with billing, not after:
- ~~Per-agent token budget enforced by loop policy~~ **Shipped ahead of billing (Aug 2026,
  open decision #5) — 100K tokens/turn via `beforeTurn`'s `stopWhen`.**
- ~~Per-agent DO wall-clock ceiling~~ **Shipped ahead of billing (Aug 2026, open decision
  #5) — 5 min/run, same mechanism. Known gap: only checked between AI SDK steps, not during a
  single long-running tool call — see open decision #5 for the full note.**
- Per-agent fair-use caps that **halt**, not meters that record — the two above are the
  concrete instance of this; still not full subscription/payment enforcement
- Per-agent outbound rate limits — not yet built

Note: the two shipped items above are **prerequisites** verified ahead of the actual Dodo
Payments integration (checkout, webhooks, plan gating, invoicing UI), not billing itself.
That integration needs the user's own Dodo account and API keys and is real payment
processing — deliberately not something to set up unilaterally. Still fully open.

---

## 13. The empty canvas — the real product risk

"It can do anything the user configures" is a horizontal platform, and horizontal platforms
have one failure mode: **the user signs up, sees a blank agent, a Connect-a-tool button and
a text box, has to invent their own use case, and closes the tab.**

**Resolution — do not narrow the product, narrow the door:**

- Keep the engine fully general
- Ship **one prebuilt agent** that works in two minutes with zero configuration
- **It must be bucket A — one pasted API key.** Hard constraint
- That agent is the demo, the landing page, and the first template

Selection test: *something a team currently does badly by hand that no tool already does in
one click.* GitHub→Slack PR notifications **fail** this test.

**Superseded, Aug 2026 — see §13a.** The "one prebuilt agent, bucket A only" resolution below,
and the `sentryTriageDigest` candidate that carried it, are retired; the rest of this
section's verification narrative (memory/`search_context` attribution) remains accurate
history and is left as-written.

**Status (Aug 2026, as it stood before §13a): candidate named, job-validation deliberately deferred.**
`sentryTriageDigest` (§14 Block 9, `apps/agent/src/server.ts`) is the working candidate for
this slot: it's bucket A (one pasted key), already daily-scheduled, and it already searches
team knowledge before writing the digest so a team's prior "this one's noise" verdict isn't
repeated — the one thing no Sentry alert rule does, and §3.4's last differentiator made
concrete.

**Verification gate — run 2026-08-25. Result: FAILED.** Everything built so far this phase
is infrastructure that can't fail in an interesting way — types check, tests pass, the build
controls every variable. `sentryTriageDigest` is different: it's the first concrete use case
and the thing that makes the memory layer visible, and it has now been run end-to-end against
the real production `stranded` worker with a real Sentry token and a real seeded fact
(`NODE-1` marked as noise). **The product's core functional claim — that team memory actually
changes what the digest says, not just that the plumbing exists — does not currently hold.**

*How it was checked, concretely (no debug bypass):* a `console.log("[TEAM_KNOWLEDGE] search
fired", ...)` was added directly inside `TeamSearchProvider.search()` (`apps/agent/src/server.ts`
— the method that backs the `search_context` tool), deployed to production, and watched live
via `wrangler tail stranded`. The team's own "Run now" trigger
(`POST /api/team/agent/:name/tasks/:taskId/run` → `StrandedAgent.runTaskNow()`) was used to
fire the exact same `agent_tasks.prompt` row a real schedule would run — same credential guard,
same prompt text, same tool set (confirmed `search_context` is never excluded for unattended
runs the way `propose_config` is via `withProposeConfigIfLive`).

*Result:* the run's tail output showed `TeamDO.getSoul`, `TeamDO.getKnowledgeSummary` (the
passive, count-only `knowledge` context block), `TeamDO.getCredential`, `TeamDO.logActivity`,
then three `TeamDO.setKnowledgeEntry` writes — **and no `TeamDO.searchKnowledge` call, no
`[TEAM_KNOWLEDGE] search fired` log, at any point.** This is despite `agent-profile.ts:88-96`'s
digest prompt explicitly saying *"you must call `search_context` yourself, it will not appear
on its own."* Separately confirmed via `/debug/team?q=NODE-1` (proxied through
`apps/web`'s `/api/agent-token?verify=1&q=`, now forwarding `q`) that `searchKnowledge()`
itself works correctly and returns the seeded fact when called directly — so this is not a
data or scoping bug. **The gap is specifically that the model does not reliably call
`search_context` during this job, despite being explicitly instructed to.** Root cause (prompt
wording, tool description, model/provider choice, or something else) is not yet diagnosed —
that's the next step, not this one.

*Concrete evidence of an already-documented gap, not a new bug:* §9a.6 already lists rule 2
(near-match dedupe) as **not shipped** — writes are exact-key upsert only, not FTS5
semantic-similarity matching. This session put a number on what that costs in practice: the
single "NODE-1 is noise" fact is now stored as **7 separate entries**
(`sentry_ignore_issue`, `sentry_status_node_1`, `ignored_error_id`, `ignored_node_1`, plus 3
more written by the 2026-08-25 test run alone) — each end-of-run extraction picked a different
key for the same fact instead of matching an existing one. Left unaddressed, this degrades
retrieval quality and pads the `knowledge` block's token cost as a team's real usage
accumulates — worth weighing against rule 4 (also deferred at the time of this finding; shipped
same day, see the "Rule 4, shipped 2026-08-25" entry in §9a.6) for which gets picked up first.

*Original test plan, still the right shape for re-verifying after a fix:*
1. Generate a Sentry Personal Token — scopes `org:read`, `project:read`, `event:read`.
2. Paste it through onboarding, not directly into storage — the onboarding path is part of
   what's being tested.
3. Seed one known-noise fact into team memory — e.g. "issue X is a known false positive from
   the health-check probe, do not escalate."
4. Trigger the digest. Run 1. Capture the output.
5. Trigger it again. Run 2. Capture the output.
6. Compare. Run 2 must treat that issue differently than run 1 did, and the difference must be
   traceable to the seeded fact.

*Pass condition:* not "it completed," not "the summary looks reasonable." **Run 2 must
visibly reflect the seeded fact, and the reason must be attributable to `search_context`
returning it** — not to the model happening to reach the same conclusion twice. **As of
2026-08-25, this condition is not met: `search_context` was not called at all.**

*Three ways this fails quietly, all worth watching for:*
- `search_context` returns nothing — retrieval is broken.
- It returns the fact and the model ignores it — the fact is retrieved but not weighted into
  the prompt usefully.
- The digest changes but you can't tell whether memory caused it — no attribution, so nothing
  was actually proven.

The last one is the most likely, and the one that matters most: **attribution is the
differentiator, not retrieval alone.** If a prior decision can't be pointed at as the cause of
a specific line in run 2, the demo doesn't land even when the plumbing works.

**A second reason the chat-path evidence was never as strong as it felt (2026-08-25):**
building row 21 of the memory build-out (`search_history`, §9a's read-side primitives)
surfaced that Think gives each agent DO exactly one continuous `Session` — chat turns,
scheduled digest runs, and approved runs all land in the *same* message history, confirmed by
reading `node_modules/@cloudflare/think` (no `SessionManager`/`forSession` usage anywhere in
the harness). That means an earlier informal chat test where the model correctly treated
`NODE-1` as noise is not clean evidence that `search_context`/the `knowledge` block did the
work — the seeded-fact conversation itself was sitting right there in the same Session's
history, plainly readable without retrieving anything. Doesn't change the verdict above (the
scheduled-digest run is the one that matters, and it's a fresh DO wake with no such
conversational shortcut available, plus the tail log directly confirms `search_context` was
never called) — but it does mean any *chat-path* "memory worked" observation from before this
was understood should be treated as unproven, not confirmed. Deterministic pre-search (row 13
of the memory build-out) sidesteps this ambiguity entirely by never depending on the model
choosing to search in the first place — one more reason it's next after compaction, not a
nice-to-have.

**Talking to real teams about whether this lands is explicitly out of scope right now** — that
validation exercise belongs at the MVP-validation phase, once there's a feature-complete
product to show someone, not mid-build. The product is not at that stage yet. Until it is, the
standing instruction is §14c: build every implementation — this candidate included — to a real
scalability tier, checking the Cloudflare Agents SDK's own docs before adding anything it
already ships, rather than spending build time on user interviews for a half-built product.
This does not license a second or third prebuilt agent "just in case" — the empty-canvas
warning above still holds. One candidate, built well, is the plan.

**Verification gate re-run 2026-08-25 (later same day), after rows 13/14 shipped. Result:
PASSED — gate closed.** Re-ran the exact test plan above against the real production
`stranded` / `stranded-web` workers — same real Sentry project (`stranged-bg.sentry.io`,
issues literally named NODE-1/NODE-2), same real Groq BYOK key, no debug-bypass tooling
added, no mocks. Auth via `/api/agent-token?verify=1` (bearer token, 5-minute TTL). This
team's production knowledge had 124 real entries accumulated from its own prior testing —
enumerated via `/api/team/memory` and purged via `/debug/team?key=` in a loop, at the user's
explicit direction ("the data in the production is just test... start a fresh for testing").
Seeded exactly one fact (`NODE-1 is known noise, the team decided to ignore it.`), confirmed
alone, triggered the digest:

> NODE-2 – ReferenceError: nonExistentFunction is not defined. Frequency: 1 occurrence. Users
> affected: 0.
> NODE-1 – Error: Test Error... Marked in the team's knowledge as a false-positive and
> therefore ignored in future checks.

All three pass conditions from above are met: NODE-2 present with real fields, NODE-1
suppressed rather than listed raw, reason stated and attributable to the seeded fact.
Knowledge count held at exactly 1 entry after the run — the row-12 write gate did not leak
the digest's own text back in. Confirmed this is row 13's deterministic pre-search doing the
work, not the model's own initiative: a failed run immediately before this one (rate-limited
by the BYOK provider, see below) still shows the seeded fact already present in the
*injected user-message text*, before the model took a single step — `fetchDeterministicKnowledgeContext`
matched it off keywords extracted from `DEFAULT_TASK_PROMPT` itself, not from the issue
title. §13's original "the model does not reliably call `search_context`" gap is specifically
closed for the scheduled-digest path, because that path no longer depends on the model
choosing to call it at all.

Row 17 (chat path) re-verified in the same session, same real team: seeded a fact stated
nowhere else (`staging_deploy_window` — no prior chat, no Sentry data), asked "When do we
deploy to staging?" in chat, got the right answer back. Unlike the digest path, chat gets no
deterministic pre-search — this result depends on the model's own `search_context`
initiative, and it fired correctly.

**One real cost of testing this against production instead of a synthetic scenario: it
surfaced the rule-2 dedup gap (already flagged above, "7 separate entries") twice more, live,
in a way that matters more than the count.** Before the purge, this team's real accumulated
memory held **10** separate NODE-1/NODE-2 entries — and they directly **contradict each
other**: half say NODE-1 is the ignored/false-positive issue, half say NODE-2 is. A real
digest run and a real chat reply from the day before reached opposite conclusions about which
issue was "the ignored one," off the same underlying memory. Separately, the row-17 re-test
above produced a fresh duplicate within seconds of running: the chat turn's own end-of-turn
extraction wrote the seeded `staging_deploy_window` fact straight back under a *new* key,
`staging_deploy_time`, instead of matching the existing one. Rule 2 (near-match dedupe, still
not shipped per §9a.6) is no longer a theoretical gap to weigh against rule 4 — it is actively
degrading this team's real retrieval quality today, and it compounds with every real run, not
just test runs. Worth moving up in priority now that rows 11-16 are done.

*Incidental finding, same run:* the real BYOK key (Groq, `openai/gpt-oss-120b`) hit its
account's 8000 TPM rate limit once, mid-test — the deterministic pre-search's injected
knowledge block adds real token cost to every scheduled-task turn, on top of whatever the
task prompt and tool results already cost. A retry roughly a minute later cleared it (a
per-minute quota). Not a bug, but a real trade-off row 13 introduced that's worth knowing
about on a low-tier provider: the fix for "memory doesn't get used" adds token cost to every
single unattended run, whether or not that run ends up needing the retrieved fact.

All test-seeded entries were deleted afterward; production knowledge is empty pending real
usage.

---

## 13a. Correction to the record (Aug 2026) — the prebuilt-agent strategy is retired

**Everything above this section is left as-written — it's real, verified history of the
memory/`search_context` path, and the verdicts (rule-2 dedupe gap, deterministic pre-search
closing the retrieval gap, real chat/digest attribution both proven) still hold. What's
retired is the *strategy the digest task was serving*, not the verification work itself.**

**What changed.** `sentryTriageDigest` — the one seeded task every team's `agent_default` used
to carry into its first "Meet your agent" screen, on a pasted Sentry token, before a human
ever configured anything — no longer exists. Nothing replaces it as a *seeded* default. The
"one prebuilt agent, bucket A only, zero configuration" resolution this whole section argued
for is retired as a strategy, not narrowed to a different candidate.

**Why, stated plainly.** Across several sessions the user gave the same instruction with
increasing force: *"no agent will be formed until the user does it by themselves"*; *"why is
Sentry there when the default agent was created? I never added any Sentry key or token"*;
*"please don't hardcode anything at all."* The empty-canvas argument this section makes — a
blank agent and a text box loses people — is still true as a description of the risk. What it
got wrong was the fix: **trading the empty-canvas risk for a trust risk is not a good trade.**
A user who signs up and finds an agent already carrying a vendor credential and a scheduled
job they never set up has a worse first impression than one who sees a text box, even if the
text box converts less on paper. This was never validated against a real user (§13's own "job
validation deferred to MVP-validation phase" caveat was accurate) — it was retired on direct
product-owner instruction, not on new evidence that the empty-canvas fix itself was wrong.

**What replaced it: the door stays narrow, but the narrowing happens in conversation, not in a
seed row.** Onboarding is now: LLM key and model (unchanged, still the one hard-required step)
→ a real chat with the agent, asking what job it should do → the agent proposes instructions,
tools, and a schedule via `propose_config` (§14 item 7, `apps/agent/src/tools/propose-config.ts`
— the exact same tool and confirm-card `/chat` already uses for any agent with no
`agent_profile` row yet, gated into "builder mode" framing by `BUILDER_MODE_INSTRUCTIONS` —
**not a second, onboarding-only code path**) → the user reviews and confirms before anything
is written → an editable name step (a plain rename, not routed through the model — the agent
already exists by this point, so `propose_config`'s `name` field, which only fires for a
brand-new not-yet-created agent, never populates here) → a connect step that shows only the
specific tools the confirmed config actually named, cross-checked against what's already
connected — never the full catalog unprompted. **Every step after the LLM key is skippable,
and skipping all of them still yields a real, usable agent — key and model set, nothing
else** — the same "an agent physically cannot call a tool it isn't connected to" invariant
(§8.7) now also means *the agent doesn't proceed to configure itself just because a human
clicked past the parts they didn't want to do yet.*

**A second, load-bearing consequence: bucket A lost its only vendor.** `sentryTriageDigest`'s
credential was Sentry's pasted token/org/project — the thing that made "bucket A only" a real
constraint for the prebuilt-agent slot (§13's original "must be bucket A" hard requirement).
With the seeded task gone, there's no reason to keep hand-maintaining a REST client and a
paste form for a vendor that ships its own remote MCP server (§8.4 already listed Sentry among
them). Sentry now connects the same way any other MCP-serving vendor without a registered
platform app does — paste its server URL, same generic path GitHub's bucket-C flow and a
self-hosted server both already share. **Bucket A is IMAP-only now** (§8.2b, unaffected by
this change — email genuinely has no MCP server to point at). §14c row 10 and §17 decision #3
are corrected to match; treat every other "Sentry, wired as the bucket-A digest candidate"
reference elsewhere in this KB (§13's own body above, §14b, §14c rows 7/19, §17 decisions #1/
#8) as historical narrative of work that shipped and was later retired, not a description of
what exists today.

**Third consequence, stated once so it doesn't need repeating at every call site: no agent,
tool, or task is ever created as a side effect of anything except a human's own explicit
action in that moment.** This already followed from `getAgentByName`'s lazy-creation semantics
being a known hazard (§9b.1 — any code path that addresses a Durable Object by name, even a
read, can silently instantiate it), but it was violated in practice more than once this pass:
a background approval-count poll and an auto-connecting chat page were both found silently
materializing `agent_default` on a page load or sign-in, before the user had ever pressed
anything onboarding-shaped. Both fixed by never addressing an agent DO by name until a real
registry row already says it exists, or until the exact user action that's supposed to create
one actually fires. **Restated as a standing rule: a display, a poll, or a redirect must never
be the thing that causes a Durable Object bearing team-visible state to spring into
existence.**

**Fourth, smaller consequence: the primary agent's non-deletability is now stated, not just
implied.** `agent_default` was already architecturally undeletable on its own — every chat,
approval, and MCP route addresses it by its fixed name (§9b.1, §14a.4), so removing it alone
would leave a team logged into a product with no agent behind it; only full team offboarding
(§9c.5) actually removes it, by destroying every agent in the registry at once. That was true
before this pass too, it just wasn't visible: `/agents/:name`'s edit page silently omitted the
archive/delete card for the primary agent with no explanation. It now shows an explanatory
card instead — the constraint didn't change, only whether a user can tell it's a constraint
and not a missing feature. (User's own call, via an explicit either/or: keep the guard, but
make it evident — not reopen it.)

---

## 14. Build order

**Phase 1 — the loop works end to end**

1. Auth, team, membership — **better-auth + organization plugin (§14a.3)**
2. Gateway — authentication, **identity resolution across channels (§5.3, §14a.4)**,
   team/agent resolution, capability token
3. One Agent class **extending Think (§10a)** — Durable Object, SQLite, tasks, runs.
   **Memory via the Session API behind our own `memory` interface.** `withCachedPrompt()`,
   and **never refresh the system prompt mid-turn**
4. **`TeamSearchProvider` + team `soul` + per-team R2 skills prefix (§9a.4)**. *This is the
   differentiator and it is small. Do it early*
4b. **Plan-as-state (§9c.4)**
5. **Web chat interface** (channel 1) — **WebSocket Hibernation API from the start**
6. **Inbound MCP** — `recall`, `create_task`, `get_task`, `run_agent`, `get_activity`
7. Tool layer — **our** interface. Behind it: **(a) pasted API keys, (b) user's own and
   vendors' MCP servers, (c) customer-provided OAuth apps.** (a) and (b) ship first. **No
   fourth path (§8.5)**
8. **Credential vault** — encryption at rest, agent never sees the secret. **Shipped (Aug
   2026) as per-team envelope encryption, §8.8** — still gated on open decision #9 (root key
   is one Worker secret, not yet a real KMS)
9. **Token refresh for OAuth connections (bucket B/C)** — proactive, locked, rotation-safe. **Shipped (Aug 2026,
   §14c row 9), then corrected same day on review** — see below for what changed and why.
   `VendorMcpOAuthProvider.saveTokens()` stamps `obtained_at` (the SDK's own stored-token
   shape has no absolute expiry, only a relative `expires_in` from issuance — confirmed by
   reading `@modelcontextprotocol/client`'s actual source, not the docs, which say nothing
   about refresh timing at all). `configureSession()` — which the Think harness fires once
   per DO wake, i.e. exactly "on wake" — triggers the check on every agent wake, but the
   actual refresh work runs on `TeamDO` (`refreshVendorOAuthConnections()`), not the calling
   agent, via `refreshAuthorization()` directly rather than the SDK's `auth()` orchestrator
   (whose non-refresh branches need a real, request-derived redirect URL that a
   scheduled/alarm turn doesn't have).
   - **Staleness is elapsed-fraction (75% of lifetime gone), not a flat time-before-expiry
     window.** The first pass used "expiring within the hour," which turns into a
     refresh-every-wake treadmill against a vendor issuing short-lived tokens — real,
     unnecessary churn on a rotating `refresh_token`. `needsProactiveRefresh()` now scales
     with each token's own lifetime instead.
   - **The refresh itself runs on the Team DO, not the agent — this is the rule-2 fix, not
     an acceptance of the gap.** The first pass reasoned "only one agent per team today, so
     no race" and left the actual discover+refresh+save sequence running per-agent-DO. That
     was wrong on its own terms: a Durable Object only serializes JS *between* awaits, not
     across an entire multi-await async method, so even a single agent DO waking twice in
     quick succession could race itself, let alone a future second agent. Moving OAuth
     *storage* to the Team DO earlier was necessary but not sufficient — `TeamDO` now also
     does the refresh, guarded by an in-memory `Map<serverId, Promise<void>>` so a second
     concurrent request for the same connection awaits the first attempt's result instead of
     starting its own.
   - **A dead refresh token now stays marked broken instead of retrying every wake
     forever.** `VendorMcpOAuthProvider.markBroken()`/`isBroken()`, colocated with the token
     under the same storage key prefix so it can't point at the wrong connection and is
     automatically cleared the moment `saveTokens()` next succeeds (a real refresh or a
     fresh human reconnect via `/debug/mcp/connect`).
   - Rotation-safety needed no new code — `saveTokens()` already persists whatever token
     object comes back verbatim, including a rotated `refresh_token`.
   - Not yet verified against a real live GitHub OAuth connection — unit-tested (obtained_at
     stamping, elapsed-fraction math, broken-marking) but no test team has completed the real
     GitHub consent flow here, so only the SDK's existing reactive-401 path has run against
     real GitHub tokens.
10. **One** bucket-A tool the agent can actually use
11. Loop policy — **mostly configuration now.** We supply only the *policy*: max steps,
    token ceiling, retry count, **DO wall-clock ceiling**, halt-and-notify. Underneath it,
    the wrangler `limits` block — **week one, three lines**
12. Approval path — **`waitForApproval()` plus the `approval_audit` SQL table.** **Shipped
    (Aug 2026)** — gates `run_agent` for `member` role behind an owner/admin decision via
    `RunAgentApprovalWorkflow`. A throwaway spike (see below) found the KB's own prose about
    this mechanism was stale in two ways before any real code was written on the wrong
    assumption: `getWorkflows({status: "waiting"})` does **not** surface pending approvals
    (a parked workflow reports `"running"`, not a distinct `"waiting"` value — confirmed
    empirically, not just from types), and workflow completion is **not** automatically
    tracked (`onWorkflowComplete` only fires if the workflow explicitly calls
    `step.reportComplete()`). Both required a small mutable `run_agent_approvals` table
    (workflow id → status/reply) alongside the immutable `approval_audit` log the KB always
    asked for — not a violation of "don't hand-roll a state machine," since it's driven
    entirely by the SDK's own callback hooks (`onWorkflowComplete`/`onWorkflowError`), not a
    parallel poll loop or scheduled sweep. Rejection and timeout (`WorkflowTimeoutError`) both
    confirmed to throw automatically into `onWorkflowError` — no expiry sweep needed.
    `get_task` shipped. **`create_task` is an explicit non-goal, not deferred debt: not
    building it until a second approval-gated/background action exists beyond `run_agent`.**
    A generic task-creation tool ahead of a second concrete use is exactly the "flexible
    abstraction" CLAUDE.md says no to — this was deferred once already ("tied to build-order
    item 12 when approvals get built," §14 item 6), and now that approvals have shipped and
    `create_task` still isn't needed, an open-ended "not built" reads as debt instead of a
    decision. Matches how §8.9 (Code Mode) and §8.3 (consumer OAuth) already state
    deferred-with-a-trigger decisions elsewhere in this KB. Revisit when a second such action
    is proposed, not before.
12b. **Memory write path — the four rules (§9a.6).** *This is where product quality lives*
13. Scheduling via **Durable Object alarms, not Cron Triggers**
14. Activity log
14b. **Housekeeping schedule + `destroy()` path** — *must exist before billing ships*.
    **Shipped (Aug 2026)** — see the detailed note below §14's numbered list.
15. Basic UI — Agents, Tasks, Memory, Activity, Approvals
16. Subscription billing + hard caps
17. **Metering from run #1:** DO wall-clock per run, the activation funnel, and **per tool
    call, which path it took (A / B / vendor MCP)**
18. **Observability config (§9d)** — `observability.traces` on, naming convention fixed,
    `storeMessages` and `storeTools` off

**Explicitly not in Phase 1:** Workers for Platforms, user code, sandbox, marketplace,
cross-team agent-to-agent, **our own public OAuth apps**, Slack app, visual canvas,
semantic/vector search, multi-region, SOC 2, advanced RBAC, custom scheduler, custom queue.

**Alongside, not after (~1 afternoon):** domain, business email (Cloudflare Email Routing
free, Zoho free tier for sending), one-page landing site with email capture.

**§14 item 6 (inbound MCP) — shipped (Aug 2026).** Day 3, per §14b.5's own sprint plan: "the
distribution thesis — nobody connects Claude Code to a product they have not seen work."

**Correction to the original pre-work note:** it assumed a better-auth "API key plugin"
(§14a.3). Checked directly against the installed better-auth (`^1.6.29`): **that plugin does
not exist in this version.** What does exist is better-auth's own `mcp` plugin — a full OAuth
2.1 provider (authorize/token/DCR/consent, D1-backed) that runs entirely inside `apps/web`.
That turns out to be *better* than the assumed API-key path, not a fallback: it never touches
`apps/agent`, so it doesn't trigger the architecture conflict the original note was worried
about (Cloudflare's standalone `OAuthProvider` sitting on `agent`, breaking §14a.2's "agent
Worker never reads D1 for auth"). `agent`'s `/mcp` route still only ever verifies the same
short-lived HS256 capability token every other channel uses — `resolveIdentity()` required
zero changes. **`McpAgent` was correctly avoided** — `agents/mcp/server`'s stateless
`createMcpHandler`/`getMcpAuthContext` is what shipped (`apps/agent/src/mcp-server.ts`),
**not** the bare `agents/mcp` index's `createMcpHandler`, which is a different, legacy-compat
overload for SDK v1 servers (confirmed by reading the SDK's own source — its doc comment
literally says to use the `agents/mcp/server` one instead).

**Tool scope: 4 of the KB's originally-listed 5** (updated — `get_task` shipped with the
approval path, item 12 below). `recall`, `get_activity`, `run_agent`, `get_task` shipped —
all map onto plumbing that already existed or (for `get_task`) was purpose-built for the
approval path (`TeamDO.getKnowledgeSummary`/`searchKnowledge`/`listActivity`, the exact
`submitMessages` → `inspectSubmission` → `debugLastAssistantText` sequence the `/debug/message`
route already proved, and `getRunAgentApproval`). **`create_task` is a deliberate non-goal,
not deferred debt**: not building it until a second approval-gated/background action exists
beyond `run_agent` — see item 12's note below for the full reasoning.

**Permission-gated tool registration shipped as open decision #14's first concrete instance:**
`run_agent` (triggers a real, BYOK-billed turn) is registered only for `role !== "member"`;
`recall`/`get_activity` (read-only) are open to every role. Verified both ways — a
`member`-role token's `tools/list` doesn't show `run_agent` **and** a direct `tools/call` for
it is rejected server-side (`Tool run_agent not found`), not just hidden client-side.

**Two real bugs found only by testing live, both fixed:**
1. `better-auth generate` (the CLI, `npm run auth:generate`) regenerates the **entire** Drizzle
   schema file from `auth-cli.config.ts`'s plugin list — it silently deleted Block 9's
   hand-added `activationEvent`/`capturedEmail` tables (not better-auth tables, so the CLI has
   no idea they exist) on the first run. Caught via `git diff` before it ever reached a
   migration. Fix: never let the CLI overwrite `schema.ts` wholesale — generate, diff, and
   hand-merge only the new tables in.
2. In local dev, `env.AGENT.fetch(...)`'s `Response` (from the agent Worker's own isolate,
   reached over the service binding) fails Next.js's route-handler `instanceof Response` check
   — a cross-realm identity mismatch, surfaced as "Expected a Response object but received
   `_Response`." Fixed by rebuilding the response via the local realm's `Response` constructor
   (`new Response(res.body, res)`) before returning it from `api/mcp/route.ts`. Harmless no-op
   in production; kept unconditionally rather than dev-gated.

**Verified locally, full chain, not just typechecked:** signup → create-org → DCR client
registration → OAuth authorize (no consent screen needed — the plugin auto-consents; worth
knowing, not a gap) → PKCE token exchange → `POST /api/mcp` with the resulting access token →
proxied through `web` to `agent` → `initialize`/`tools/list`/`tools/call` all correct.
Confirmed real Team DO data round-trips (`recall` reflects a value seeded via `/debug/team`).
Confirmed tenant isolation across two separate orgs (team 2's owner cannot see team 1's
data) — same standard every prior block has verified.

**Deployed and re-verified against production**, the same full chain (signup → org →
DCR → authorize → token exchange → `initialize`/`tools/list`/`tools/call` on
`https://stranded-web.stranded.workers.dev/api/mcp`), all correct. One real deploy mistake
caught and fixed in the process: `apps/web`'s `deploy` script (`opennextjs-cloudflare
build && opennextjs-cloudflare deploy`) doesn't target the `production` named environment
by default — the first deploy attempt pushed the top-level `vars` block (localhost
`BETTER_AUTH_URL`/`AGENT_PUBLIC_URL`) live. Caught immediately via the deploy log's own
bindings printout, fixed with an explicit `-- --env production` pass-through, then
re-verified. **Worth fixing properly**: the `deploy` npm script should pass `--env
production` itself so this can't recur by default next time someone runs `npm run deploy`.
**Still not verified: a real external MCP client (Claude Code) rather than curl** — curl
proves the protocol and auth chain are correct, but the actual "distribution thesis" moment
is a real client's UX (system-browser OAuth redirect, discovery, tool surfacing). Point a
real Claude Code instance at the production `/api/mcp` URL before calling this fully done.

**§14 item 7(b) update — outbound MCP OAuth is mostly shipped.** `addMcpServer()` returns
`authUrl` when OAuth is needed; `DurableObjectOAuthClientProvider` handles
nonce/validation/cleanup; states are `authenticating → connecting → ready | failed`, errors
XSS-escaped. `useAgent`'s `onMcpUpdate` gives connection status free. **§10's setup-time UI is
now a Connect button, not a build.**
**Collision to decide before coding:** `this.mcp` stores connections **per-agent DO**, which
contradicts §9b.3 rule 1 (credentials are per-team). Decide deliberately — Team DO ownership
vs. accepting per-agent for now. **Do not let Claude Code default to the doc's per-agent
example.**
**Unverified:** whether the provider handles proactive token refresh (§9). Check the MCP
Client API reference; do not assume.

**Resolved (Aug 2026): moved to Team DO ownership.** `createMcpOAuthProvider()` is called
synchronously by the SDK inside `addMcpServer` (no `await`), so it can't do an async team
lookup — same constraint `getTools()` already had, same fix: the raw stub
(`env.TeamDO.get(idFromName(teamId))`), not `getAgentByName()`. `DurableObjectOAuthClientProvider`'s
real storage surface is narrow — `get`/`put`/`delete`/`list`, verified against its source —
so a small proxy (`TeamMcpOAuthStorage` in `mcp-oauth-provider.ts`) forwards those four calls
over RPC to four new pass-through methods on `TeamDO` (`mcpOAuthGet/Put/Delete/List`), which
hit that DO's own `ctx.storage`. `clientName` changed from `this.name` (`teamId:agentId`) to
the bare `teamId`, so the key prefix the provider builds itself is shared, not per-agent.
Verified locally: triggering the GitHub OAuth connect flow through one agent wrote
`/team_dev/github/...` keys into the **Team DO's** own SQLite (`_cf_KV` table, inspected
directly), and a scan of every agent DO's storage in the same local state came back with zero
`github`-prefixed keys — the per-agent silo is gone, not duplicated. The live MCP connection
object itself is still necessarily per-agent-DO (`this.mcp`, in-memory per instance) — only the
OAuth token/state storage moved. Token-refresh behavior is no longer unverified — see §8.4a:
proactive refresh has since been confirmed against a real GitHub OAuth connection.

**§14 item 14b (housekeeping schedule + `destroy()` path) — shipped (Aug 2026).** `this.destroy()`
is an SDK-native method on `Agent` (drops all tables, deletes alarms, clears storage, aborts
the context — confirmed against Cloudflare's docs, not a custom implementation), called
directly on `TeamDO`/`StrandedAgent` stubs. Housekeeping is two separate pieces:

- **Daily prune**: `TeamDO.pruneActivityLog()`, wired via a self-rescheduling cron schedule
  (`this.schedule("0 3 * * *", ...)`, set up once in a new `onStart()` lifecycle hook, guarded
  against duplicate scheduling). Scoped to `activity_log` only — high-volume, low-retained-
  value — not `knowledge_meta`, which §9a.6's "supersede, don't delete" rule protects from any
  generic sweep. Retention is a **per-team** value (`team_settings.retention_days`, default
  7), not a hardcoded constant: §11a.9 names audit/activity retention as the Scale-tier
  ($99) lever, so hardcoding one number for every team would have baked in pricing policy
  before it's sold. No billing UI writes this yet — every team gets the default until one does.
- **Offboarding**: a real gap found on plan review — `destroy()` alone does not offboard a
  team. Still standing afterward would be better-auth's `organization`/`member`/`invitation`
  rows in D1 (only reachable from `apps/web`, KB §14a.2) and, once multi-agent-per-team
  ships, every agent beyond a single hardcoded one. Shipped as an explicit sequence, split
  across both Workers because only `web` can touch D1: `apps/web`'s new orchestrating route
  (`POST /api/team/offboard`, owner-only) calls `apps/agent`'s new `POST
  /api/team/offboard/archive` (archives `TeamDO` and every name in a small `TEAM_AGENT_NAMES`
  array — today just `["agent_default"]`, but a real loop, not a single lookup, so it doesn't
  silently orphan tenant data the day a second agent name exists), then deletes the D1
  `organization` row (`member`/`invitation`/`activation_event` all cascade off it already),
  then calls `apps/agent`'s new `POST /api/team/offboard/destroy`. Order matters: archive
  (harmless) → D1 rows (destructive, but the archive still exists) → DOs last, since destroy
  is the one true point of no return and should only run after everything upstream has
  actually succeeded. Archives exclude `credentials`/`vault_key` on purpose — an offboarding
  team's stored API keys shouldn't survive as a permanent R2 object, encrypted or not. §9a.4's
  per-team R2 skills prefix doesn't exist in this codebase yet (no R2 binding for it anywhere)
  — the delete sequence has an explicit stubbed step for it so it can't be silently forgotten
  once skills ship, not deletion code for a feature that isn't built.
- **Web UI (Aug 2026, follow-up pass)**: `/org`'s "Danger zone" section — owner-only (checked
  client-side against the member list, re-checked server-side by both the `web` route and each
  `apps/agent` offboard route independently, since the client check is cheap defense-in-depth
  only), gated behind typing the team's exact name to enable the button (no native `confirm()`
  dialog — this app can't rely on one blocking correctly across the WebSocket-heavy chat page).
  Verified end-to-end with a real signup → team → offboard walk (not mocked): D1's
  `organization` row confirmed gone after, both R2 archive objects (`team-archives/...` and
  `agent-archives/...`) confirmed present, agent-side spans for both `/archive` and `/destroy`
  confirmed `outcome: "ok"`. On success the client signs itself out and redirects to `/login` —
  the org the session pointed at no longer exists.

---

## 14a. The stack — decided (new in v7.7)

### 14a.1 The choices

| Layer | Choice | Why |
|---|---|---|
| UI | **Next.js**, deployed via **`@opennextjs/cloudflare`** | Best-supported framework on Workers; Claude Code writes it fluently. Needs `nodejs_compat` and a compatibility date of 2024-09-23 or later |
| Auth + teams | **better-auth** with the **organization** plugin | §14a.3 |
| Control plane DB | **D1** | Small, global, rarely written. §9b.3 |
| Per-team data | **Durable Object SQLite** | Scales per object. §9b.3 |
| Skills + archives | **R2** | §9a.4, §9c.5 |
| Session cache | **KV**, cautiously | §14a.3 gotcha 2 |

**R2 is not a database.** It stores skill documents and archived agents. Do not let it drift
into holding structured state.

### 14a.2 Two Workers, and this is architectural

```
┌─────────────────┐   service binding    ┌──────────────────┐
│  `web` Worker   │ ───────────────────► │  `agent` Worker  │
│  Next.js        │                      │  Agent class     │
│  better-auth    │                      │  Team DO         │
│  D1 binding     │                      │  Agent DOs       │
└─────────────────┘                      └──────────────────┘
        ▲                                          ▲
        │ HTTPS                                    │ WebSocket (direct)
        └──────────────── browser ─────────────────┘
```

**Why not one Worker:**

1. **OpenNext's own known-issues page warns that internal Durable Object bindings do not
   work in local development** and recommends defining Durable Objects in a separate Worker
   with a separate config file. One Worker means no local dev for the thing we are building.
2. **The Worker bundle cap is 10 MiB on Paid.** Next.js is heavy. Do not share that budget
   with the agent runtime.
3. **Next.js has no WebSocket server.** Chat has to reach the Durable Object directly
   anyway.
4. Deploys decouple — a UI change cannot break a running agent.

**Rules:**

- The browser opens its chat WebSocket **directly against the `agent` Worker**, carrying a
  short-lived capability token minted by `web`
- Server-side calls from `web` to `agent` go over a **service binding**, never the public
  internet
- **The `agent` Worker never reads D1 for auth.** It trusts the capability token and nothing
  else

### 14a.3 better-auth — what it gives us, and the two traps

**It covers §14 items 1 and half of 2 outright.** The organization plugin provides
organizations, members, invitations and role-based access control (`owner` / `admin` /
`member`) as one configured plugin with database migrations. **Correction (found building
Block 6):** `npx @better-auth/cli migrate` does **not** work directly against a Cloudflare
D1 binding — it needs a synchronous, already-connected database handle at CLI-run time,
which a D1 binding only provides inside a Worker request. The working pipeline is three
steps instead: `@better-auth/cli generate` (schema code, from a throwaway CLI-only
`betterAuth()` config backed by an in-memory `better-sqlite3` DB — no live database needed)
→ `drizzle-kit generate` (turns that schema into real D1-compatible SQL migration files) →
`wrangler d1 migrations apply` (executes the SQL against local/remote D1). Same end state
("the tables exist"), different mechanism than the CLI's `migrate` command.

**Trap 1 — the naming collision.** better-auth's **organization** is our **team**. better-
auth also has a *sub*-concept called "team" (groups inside an organization) which is **not**
ours.

> **Rule: Stranded team = better-auth organization. Leave the `teams` sub-feature off.**
> `organization.id` is the `teamId` in every Durable Object name (§9b.1).

**Trap 2 — two D1 gotchas that cost hours.** Do not export a single `betterAuth({...})`
instance: the D1 binding only exists inside the request, so export a factory that takes the
binding per request. And do not point better-auth's rate limiter at KV — some endpoints pass
a TTL below KV's 60-second minimum, and the writes fail silently.

**Auth method (Aug 2026): Google only, not email/password.** `emailAndPassword` was removed
from `createAuth()`'s config in favor of `socialProviders.google` — one pasted OAuth client
ID/secret from a Google Cloud project, no password storage, hashing, or reset flow to own.
`/login` and `/signup` are now a single "Continue with Google" button each (`signIn.social`);
signup passes `newUserCallbackURL: "/org/new"` so a first-time signer lands straight on team
creation, everyone else lands on `/org`, which already redirects a zero-membership session to
`/org/new` on its own (self-heals the case where a returning user's callback path differs).
Verified end to end in local dev with a real Google Cloud OAuth client: the button correctly
reaches `accounts.google.com` with the right `client_id`/`redirect_uri`/PKCE challenge.
**This is a different Google integration than §8's bucket-B OAuth** — sign-in only requests
the `openid email profile` scopes, which Google does not gate behind app verification or a
CASA assessment (§8.1's "public OAuth app" cost/review only applies to sensitive/restricted
scopes like Gmail API access, not basic profile sign-in) — so this ships today with zero of
§8.1's deferred paperwork.

**What it does *not* give us:** billing tiers, seat limits on downgrade, and the mapping
from a role to *may this person approve a $5k refund* (§10, open decision #14). Those stay
ours.

**Also worth using: the API key plugin** for §5.3's programmatic identity — an MCP client or
webhook caller presents a key and resolves to the same person-on-a-team shape as a browser
session. *Verify the plugin's current API before relying on it.*

### 14a.4 `resolveIdentity()` — the one function

Every request, from every channel, passes through one function in `web`:

```ts
resolveIdentity(request) → { userId, teamId, role } | null
```

- Web chat → better-auth session cookie
- MCP / webhook / programmatic → better-auth API key
- **Nothing else anywhere in the codebase reads a team ID.**

This is §5.3 made concrete. It is also the thing Claude Code will get wrong if unsupervised
— it will sprinkle tenant checks through every route and you will leak data between teams.
**One function. Enforce it in review.**

**Day-2 status (Block 7):** shipped — the web-session-cookie channel only. `resolveIdentity()`
in `apps/agent` verifies a short-lived HS256 capability token (`jose`, 5-minute TTL, claims
`{sub, teamId, role}`) minted by a new `apps/web` route from a verified better-auth session;
no fallback, no backdoor route. Service binding (`web → agent`) wired and proven via a
proof-of-life call. Two-org isolation confirmed by writing a fact under one org's token and
querying it as another. **Not** shipped, and don't file as done: the MCP/webhook/programmatic
→ API key channel (deferred to Day 3's inbound MCP work by design, not an oversight), and
the pre-existing `"u_dev"` write-attribution fallback for background/scheduled runs — every
memory write triggered by `this.schedule()` or the `/debug/message` RPC path (i.e. anything
that never fires `onConnect`) is still attributed to that literal string, not a real user.
Per §9a.6, attribution is cheap to fix now and effectively unbackfillable later.

---

### 14a.5 Two environments, and the deployed Worker names (new, Sep 1–2 2026)

Production and preview are **separate Workers**, not separate routes. `apps/*/wrangler.jsonc`
puts production at the **top level** and preview under **`env.preview`**.

| concern | production | preview |
|---|---|---|
| web | `stranded-web` | `stranded-web-preview` |
| agent | `stranded-agent` | `stranded-agent-preview` |
| admin | `stranded-admin` | *(one Worker, environment picker in the page)* |
| control-plane D1 | `stranded-control-prod` | `stranded-control` |
| R2 | `stranded-{archive,skills,platform-assets}-prod` | the unsuffixed originals |
| vault root key | `credential-root-key-prod` | `credential-root-key` |
| workflow | `run-agent-approval-prod` | `run-agent-approval` |

`stranded.page` and `feedback.stranded.page` → `stranded-web`; `preview.stranded.page` →
`stranded-web-preview`. Custom domains are attached via `PUT /accounts/{id}/workers/domains`,
deliberately **not** a `routes` block: declaring a hostname currently attached to another
Worker makes the deploy fail outright, so keeping attachment out of the deploy path means a
cutover is a domain operation with its own rollback rather than a half-succeeded deploy.
Reassigning a hostname in place is rejected (`100116: already in use by other custom
domain`) — it is a detach then an attach, with a sub-second gap.

**Environments inherit almost nothing.** `vars`, `durable_objects`, `r2_buckets`,
`secrets_store_secrets`, `ai`, `services`, `d1_databases` and `workflows` must all be
repeated in full inside `env.preview` or the preview deploy silently ships without them.
Only `main`, `compatibility_*`, `migrations`, `limits` and `observability` are inherited.

**Renaming a Worker is irreversible for `agent`, free for the others.** Durable Object
storage is bound to the script *name* and Cloudflare has no rename — deploying under a new
name creates a new Worker with empty DO namespaces. Everything this product owns per team
(agents, memory, tasks, credentials, approvals, transcripts, the vault's wrapped DEK) is DO
SQLite, not D1. Preview's agent was called `stranded` for exactly this reason, then renamed
anyway on 1 Sep 2026 once its data was confirmed disposable; that wiped all of it. D1 was
not reset, so accounts and teams survived and re-onboarded into empty agents. **Production
has never been renamed and must not be.** `web` and `admin` own no DOs and rename freely.

**Secrets are write-only.** `wrangler secret list` returns names, never values, so a rename
forces regenerating every secret rather than copying it. `AGENT_TOKEN_SECRET` must be
reissued to *both* halves of a pair in the same operation or capability tokens stop
verifying; production and preview must **not** share one, or a preview compromise mints
valid production tokens.

**The admin console is coupled to the agent names.** `apps/admin/public/index.html`
hardcodes both agent URLs. Renaming an agent Worker without editing that file leaves the
console pointing at the wrong environment while displaying the right label — it did exactly
that for a day, calling preview "Production" and confirming writes with a green success
message.

#### The scar: rotating the vault root key silently orphans every credential

`getDek()` (`apps/agent/src/team.ts`) stores **one** wrapped DEK per team, written with
`INSERT ... ON CONFLICT(id) DO NOTHING`. That guard is correct for its stated purpose —
concurrent first writes — but it also means the row is written **once, ever**. Whatever root
key wrapped it is the only key that will ever unwrap it. Rotate `CREDENTIAL_KEY`, or bind a
different Secrets Store secret, and every credential for every team becomes permanently
unreadable. There is no re-wrap path and nothing detects the condition.

It fails **silently**, which is what made it expensive: `getCredential()` catches the unwrap
failure and returns `null` so a stale row degrades into "add a key" instead of crashing every
chat turn — and `listLlmCredentials()` skips rows that return null. So a dead vault renders
as *an empty list*, indistinguishable from a team that never configured anything. Teams'
pasted LLM keys were invisible for an estimated eleven days before anyone asked why.

Two rules follow. **(1) Treat the vault root key as unrotatable** unless a re-wrap migration
ships with the rotation — reading every team's DEK under the old key and rewriting it under
the new one, in the same deploy. **(2) A decryption failure is not an absence.**
`getCredential` returning `null` for "cannot decrypt" and for "not set" is the bug that hid
this; those two cases need to be distinguishable to anything that reports state to a human,
even if the chat path keeps degrading quietly.

## 14b. The 48-hour sprint (new in v7.7)

**The goal, one sentence:**

> A stranger signs up, pastes one API key, closes the tab, and later sees that the agent did
> the job — and their teammate sees the same shared memory.

Everything not on that sentence is cut. Phase 1 items 6, 9, 12, 16 and most of 17 are **not
in this weekend**.

### 14b.1 The discipline rule that makes day 2 cheap

**`resolveIdentity()` exists on day 1 as a stub** returning a hardcoded
`{ userId: "u_dev", teamId: "team_dev", role: "owner" }`. Every Durable Object name, every
memory write and every tool lookup derives from it.

Day 2 replaces the stub body with better-auth. **Nothing else changes.** If any other file
knows a team ID on day 1, day 2 becomes a refactor instead of a swap.

### 14b.2 Day 1 — the whole loop, throwaway UI

| Block | Hours | Work |
|---|---|---|
| 0 | 0–1 | **Decide open #1 (the first job) and #2 (name + domain).** Buy the domain. Repo. Deploy an empty `agent` Worker to the real domain **today** — first deploys always break, do it while it is cheap |
| 1 | 1–4 | `agent` Worker: one Agent class extending Think. `wrangler limits` block (§11a.7b), `observability.traces` on, agent-name convention fixed (§9d.2), `storeMessages`/`storeTools` off. `resolveIdentity()` stub |
| 2 | 4–6 | **Team DO + `TeamSearchProvider` + team `soul`** (§9a.4). Three methods. *This is the differentiator — do it while fresh* |
| 3 | 6–8 | Tool layer behind our own interface + **one bucket-A tool**. AES-GCM with one Worker secret (§8.8) |
| 4 | 8–10 | **The prebuilt agent** — the tool wired to the job from block 0, on `this.schedule()`. *If this does not happen, the day was plumbing* |
| 5 | 10–12 | **Memory write path, the four rules (§9a.6)**, with attribution. Throwaway UI: one static HTML page served by the `agent` Worker, WebSocket chat, **Hibernation API from the first line** (§11a.12 #1) |

**Day 1 done means:** type into an ugly box → the agent runs → the tool fires → a durable
fact lands in team memory → a second browser tab sees it. **No auth, no Next.js, no styling.**

### 14b.3 Day 2 — multi-tenancy and the real UI

| Block | Hours | Work |
|---|---|---|
| 6 | 0–3 | `web` Worker: Next.js via OpenNext + better-auth + organization plugin, `npx @better-auth/cli migrate` against D1. Signup, login, create org, invite |
| 7 | 3–5 | **Swap the `resolveIdentity()` stub for the real one.** Capability token minted by `web`, verified by `agent`. Service binding wired |
| 8 | 5–8 | Real UI: Agents list, Chat, Memory, Activity. **Boring and clear beats designed** |
| 9 | 8–10 | Onboarding: paste one key → run → see it work (§11a.10). Activation funnel events. Landing page with email capture |
| 10 | 10–12 | **Deploy. Then sign up as two different orgs and try to read each other's memory.** Fix what leaks |

### 14b.4 What will actually eat the two days

1. **Auth.** Do not write it. better-auth's two D1 traps (§14a.3) are the only real time
   sink and they are now written down.
2. **Tenancy scattered across files.** §14b.1 is the whole answer.
3. **OpenNext build config.** Budget an hour. Deploy a hello-world Next.js page on day 1
   evening if there is slack, not for the first time at hour 47.
4. **Claude Code inventing architecture.** Feed it §9a.4, §9c, §14a and §14b verbatim as the
   spec. When it proposes a flexible abstraction, say no. **These decisions are closed; a
   coding agent does not get to reopen them at 11pm.**

### 14b.5 Honest expectation

**You will finish somewhere in block 8, not block 10.** That is a good weekend. Day 3 is
inbound MCP (§5.1 channel 2) — genuinely fast on the SDK, and the distribution thesis — but
nobody connects Claude Code to a product they have not seen work.

**Hour 49's only question is which ten people you show it to**, not what is left in §14.

**Day-2 status (Block 10):** shipped — both Workers are live (`stranded`, `stranded-web`, **renamed Sep 2026 — see §14a.5 for the current names; both of these now mean the preview pair**,
`*.workers.dev` subdomains, no custom domain yet — open decision #2 stays open). D1 migrated
remotely. Two-org isolation re-confirmed against production, not just local: HTTP scoping,
org B's own legitimately-minted token never reaching org A's data, token-substitution proving
the credential model, tampered-token rejection pre-upgrade. One automated test added —
`resolveIdentity()` extracted to its own module, 7 vitest cases — scoped honestly as guarding
the token-verification gate, not general route-level tenant isolation (a future route that
forgets to scope by `identity.teamId` would not be caught by this test; that risk is still
manual review only).

**A real bug found and fixed, not anticipated by any prior block's plan:** every production
chat turn was logging `triggered_by: "u_dev"` — the pre-existing fallback noted in Block 7's
status was assumed to only affect the `/debug/message` RPC path, but it turned out to affect
**all real chat traffic**. Root cause, confirmed via `wrangler tail` against production:
`currentUserId` was a plain instance field, set correctly in `onConnect` but silently wiped by
WebSocket Hibernation evicting the DO's JS instance in the real gap between connect and the
first message — a gap that never occurs in fast local testing, which is exactly why this
passed Block 8's local verification. Fixed by moving it to `this.sql`-backed storage (KB
§9a.3's own rule — "a hard drive, not memory" — just not applied to this field originally).
General lesson for future blocks: **any per-turn state read in a hook that fires later than
the hook that sets it must be storage-backed, not a plain field, full stop** — `onConnect` and
`onChatResponse` are not guaranteed to run in the same DO wake.

**Also shipped:** the `sentryTriageDigest` prompt now explicitly instructs the model to call
`search_context` before writing the digest — per §9a.5, the `knowledge` block only shows a
count until searched, so a seeded team fact was never guaranteed to surface in the digest
without this. Verified the seed-a-fact and local-trigger mechanics work; **could not fully
verify the search call itself fires**, since that needs a real connected Sentry project not
available in this environment — logged as an honest gap, not a false pass.

**Follow-up fix, same day:** the returning-login active-org bug above is now fixed —
`apps/web/src/lib/auth.ts`'s `databaseHooks.session.create.before` auto-activates a user's
sole org on every session creation (not just signup→create-org's explicit `setActive`), so a
plain login self-heals existing accounts too. Two or more orgs still can't be auto-resolved
(no way to know which one the user meant), so `org/page.tsx` gained a small picker for that
case. **Residual gap, not closed by this:** `apps/web/src/lib/agent-token.ts`'s
`mintAgentToken` still 400s "no active organization" for a brand-new signup with zero orgs, or
a multi-org user who lands on `/chat`/`/memory`/etc. directly (bookmark, teammate's link)
without going through `/org`'s picker first — only `/org` itself resolves the active-org state,
the other four pages' guard clauses are untouched.

**Not shipped, don't file as done:** (1) Two unused D1 databases (`stranded`,
`stranded-preview`, both zero tables) sit on the account from an earlier iteration — not
cleaned up. (2) Cloudflare Workers Builds auto-deploys `apps/agent` (and now `apps/web`) on
every push to `main` — left as-is; worth a conscious decision later, not reopened here.

**Day-2 status (Block 9):** shipped — real BYOK LLM wiring, a validated key-paste endpoint,
activation-funnel events, a landing page with email capture, and onboarding. §11.1's closed
"BYOK-only" decision is now actually enforced in code, not just policy: `apps/agent/src/
server.ts`'s `beforeTurn(ctx)` (async, fires fresh every turn — not `getModel()`, which is
sync) reads the team's `"anthropic"` vault credential and swaps in `createAnthropic({apiKey})
("claude-sonnet-5")` when present. When absent, the turn is handed a `MockLanguageModelV4`
stub (from `ai/test`, a real public export, not a private test-only path) that returns a fixed
"add a key" message with **zero model invocation of any kind** — confirmed directly against
production via `wrangler tail`: the no-key turn's trace shows a completed chat turn with no
outbound subrequest at all, not to Anthropic, not to Workers AI. This was a deliberate
correction mid-plan: a system-prompt instruction telling a model to "only reply with X" was
the first draft and was rejected before implementation — a small model can just ignore that
and answer anyway, which is exactly what §11.1 bans.

**Open decision #9 is not closed by this.** The new `"anthropic"` credential reuses the exact
same sprint-scoped single-Worker-secret AES-GCM vault the Sentry key already used — real
encryption at rest, but explicitly still "not shippable to a paying customer" per §8.8's own
words. The onboarding UI (`/onboarding`) discloses this directly to the user rather than
letting the stopgap pass as finished: "This is an early build — your key is encrypted at rest,
but on a stopgap scheme we haven't hardened yet."

**Also shipped, addressing gaps found during plan review, not left implicit:** the new
`POST /api/team/credential` (`apps/agent`) makes one cheap live-validation call to the
provider (Anthropic's models-list endpoint; a 1-issue Sentry lookup) before ever storing a
key, so a typo'd or dead key rejects at paste time with "that key didn't work" instead of
surfacing later as a broken chat turn. `getScheduledTasks()`'s `sentryTriageDigest` handler now
checks both credentials exist before calling `submitMessages` — a keyless team's activity log
no longer fills up with one refusal per day.

**Verified against production** (not just local `wrangler dev`): landing-page email capture →
row in `captured_email`; fresh signup → team creation fires the `signup` activation event →
redirect to `/onboarding`; a deliberately-bad Anthropic key rejected inline through the full
`web → agent → api.anthropic.com` chain; a keyless team's real chat turn gets the deterministic
stub reply with a confirmed-zero-outbound-call trace.

**One honest gap, next thing to close out:** I don't have a real Anthropic or Sentry API key
in this environment, so the full happy path (a working key actually answering, the tool-key
step, the "run it" step's `first_successful_run` event) is implemented and locally
sanity-checked (a fake-but-present key correctly routed to a real Anthropic call and got a
genuine "API key is invalid" response) but not confirmed with a real key. To close this out:
paste a real key through `/onboarding` yourself, or hand a throwaway test key to the agent
doing the work.

**Not shipped, don't file as done:** real rate limiting/CAPTCHA on the public email-capture
endpoint (a hidden honeypot field only); double opt-in or ESP integration for captured emails;
a manual trigger for the scheduled digest (onboarding's "run it" step reuses `/chat` instead);
removal of `/debug/credential` (kept as a still-useful escape hatch, comment updated to point
at the real endpoint). `TeamDO` is now read on every single turn (credential lookup) in
addition to every turn's activity write — §9b.4's queueing concern is closer, not further; no
action taken this block, flagged so it isn't rediscovered cold later.

**Follow-up, same sprint:** the "one honest gap" above turned into a broader correction — the
user asked "why are we stuck on Anthropic?" and, correctly, nothing in this KB says BYOK must
be Anthropic-specifically; §11.1/§14b.3 both say generic "bring your own model key." Hardcoding
to Anthropic was an unstated implementation default, not a requirement. Fixed: **BYOK is
provider-agnostic via two shapes (Anthropic native, OpenAI-compatible with configurable
baseURL). Model lists are fetched live from each provider, not hardcoded.** Credential storage
moved to one unified `"llm"` vault slot (`{provider, apiKey, model}`), replacing the old
per-provider `"anthropic"` row — a deliberate clean-break rename, no migration shim, since
nothing in production held a real key under the old name. OpenRouter specifically closes the
"no real key to test with" gap: frictionless free-tier signup, `:free`-suffixed models, capped
at 50 requests/day on a no-card key. Two things this can't self-close without a real key from
the user: the general happy-path confirmation, and the one test that actually matters — that a
free OpenRouter model genuinely calls `sentry_list_issues` when it should, not just replies.

**Correction (Aug 2026) — "configurable baseURL" above overclaimed at the time, then actually
shipped.** BYOK was, for a while, provider-agnostic across three named vendors only
(Anthropic, OpenAI, OpenRouter). Since corrected twice: **Groq added as a fourth named vendor**
(same OpenAI-compatible shape, its own hardcoded `baseURL`), and — the thing the paragraph
above said wasn't worth building — **a genuine `"custom"` provider now exists**: `LlmProvider`
in `apps/agent/src/server.ts` includes `"custom"`, whose `baseURL` comes from the credential
itself (`resolveCustomProviderConfig`), not a constant, exactly the "one more `LLM_PROVIDERS`
entry" shape predicted above. Reaches a customer's own LiteLLM gateway, vLLM, Azure endpoint,
or any other OpenAI-compatible server. **Two real bugs found and fixed in it, Aug 2026:** (1)
the `web` Worker's `GET /api/team/models` proxy read `provider` off the incoming request but
silently dropped `baseURL` when forwarding to the `agent` Worker — every custom-provider "Load
models" click failed with "a valid http(s) baseURL is required" regardless of what was typed,
confirmed via Workers Observability logs showing the forwarded request had no `baseURL` param
at all. (2) the validator's `normalizeBaseUrl` used `new URL(raw)` (which silently trims
whitespace per the URL spec) to validate, then returned the *untrimmed* original string — a
copy-pasted URL with stray leading/trailing whitespace passed validation but then poisoned
every subsequent `${baseURL}/models` call built from it.

---

## 14c. Scalability tiers — where every implementation actually stands (new, Aug 2026)

Job-validation (the original open decision #1 — "does anyone want this") is explicitly
deferred to the MVP-validation phase; see §13's updated status. Until that phase, the
standing rule for **every implementation from here forward, not just new ones**, is:

**Build for practicality and real scale, not just "works on my machine." Before writing
anything, check the Cloudflare Agents SDK docs (https://developers.cloudflare.com/agents/llms.txt's index into
`developers.cloudflare.com/agents/`) for the primitive that already exists. Do not reinvent
a wheel Cloudflare already shipped.**

Concretely: before starting any build-order item (§14), re-read the relevant SDK doc pages —
Durable Objects, Sessions/memory, MCP, WebSocket Hibernation, scheduling, Workflows/approvals
— and confirm the plan still matches the SDK's *current* documented shape, not a stale memory
of it from an earlier session. §15's "Do not build" table exists precisely because past
sessions checked and found the SDK already shipped the thing under consideration (loop engine,
retry logic, MCP wrapping, multi-agent orchestration). Treat "the SDK already does this" as
the default hypothesis to disprove, not the exception to discover by accident.

### The three tiers

- **Tier 0 — dev-only / stopgap.** Not team-scoped, not built yet, or an explicit placeholder
  this KB already flags elsewhere as "not shippable." Fine for one developer's own testing.
  Never point a second real team at it.
- **Tier 1 — multi-tenant correct.** Properly isolated per team (own Durable Object, own
  keys/rows), verified against a real tenant-isolation check. Would not leak or corrupt one
  team's data because another team exists on the platform. Missing the operational maturity —
  rotation, *enforced* (not just configured) limits, monitoring, clean offboarding — that make
  it safe to run unattended at real volume.
- **Tier 2 — production-grade.** Everything in Tier 1, plus the operational floor: limits that
  are enforced, not merely decided; rotatable secrets/keys; a monitoring or activity trail; a
  clean deletion/offboarding path. This is the bar before charging money for it.

### Current tier, by build-order item (§14)

| # | Item | Tier | Gap to next tier |
|---|---|---|---|
| 1 | Auth/team (better-auth + org plugin) | **1** | **Regression found and fixed in the repo, Aug 2026 — see the deploy caveat at the end of this cell.** Google sign-in (the only sign-in method) 500s on the real domain. Two stacked bugs, found live via Cloudflare dashboard error logs (`BetterAuthError: CLIENT_ID_AND_SECRET_REQUIRED`) and Google's own `redirect_uri_mismatch` page: (1) `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` were never pushed as secrets to the production `stranded-web` Worker (only ever lived in local `.dev.vars`) — **fixed**, `wrangler secret put ... --env production` run for both, confirmed live via `wrangler secret list`. (2) The real, load-bearing bug (**since fixed** — see the end of this cell): `apps/web/wrangler.jsonc`'s production `vars.BETTER_AUTH_URL` read `https://stranded-web.stranded.workers.dev`, but the product's actual public domain is `https://stranded.page` (confirmed live and serving this exact Worker via its `x-opennext: 1` response header — Cloudflare-dashboard-level custom domain routing, invisible to `wrangler.jsonc`) — and that's the only domain Google's OAuth client has registered as an authorized redirect URI (`stranded.page`, `www.stranded.page` — currently not resolving, a separate pre-existing gap — and `preview.stranded.page`; `workers.dev` was never registered at all). Two symptoms of the same mismatch: hitting `/api/auth/sign-in/social` via the `workers.dev` host produces a redirect URI Google rejects outright (`redirect_uri_mismatch`, since that host isn't registered); hitting it via the real `stranded.page` host 500s instead, because better-auth's own origin check rejects a request whose host doesn't match its configured `baseURL`. **Fix has since been applied in the repo** (verified Aug 31 2026): `apps/web/wrangler.jsonc`'s `env.production.vars.BETTER_AUTH_URL` now reads `https://stranded.page`. **Structure changed Sep 2026:** there is no `env.production` any more — production is the *top level* of the config and preview is `env.preview`, so this value now lives at `vars.BETTER_AUTH_URL` (§14a.5). Re-verified live Sep 2 2026: `stranded.page/api/auth/ok` returns 200 on the production Worker. **What is verifiable from the repo is the config, not the deploy** — production deploys are run by the user, not from here, so whether the running Worker has this value is not something this file can assert. Do not report auth as working without re-verifying `POST https://stranded.page/api/auth/sign-in/social` returns a real `accounts.google.com` URL, not a 500. (`www.stranded.page` not resolving remains a separate, pre-existing gap.) |
| 2 | Gateway / identity resolution (capability token) | **2** | — |
| 3 | Agent class on Think (DO + SQLite core) | **2** | — |
| 4 | `TeamSearchProvider` + soul + R2 skills | **2** | — |
| 4b | Plan-as-state (§9c.4) | **0** | Not implemented. Today's scheduled run (one Sentry API call) is short enough not to need it yet — nothing prevents context loss on a longer one |
| 5 | Web chat (WebSocket Hibernation) | **2** | — |
| 6 | Inbound MCP | **1** | 4 of 5 planned tools now (`get_task` shipped with §12; `create_task` deliberately still not built, §14 item 6/12's logs). better-auth's `mcp` plugin auto-consents, no user-facing consent screen — worth a second look before a real third-party client connects. **Multi-team fixed Aug 2026 (changelog item 18):** the endpoint required exactly one membership and 400'd otherwise, which the team switcher had quietly turned from an edge case into the normal one; now one endpoint per team (`/api/mcp/t/{slug}`), with `/api/mcp` resolving instead of refusing. The connect URL is also **surfaced in the app** (`/org`) for the first time — before that it appeared nowhere but a fake host in landing-page copy. Still tier 1: no consent screen, no per-client scoping (a token is accepted at every team path; the membership lookup, not the path, is the boundary), and DCR is open by spec with only a rate limit and a row ceiling in front of it. |
| 7 | Tool layer (bucket A + C) | **1** | **GitHub is bucket C, not B — corrected Aug 2026 (§8.2, §8.4a); we hold the registered OAuth app, no customer admin involved.** Bucket C's connect flow had never actually completed for any vendor — an unrelated identity-gate bug 401'd every vendor's OAuth callback silently (§8.4a). Fixed and verified end-to-end for GitHub (connect + proactive refresh, both against a real account); still only one vendor wired, still no monitoring beyond the activity log. **Found live in production, Aug 2026, fixed same day.** `propose_config`'s `tools` field was never validated against the real catalog (`TOOL_CATALOG_ENTRIES` — currently just `sentry`) — the confirm-time write path (`validateConfigPatch`, `agent-config.ts`) only checked "is this an array of strings," never membership. A model proposed a nonexistent tool id (`"bash"`) for a "watch for errors" request with no real bucket-A tool wired to match; the user confirmed it in good faith, it wrote clean to `agent_profile.tools`, and only at read time did `resolveTools()` (`agent-profile.ts:158-159`) silently filter the unknown id out — by design, so one bad id doesn't break the rest of the array, but with no error surfaced anywhere. Net effect: the agent ended up with an empty real tool set and no signal anything was wrong, so on every subsequent turn (scheduled or live chat) the model — having no actual tool to reach for a "check for errors" ask — hallucinated a plausible-sounding but entirely fictional capability instead (in the observed case, a `bash` tool grepping a "workspace" that doesn't exist; Stranded has no shell/filesystem access by design, §15). **Fixed**: `validateConfigPatch` now rejects any `profile.tools` or task-level `tools` override containing an id outside `TOOL_CATALOG_ENTRIES`, naming the bad id(s) and the real catalog in the same plain-error surface a bad schedule string already used (the confirm-card already renders `patchData.error` verbatim, no UI change needed). Deliberately did **not** touch `propose_config`'s own Zod schema or `execute()` — that tool is documented and tested as a pure echo (no validation, no write; see the module's own header comment and `propose-config.test.ts`), and constraining its input schema risked reproducing the exact "Tool call validation failed" hard-crash class fixed earlier the same day (a model-generated argument failing schema validation aborts the whole turn, before `execute` ever runs — different and much riskier than a normal in-`execute` thrown error, which the AI SDK turns into a recoverable tool-result the model can see and correct from). The one enforcement point is the same PATCH gate an invalid schedule already goes through — proven end-to-end (not just unit-level) via a `propose_config`-shaped payload run through `applyConfigPatch` in `tools/propose-config.test.ts`. **Second bug, found immediately after shipping the above, same day: the fix alone locked the affected team out of fixing its own agent.** `/agents/[name]`'s edit form (`apps/web`) seeded its tools checkboxes' state directly from the stored (already-poisoned) `tools` array, including the orphaned `"bash"` id — but the checkbox list only ever renders the real catalog, so there was no checkbox to uncheck it with. Every save re-submitted the untouched `"bash"` alongside real changes and now correctly bounced off the new server-side check, with no way out of the form itself. Fixed by filtering the loaded `tools` array down to ids present in the loaded `toolCatalog` before seeding checkbox state — an orphaned id silently drops off on load instead of round-tripping forever. **Lesson: a stricter server-side validator can turn a previously-silent bad row into a hard lockout wherever a client seeds its editable state from that same field without re-validating against the current catalog — check every writer of a newly-validated field, not just the validator itself.** **Final verdict on tool connectivity build (Aug 2026), same day as the KB corrections it also required (§8.7, §8.8): `PlatformDO` (platform secrets, admin-gated seed route), the reshaped `VendorAuth` catalog (`none`/`token`/`dcr`/`oauth-registered`), the unified `connectVendor()` function, custom (paste-a-URL) servers via a new `TeamDO.custom_mcp_servers` table, and per-agent `agent_profile.enabled_vendors` all shipped — `tsc --noEmit` and the full vitest suite (203 tests) clean on both `apps/agent` and `apps/web`. Live-verified against a real `wrangler dev` Durable Object, not just unit tests: the admin secret gate (401/401/200 across no-header/wrong-secret/correct-secret), the full GitHub oauth-registered connect producing a real, correctly-formed `accounts.github.com` URL, disconnect actually clearing both the live MCP connection and `enabled_vendors`, and all three custom-server validation rejections (catalog-id collision, private/link-local URL, non-`https://` URL). Still tier 1, not 2: production still has `GITHUB_OAUTH_CLIENT_SECRET` as a plain Worker secret (not yet cut over to `PlatformDO` the way §8.8's root-key migration was, and not yet deleted after cutover), still one vendor registered, still no per-agent *routing* for vendor connections (every connect/self-heal path is still hardcoded to `agent_default`, unchanged from before this pass) — see §8.7 for the honest scope limits. |
| 8 | Credential vault | **2** | Root key is a Secrets Store binding in both local dev and production (§8.8, open decision #9 now closed) — production cutover done 2026-08-20 |
| 9 | Token refresh for OAuth connections (bucket B/C) | **2** | Proactive refresh-on-wake shipped and unit-tested (obtained_at stamping, elapsed-fraction staleness, in-flight lock on TeamDO, broken-connection marking) — see §14's item 9 for the same-day correction to a per-agent, flat-window first pass. Now verified against a real live GitHub OAuth connection after fixing the callback-routing bug that had silently blocked every connect attempt (§8.4a) — a forced refresh produced a real new token from GitHub's servers |
| 10 | One bucket-A tool (now IMAP) | **1** | **Corrected Aug 2026 (§13a) — Sentry is no longer a bucket-A tool.** It moved to the generic "paste an MCP server URL" path (§8.4); bucket A now holds only IMAP (§8.2b). Dropped from Tier 2 to Tier 1: with the seeded digest task gone, IMAP isn't attached to any job by default, and its live-mailbox check is still manual, not automated |
| 11 | Loop policy | **1** | Values decided, wrangler `limits` live, and `stopWhen` now enforces a 100k-token and 5-minute wall-clock ceiling per turn (checked between AI SDK steps). Known gap, written down not glossed over: a single tool call that hangs sails past the wall-clock cap since it's only evaluated between steps, and `cpu_ms` doesn't catch network wait either |
| 12 | Approval path | **1** | `run_agent` is the only gated action today (§14 item 12) — no other tool needs it yet. Multi-agent fan-out on the Approvals list shipped (Aug 2026, onboarding redesign) — `agentNamesForFanout()` replaces the old `agent_default` hardcoding on both `/api/team/approvals` and `/api/team/activity`; see item 19 below. Remaining gap: no notification on a new pending approval (additive later, single choke point already exists) |
| 12b | Memory write path (four rules) | **1** | Rules 1, 3, 4 shipped (rule 4: decay by use, `knowledge-decay.ts`, 2026-08-25); rule 2 (near-match dedupe) still deferred — waits on Cloudflare Agent Memory (§9a.6) |
| 13 | Scheduling (DO alarms) | **2** | — |
| 14 | Activity log | **2** | `TeamDO.onStart()` schedules a daily `pruneActivityLog` cron per team, retention configurable via `team_settings.retention_days` (**default 7** — this cell said 90 until Aug 31 2026; `team.ts` has said 7 since the table was created, and the code is right) — no billing UI writes a non-default value yet, but every team has a real ceiling today. **Filterable + paginated (Aug 2026, §9d.1):** `listActivity` takes kind/status/agent/actor/search/date-range filters with real keyset pagination (`activity-log.ts`, unit-tested against real SQLite); `getActivityFacets()` feeds the UI's filter dropdowns and surfaces `retention_days` so a date filter past the window doesn't look broken. New `kind: "config"` logs agent instructions/tools/tasks/rename edits (`agent-config.ts`'s `diffProfile`/`diffTasks`), attributed to the real actor, only when something actually changed. |
| 14b | Housekeeping + `destroy()` | **1** | Built and verified end-to-end (real signup → team → offboard) via the `/org` "Danger zone" (owner-only, type-team-name-to-confirm). **Order corrected, Aug 2026 (§13a):** the sequence documented here previously — archive-to-R2 → D1 org delete → agent-side `destroy()` — was itself the bug. `organization` cascades to `member` on delete, so a stuck `destroy()` (a real, observed case — see §14 item 19's own housekeeping notes) left the team's D1 row gone while its agent DOs were still live and undestroyed; the error message's own advice ("the team was left intact, retry") was false, since the owner's session could no longer resolve membership for an org D1 had already forgotten. **Now: archive → agent-side `destroy()` → D1 org delete**, so a failed destroy leaves D1 (and the owner's ability to retry through the normal UI) untouched — the actual point of the archive/destroy split. Gap to Tier 2 unchanged: no durable audit record that team X was offboarded by user Y (the archive itself has no index/catalog — recovering one means knowing the R2 key), and the R2 skills prefix delete is a stub since skills don't exist yet |
| 15 | Basic UI | **2** | Every route restyled (§14d) including Approvals and the offboarding "Danger zone" — no more unstyled/missing pages |
| 16 | Billing | **0** | Not started |
| 17 | Metering | **0** | Not started |
| 18 | Observability config | **2** | Already wired in `wrangler.jsonc` — traces on, `storeMessages`/`storeTools` correctly left off |
| 19 | Multi-agent per team (agent registry) | **1** | **New, Aug 2026 (onboarding redesign, 9-task plan + final review, all merged to `main`).** A team is no longer hardcoded to exactly one agent: `team_agents` (index on `TeamDO`) plus per-agent `agent_profile`/`agent_tasks` (on each agent's own `StrandedAgent` DO) make instructions/tools/schedule/tasks stored and chat-editable (`propose_config` tool, gated off scheduled/approved runs — see §16 note below) or form-editable (`/agents`, `/agents/[name]`). Creation is slug-named, plan-capped (`maxAgents` JWT claim); destroy is a strict 4-step sequence (mark → archive to R2 → destroy DO → remove from registry, never proceeding past a failed step) — **live-verified against a real `wrangler dev` Durable Object, not just unit tests**: created 3 extra agents, deleted one directly, ran team offboarding, then re-touched all 4 DO ids (recreating the 3 non-primary ones under their now-freed identical slugs, which necessarily addresses the same DO id) and confirmed every one came back pristine — no leftover config, proving genuine storage wipe, not just a registry-row removal. Gap to Tier 2: legacy (pre-this-feature) teams' primary agent isn't in the registry until they touch a route that backfills it (`agentsWithPrimaryFallback`/`ensurePrimaryAgentRegistered` paper over this everywhere it matters, but there's no proactive migration); no monitoring beyond the activity log. **Per-agent chat routing shipped (Aug 2026) — see open decision #19, closed.** `/chat?agent=:name` now opens a real, validated WebSocket against any agent the team owns, not just the primary. **No-silent-creation fixes, Aug 2026 (§13a):** a background approval-count poll and an auto-connecting chat page were both found silently materializing `agent_default` (via `getAgentByName`'s lazy-creation semantics, §9b.1) on a page load or sign-in, before onboarding ever ran — both fixed to never address an agent DO by name until a real registry row says it exists. `/agents/:name` now states explicitly, for the primary agent, that it can't be archived on its own (routing constraint unchanged, just no longer an unexplained missing button). |

**Re-derive this table by reading the code, not by trusting it verbatim next session.** It's a
snapshot — this KB has gone stale against the code before (§14's own inbound-MCP correction is
an example) and will again.

---

## 14c.1. Left out on purpose — the standing verdict list (new, Aug 31 2026)

Written down because it kept being re-derived. Each of these was **found, judged, and left**
during the Aug 2026 audit passes (changelog items 16–18). The verdict matters more than the
finding: a later session that re-discovers one of these should read the reasoning and either
accept it or overturn it deliberately — not "fix" it as if it were an oversight.

**The rule these mostly share:** *shipping the enforcement half of a feature before the
feature exists makes the product worse, not safer.*

| Left out | Verdict | What would change it |
|---|---|---|
| **Plan caps unenforced** — `resolveMaxAgents()` (agent-token.ts) returns the `scale` ceiling for every team, so the `maxAgents` JWT claim binds nobody | **Correct as-is.** `organization` has no plan-tier column and there is no way for a team to *be* on a paid plan, so enforcing §11a.1's free-tier ceiling of 1 would cap **every team in existence**, not just free ones. The mechanism is built and wired; only the lookup is stubbed, and that is the right half to leave until last | A plan-tier column and a billing path. Then it is a one-line change inside `resolveMaxAgents`, by design |
| **Legal entity name and governing law** are literal `[bracketed placeholders]` in `legal-config.ts`, rendered on /terms and /privacy | **Blocked on facts nobody in the repo has.** Not a coding task — inventing a legal entity or a jurisdiction is worse than an obviously-unfilled placeholder, which at least reads as unfinished. Both live email addresses beside them are real | The user supplying the registered entity name and jurisdiction. One file, two strings |
| **Invite emails are `console.log` only** (auth.ts's `sendInvitationEmail`) | **Covered, not blocking.** /org's copy-link button (changelog item 13) is a real delivery path a human can use today. Real mail needs an ESP decision that has not been made | Choosing an ESP. Until then the copy button is the product |
| **R2 skills-prefix delete is an empty stub** in offboard/route.ts | **Correctly empty.** There is no skills feature, no R2 skills binding, and therefore nothing to delete. The stub sits in its right place in the offboarding sequence so it is impossible to miss when skills ship | Skills shipping |
| **The approvals badge fans out to every agent DO, every 60s, per open tab** | **Checked the arithmetic instead of refactoring.** Visibility-gated, owner/admin-only, and bounded by agents-per-team — a few thousand DO reads a day at realistic team sizes. A denormalized counter on `TeamDO` would remove the fan-out and introduce drift between the counter and the truth, which is a worse bug than the one being fixed | Agents-per-team growing, or a second team-wide poll appearing beside this one. Then it is a `TeamDO` counter, recomputed on write |
| **better-auth's built-in rate limiter is off** (`rateLimit: { enabled: false }`), and there is **no blanket limiter on `/api/auth/*`** | **Deliberate, twice over.** The built-in limiter is off for the documented KV-TTL reason (§14a.3 trap 2 — some endpoints pass a TTL under KV's 60s minimum and the write fails silently). A blanket Workers-binding limiter in front of the OAuth callback is how you break sign-in for everyone behind one shared office IP, and sign-in is Google-only, so there is no password to brute-force. The one route that genuinely needed it — unauthenticated DCR — got a targeted limiter instead (changelog item 18) | A specific abused endpoint, limited specifically. Never a blanket rule over the whole auth surface |
| **Think Actions' `authorizeTurn`/`authorizeAction`/`permissions` and its built-in durable-pause approvals are not used**; `RunAgentApprovalWorkflow` is hand-rolled | **Not rewritten during a security pass**, on purpose — it ships, it is live-verified, and replacing a working approval path mid-audit is how audits cause outages | The **second** gated action (open decision #14). Per-action `permissions` puts the check next to the capability instead of on every route that must remember one — which is the exact failure mode of both holes found in item 17 |
| **Readonly WebSocket connections** (`shouldConnectionBeReadonly`, Agents SDK 0.20.1) are not used, though they would suit a member's chat socket | **Noted, not built.** No current bug depends on it | A member-visible chat surface that must not write |
| **Inbound MCP has no consent screen and no per-client scoping** — better-auth's mcp plugin auto-consents, and a token is accepted at every team path | **Accepted for now** (changelog item 18): the membership lookup, not the path, is the boundary, so the missing scoping costs nothing today | A real third-party MCP client connecting — i.e. anyone but the team's own terminal |
| **`create_task` (the 5th planned MCP tool) is not built** | Long-standing deliberate cut, §14 item 6/12 | — |
| **Agent-to-agent (letting a team's agents call each other)** — asked for directly, Aug 31 2026 | **Not built; it reopens a closed §15 row.** "Multi-agent orchestration (parent/sub-agent trees) in Phase 1" is already declined there — *shipped by the SDK but declined, multiplies the largest variable cost and widens the empty canvas §13 exists to narrow.* Nothing about that reasoning changed: one agent calling another means one prompt paying for two, with no ceiling on the recursion, and it is the single fastest way to a surprise bill. **Surfaced rather than silently built or silently refused** — it is the user's product and the user's call to reopen | An explicit decision to reopen §15's row, with a hop limit and a per-turn cost ceiling designed *first*. Think ships the primitive, so the build is small; the guardrails are the real work |
| **Skills have no UI** — `R2SkillProvider` is wired into `configureSession` on the `skills` block with a per-team prefix, and `load_context` is live, but the only way to put a runbook in R2 is the `/debug/skill` route | **Half-shipped on purpose, and the missing half is a UI, not a mechanism.** The retrieval path is real and already appears in the prompt-footprint panel; what's missing is a page for writing them. Note this contradicts §14c.1's older "there is no skills feature" line on the offboarding-stub row, which predates the wiring | A page to author and list a team's runbooks. Then the offboard stub above becomes real deletion code |
| **"Proactive background hibernation"** — asked for by that name, Aug 31 2026 | **Already the architecture, under two different names.** WebSocket Hibernation has been on since the first chat line (§14b block 5), and §9c.3's start-job → persist-id → hibernate → wake-on-result idiom is the standing rule for long work. The one genuinely new piece of proactive background work added since is the retention sweep's `scheduleEvery` alarm — and building *that* surfaced the real constraint nobody had written down: **waking an agent DO is not free here**, because `configureSession` re-establishes vendor MCP connections and refreshes OAuth tokens on every wake. Any future background alarm has to be armed only when it is actually needed, never blanket-scheduled across every agent | A concrete background job that isn't a scheduled task. The alarm-arming pattern in `syncRetentionSweep()` is the template |

---

## 14d. Visual design system — decided (new, Aug 2026)

**Closed.** "Modern-Brutalist" is the one visual system for the entire product — landing,
auth, onboarding, and the authenticated app shell alike. It was ported pixel-for-pixel from
`strandedx`, an earlier project of the founder's, and verified in a real Next.js build
(`apps/web`) via Playwright screenshots at desktop and mobile widths before being written
down here. **Do not design a second visual language for a later page "because it's a
dashboard, not a landing page."** One system, everywhere.

An earlier direction this session — a "salvage/marooned-crew" scrapbook aesthetic (torn
paper, corkboard, twine, hand-lettering) — was fully built, screenshotted, and then
discarded in favor of this one. Its components (`stamp.tsx`, `paper-card.tsx`, the
Rye/Special-Elite/Kalam font trio) are deleted. If you find yourself reaching for that
vocabulary again, stop — it was a deliberate rejection, not an oversight.

### Tokens (`apps/web/src/app/globals.css`)

- **Color** — OKLCH-based shadcn-style CSS variables (`--background`, `--foreground`,
  `--primary`, `--muted`, `--border`, etc.). Page background is a
  flat `#f4f4f4`, not pure white. Text is near-black (`oklch(0.147 0.004 49.25)`), never a
  muted mid-tone directly on a muted background — that combination already failed a
  legibility pass once this session (see the "salvage" postmortem below) and is not worth
  re-litigating on a different palette.
- **Radius is near zero, everywhere** — `2px`/`3px`/`4px`/`6px`/`8px` for
  `--radius-xs/sm/md/lg/xl`. It was a flat `0px` until Sep 2026; the owner asked for the
  edge taken off because the product read as cold, and a 3px corner still reads as sharp at
  arm's length. This is the *one* number in this section that moved, and it moved by three
  pixels. **Do not take it past ~8px** — a 14px-corner version of this system was built and
  rejected on sight (below). Sharp corners remain the most load-bearing "brutalist" tell;
  do not let a component library's rounded default slip through unstyled either.
- **Type** — `next/font/google`: **Geist** (`--font-geist-sans`), **Geist Mono**
  (`--font-geist-mono`), **Lato** (`--font-lato`, weights 100–900 incl. italic). Body copy
  and headings run on Lato/sans; labels, nav, buttons, and captions run on Geist Mono,
  always `uppercase` with wide `tracking-widest`/`tracking-[0.2em]` letter-spacing. Giant
  hero type mixes `font-thin` with `font-normal italic` line-by-line for rhythm — never set
  a whole headline at one uniform weight.
- **The signature hard shadow** — `.card-hover-effect` in `globals.css`: a 3px black border
  plus a `4px 4px 0px black` offset shadow that grows to `8px 8px` and lifts
  `translate(-4px,-4px)` on hover. This is the brutalist equivalent of what `shadow-plank`
  was for the discarded salvage system — reach for it any time a card needs to read as
  "physically stacked on the page."

### Both themes, every page (Sep 2026)

"Light mode only for now" above is spent: the system runs light **and** dark, light is the
default (27 Sep 2026; dark was 21-27 Sep), and every page carries a toggle. `ThemeScript` in the root layout puts `.dark` on
`<html>` before first paint (no flash), `ThemeToggle` is the sidebar's labelled switch and
`ThemeToggleIcon` the bare-icon one for the shells that have no sidebar — Navbar (landing,
/contact, /terms, /privacy), AuthShell (login, signup, accept-invite, org/new) and the
feedback board.

The landing page used to opt out of all this, hardcoding `bg-white` / `text-black` /
`bg-black` because it was "always light." Four named surfaces replace those literals, and
they are the vocabulary for any new marketing-side page:

| token | what it is | light | dark |
|---|---|---|---|
| `--ink` | type and rules drawn on the page | `#000` | `oklch(0.87 …)` |
| `--paper` | a card lifted off the page canvas | `#fff` | `oklch(0.2 …)` |
| `--band` / `--band-foreground` | a full-bleed inverted section, and the chips that borrow its inversion | `#000` / `#fff` | `oklch(0.27 …)` / `oklch(0.87 …)` |
| `--brut-shadow` | the hard offset shadow | `#000` | `oklch(0.42 …)` |

Two of those deliberately do **not** invert 1:1, and both are the same lesson at different
sizes. A *button* or a chip can flip to near-white and read as crisp — that is what
`--ink` / `--paper` are for. A *full-bleed band* cannot: at that size `oklch(0.87)` is a
wall of light, so `--band` rises above the page canvas instead of inverting off it. Nor can
an 8-10px offset shadow, which becomes a strip of light down two edges of every card rather
than a shadow — hence `--brut-shadow`, a mid grey. `.card-hover-effect` solves the same
problem its own way (3px, and the dimmed `--foreground`); it was tuned before this and is
left alone.

`Navbar`'s `mix-blend-difference` layer is the one place literal `white`/`black` is still
correct — it paints the inverse of whatever scrolls behind it, so it is theme-correct by
construction and a token would break it.

Not covered: `apps/admin`, which is a standalone static HTML file with its own light-only
palette and no access to these tokens.

### The legibility and separation pass (Sep 2026) — and the rewrite that was rejected

The owner's report: dark mode was "really unreadable", elements were "really hard to
differentiate", and the whole thing looked "boring and unwelcoming due to its sharp
corners". The first attempt at that answered the last complaint and ignored the first two:
it introduced a violet brand hue, made `--primary` a coloured fill, took radius to 14px,
replaced the hard offset shadow with blurred elevation, gave each of the eight sidebar
destinations its own colour, and shifted every neutral to a violet cast. It was rejected
mid-build — **"you changed the whole theme, now it looks like generic AI slop"** — and the
follow-up was explicit: *very few colours, and the elements should look distinct.*

That is written down because the mistake is an easy one to repeat: the three complaints
sound like a request for a new visual language and are in fact three fixable defects inside
this one.

**1. Dark mode was hard to read, and it was a number, not a style.**
`--muted-foreground` was `oklch(0.64)` against a `#0a0a0a` page while most of the app's
secondary copy is 10–11px mono, and `--foreground` was dimmed to `0.87` on top of that. The
dimming came from a true observation — a near-black page cannot absorb the same near-white a
near-white page absorbs black — but that is about *full-bleed slabs*, not about body copy.
Foreground is `0.92` and muted-foreground `0.75` now; the dimming stays where it belongs, on
`--band`, `--brut-shadow` and the borders. All 10px type in the product went to 11px in the
same pass.

**2. Nothing could be told apart, because the dark theme had two surface values.**
A card, a list row, an inset well and an input were the same grey rectangle and a border did
all the work — a border that was itself a near-white at 55% opacity, so it glowed rather than
separated. Now there are four surfaces (`--page-bg` < `--sunken` < `--card` < `--elevated`)
and two border tokens: `--border` (quiet, separates things inside a card) and
`--border-strong` (the heavy structural rule that is part of the look). Fields sit on
`--sunken`, a step *below* the card containing them, which is what makes a field read as
something you type into.

**3. Nothing was colour-coded, so scanning a page meant reading it.** The fix is four hues
in the entire product, and the discipline is that none of them is decorative:

| token | what it may mean |
|---|---|
| `--accent` (the existing rose, unchanged) | the one thing on a screen worth a colour — a pending-approval count, a link that has to look like a link |
| `--ok` / `--warn` / `--err` | status, and only status. Each is a triple: the text colour, a `-soft` tint and a `-line` border |

`--info` is an **alias of `--accent`**, not a fifth hue: a handful of call sites want
"informational, not a problem", and inventing a blue for them would put another colour on
the page carrying no new meaning.

**The sidebar gets icons, not colours.** Eight destinations previously distinguishable only
by reading eight lines of identical uppercase mono now carry a `lucide` glyph each. The
rejected version gave each of them a hue instead; a nav palette is where "add some colour"
turns into a toy fastest. The active row still inverts to the solid slab.

**What did not change, and must not:** the neutral OKLCH palette and its hues, `--primary`
as the inverted near-black/near-white slab (a coloured primary button was the single most
"generic" thing about the rejected pass), the hard offset shadow, the mono-uppercase label
convention, and the landing page — whose tokens are byte-identical in light mode.

**One real bug was found by the same pass.** `h1`–`h6` carried an unlayered
`font-family: var(--font-sans)` rule. Unlayered CSS beats *every* layered rule and Tailwind
puts its utilities in `@layer utilities`, so that selector silently overrode `font-mono` and
`tracking-*` on every heading in the app — which is why `SectionHeader`'s mono uppercase
labels had been rendering as tight sans. It is in `@layer base` now.

### Signature interaction patterns (reference implementations live in
`apps/web/src/components/landing/`)

- **`mix-blend-difference` fixed nav** (`Navbar.tsx`) — the desktop nav sits in a
  `position: fixed` layer with `mix-blend-difference` and white text; it auto-inverts to
  read correctly over both light and dark page regions without any scroll-tracking JS. The
  logo sits in its own layer *outside* the blend so it never inverts.
  `text-shadow`-stacked white/black outlines keep the wordmark legible mid-blend.
- **Scroll-driven card deck** (`FeaturesSection.tsx`) — `motion/react`'s `useScroll` +
  `useTransform` drive a sticky, full-height stack of cards that slide up, scale down, and
  blur out as the next one arrives, keyed off scroll progress through a tall
  (`features.length * 70vh`) container. This is the most expensive pattern to rebuild from
  memory — read the existing file before reimplementing it elsewhere.
- **`Reveal` / `GeometricBg`** (`HarmonyComponents.tsx`) — a small `IntersectionObserver`
  fade-up-on-scroll wrapper, and three concentric `animate-ripple` rings behind hero
  content. Reused as-is anywhere a section needs a scroll-triggered entrance or ambient
  motion without a new dependency.
- **Package choice: `motion` (imported as `motion/react`), not `framer-motion`.** Same API
  surface (`useScroll`, `useTransform`, `motion.div`), already the installed dependency —
  do not add `framer-motion` alongside it.
- Supporting libs: `lucide-react` (icons — `Triangle`/`Square`/`Circle` as the recurring
  geometric motif), `class-variance-authority` + `clsx` + `tailwind-merge` (the `cn()`
  helper in `src/lib/utils.ts` and the `Button`/`LinkButton` variant system in
  `src/components/ui/button.tsx`).

### What this means for every page still unstyled

Auth (`/login`, `/signup`), `/onboarding`, `/accept-invite`, `/org`, `/org/new`, and the
authenticated shell (`/agents`, `/chat`, `/memory`, `/activity`, `/approvals`) are plain,
unstyled HTML today. They inherit this system wholesale when built — same tokens, same
`Button`/`LinkButton`, same sharp-corner/hard-shadow language, same mono-uppercase label
convention. None of them need a bespoke visual identity; a dashboard page earns the same
`card-hover-effect` a landing-page card gets.

---

## 15. Do not build

| Thing | Why |
|---|---|
| Any payout to a third party | Caused two pivots. Never revisit |
| Marketplace of user-built agents | Reintroduces payouts immediately |
| Prepaid credits or wallet | Reintroduces the RBI PPI question |
| Markup on inference / reselling Workers AI | Cents of profit for a variable cost line. §11 |
| ~~A user-configurable BYOK base URL (arbitrary OpenAI-compatible gateway)~~ | **Built anyway, Aug 2026 — no longer a "do not build" row.** Shipped as the `"custom"` LLM provider (§14 Block 9 follow-up); two real bugs found and fixed in it the same month, see that section |
| Per-seat pricing | Taxes shared memory, the one thing we sell |
| **Letting a vendor's per-unit meter sit under a flat rate we publish** | **§4.2. Nearly caught us out on 48 hours' notice** |
| **Any tool-aggregation vendor, as a dependency or a BYO option** | **Removed entirely in v7.8, not economically useful. §8** |
| **Supermemory, or any external memory vendor** | **Memory is the thing that accumulates. §9a.1** |
| **Vector/semantic memory in Phase 1** | **Cloudflare's own agent team chose FTS5. §9a.2** |
| **"We make the Agents SDK easy to set up" as positioning** | **§3.3** |
| **"Connect your AI to your tools" as positioning** | **A tool-aggregator's sentence. §8.6** |
| **Wrapping our own tools in MCP to call them ourselves** | **§6** |
| **Cron Triggers for per-customer scheduling** | **250/account ceiling. §11a.13** |
| **Our own loop engine, retry logic, approval framework or schedule multiplexer** | **All shipped in the SDK. Configure, do not construct** |
| **Holding a Durable Object open while waiting on a long external job** | **§9c.3, ~100× cost difference — includes IMAP IDLE. Connect on `this.schedule()`, fetch, disconnect. §8.2b** |
| **Multi-agent orchestration (parent/sub-agent trees) in Phase 1** | **Shipped by the SDK but declined — multiplies the largest variable cost and widens the empty canvas §13 exists to narrow. §10a** |
| **A knowledge graph or entity extraction in the memory write path** | **Four rules beat a graph at 300 facts. §9a.6** |
| **Letting the model write freely into team memory** | **§9a.6** |
| **Agentic payments (x402 / MPP), in any direction** | **Fastest route back to the money-movement questions that caused two pivots** |
| **`storeMessages` / `storeTools` on by default** | **Third-party PII in our traces. §9d.3** |
| **Deriving the trace agent name from a team, user or request ID** | **§9d.2** |
| **Our own internal observability console** | **§9d.1** |
| **Refreshing the system prompt mid-turn** | **Breaks the customer's prefix cache. §9a.3b** |
| **Mistaking "multiplayer" for "team"** | **§4.4** |
| **Anything positioned on a feature Cloudflare ships** | **§4.3** |
| **All tenants' bulk data in one D1** | **Per-database size cap. Use DO SQLite. §9b.3** |
| **Copying credentials into each agent's DO** | **Vault is per-team. §9b.3** |
| **One Worker per customer** | **500 Workers/account, drags in Workers for Platforms at $25/mo** |
| **Our own auth, session handling, invitations or RBAC tables** | **New v7.7. better-auth's organization plugin ships all of it with migrations. §14a.3** |
| **Agent Durable Objects inside the Next.js Worker** | **New v7.7. Breaks OpenNext local dev, shares a 10 MiB bundle cap, and Next.js has no WebSocket server anyway. Two Workers. §14a.2** |
| **R2 as a database** | **New v7.7. It holds skill documents and archives. Structured state goes in DO SQLite. §14a.1** |
| **better-auth's `teams` sub-feature** | **New v7.7. Their "organization" is our "team". Enabling both guarantees a naming disaster. §14a.3** |
| Cross-team agent-to-agent | No shared authority, no accountability |
| Full sandbox / arbitrary user code | Loses to Val Town, Modal, Cloudflare |
| Visual canvas as our identity | Walks into Zapier and n8n's fight |
| Chat agents someone has to watch | Background persistence is the point |
| Postpaid billing | A retry loop becomes an unpaid invoice |
| ~~Our own public OAuth apps in Phase 1~~ | **Reversed, Aug 2026 — we now register these deliberately (bucket C, self-service vendors), starting with GitHub. §8.2, §8.2c, §8.4a. What this row still correctly rules out: registering against Google's sensitive scopes or the directory-listed vendors (Slack App Directory, Atlassian, HubSpot) without a paying customer in front of us — those stay bucket B, §8.2** |
| **Hand-written tool schemas for any vendor with an official MCP server** | **MCP-only is the decision, email excepted. §8.1, §8.5** |
| Embedding n8n's community edition | Its licence bars reselling a competing service |
| "Edge/data locality" as a selling point | Unsupportable. §3.2 |
| Describing ourselves by integration count | A tool-aggregator's fight, and we would lose it |
| Any third-party SDK spread through the codebase | Wrap it or inherit their roadmap |
| A general authorization-request framework | Not needed to validate the loop |
| Pricing off credit-subsidised cost | The credits expire; the prices will not |
| "Paste your Stripe secret key" in the setup UI | Show webhooks and read-scoped tokens instead |

---

## 16. Security note — agents read hostile text

We have seen live examples of vendor marketing pages containing text addressed directly to
AI agents — instructions telling a visiting agent where to sign up or what to do next.
Harmless as marketing. It is prompt injection in the wild, and it is not rare.

Our agents will read pages, issues, emails and diffs written by people who are not our
users. **Instructions found inside fetched content are data, never commands.** Design the
tool layer accordingly, and never let fetched text widen what an agent is permitted to do.

We hold the credentials ourselves (§8.8). A prompt injection that widens tool permissions
reaches a vault we own.

**A related but distinct failure, live-caught (Aug 2026): unverified search results presented
as verified identity.** A user connected a custom GitHub MCP server with their own token, then
asked "is this my account" — the agent ran a plain name/keyword search instead of the vendor's
own authenticated "who am I" call, and presented a different real person's public profile as
"your account." Nothing leaked (the token only ever reached the vendor's own API) — this is a
grounding failure, not an injection: the model asserted a search hit as fact with no actual
identity verification behind it. Fixed with a new always-on `guardrails` context block
(`apps/agent/src/server.ts`, separate from the per-agent `instructions` block a team can edit
or clear) instructing every agent to prefer an authenticated identity call over a name/keyword
search before asserting something is the user's own account, repo, or identity.

**Same day, same failure shape, different question: self-described tool capabilities.** Asked
"what can you do with GitHub," the same session's agent answered correctly once (read-only:
issues/PRs/commits, no write) and then, a few turns later with no new tool connected in
between, claimed the opposite — full write access, "create issues, PRs, branches... manage
projects." Not a permissions bug (nothing was actually written) — a generic, ungrounded
vendor-capability description overriding its own earlier, correctly tool-list-grounded answer.
Folded into the same `guardrails` block (now `AGENT_GUARDRAILS`, not `IDENTITY_GUARDRAIL` —
the constant's name generalized along with its content): answer a "what can you do" question
only from the connected tool's actual, currently available tool list, never from general
vendor-API knowledge, and don't silently contradict a narrower/more accurate answer already
given earlier in the same conversation.

---

## 17. Open decisions

| # | Decision | Status |
|---|---|---|
| 1 | The first job / prebuilt agent (§13) | **Reopened (Aug 2026) — the whole strategy, not just the candidate. `sentryTriageDigest`'s seeded task is gone; nothing replaces it as a *seeded* default. Onboarding narrows the door via a chat conversation instead (§13a). Whether a single prebuilt job is still worth building at all, and if so which, is genuinely open again — no candidate is currently settled.** |
| 2 | ~~Name and domain~~ | **CLOSED, Aug 2026. Stranded, on `stranded.page`** — bought, live, serving the `stranded-web` Worker (custom domain routed at the dashboard, invisible to `wrangler.jsonc`), holding the Google OAuth client's registered redirect URIs and the Cloudflare Email Routing addresses (`support@`/`contact@`, forwarding to `strandedagent@gmail.com`). It had been decided in fact for some time and left open on paper; the cost of that was a landing page still shipping `mcp.stranded.example` as its one concrete call to action (changelog item 18). `www.stranded.page` still does not resolve — a real gap, but a DNS record, not a decision. |
| 3 | ~~Which one API-key tool ships first~~ | **CLOSED (Aug 2026), then corrected same month.** Originally closed on Sentry, wired as the daily-digest candidate for #1 (§13) and live-verified with a real key — **that candidate no longer exists (§13a); Sentry moved off bucket-A entirely, onto the same "paste an MCP server URL" path every MCP-serving vendor without a registered platform app uses (§8.4).** **Bucket A is IMAP-only now** (§8.2b) — unit-tested end-to-end, still needs one manual live check against a real mailbox before calling it Tier 2, and still isn't attached to any job (no seeded task exists to attach it to). The original closing rationale — that bucket C shipping (§8.2c) overtook the underlying "which bucket-A tool" question — still stands; this entry is corrected only on which vendor bucket A itself currently contains. |
| 4 | ~~Subscription price points~~ | **CLOSED — Free / Pro $29 unlimited runs / Scale $99** |
| 5 | ~~Loop policy defaults — max steps, token ceiling, retry count, DO wall-clock ceiling, `keepAlive` policy~~ | **Token ceiling and DO wall-clock ceiling now enforced (Aug 2026); the rest still deferred.** `maxSteps`: Think's own default (10/turn), unchanged — real usage still sits at ~2 steps. Retry: 3 attempts (already set on `sentryTriageDigest`). **Token ceiling (100K/turn) and DO wall-clock ceiling (5 min/run) are now real, via `StrandedAgent.beforeTurn` returning `TurnConfig.stopWhen` — the AI SDK's own layered-stop-condition mechanism (confirmed against `@cloudflare/think`'s and `ai`'s types, not hand-rolled), not Think's `maxSteps` being overridden.** `startedAt` for the wall-clock check is a closure local to `beforeTurn`, deliberately not an instance field — this codebase has been bitten twice already by plain fields not surviving a DO hibernation gap (`currentUserId`, Block 10; flagged again on `currentTaskId` during the approval-path review), and a closure captured per-turn has no such question to answer. **Known limitation, not glossed over**: `stopWhen` only fires *between* AI SDK steps, so a single tool call that hangs for twenty minutes sails past the wall-clock cap — `limits.cpu_ms` doesn't catch it either since network wait isn't CPU time. Still a rounding error at today's ≈$0.0056/hour DO wall-clock rate, but worth having on record. **Halt-and-notify message not wired**: `ChatResponseResult` doesn't expose which condition ended a turn (checked directly against Think's types, not assumed), so the activity log can't yet distinguish "hit a cap" from "finished normally" — logged as a real follow-up gap rather than claimed as done. `keepAlive` policy and wrangler `limits.subrequests`/`limits.cpu_ms` remain deferred, unchanged from before.** |
| 6 | Trial inference allowance | **Conditionally reopened — §11.1** |
| 7 | ToS and liability position on agent actions | Open. Before first paid account |
| 8 | `sentryTriageDigest` end-to-end with real memory attribution | **Run 2026-08-25 — FAILED, now the priority.** Real Sentry token, real seeded fact, `wrangler tail` on a `console.log` inside `TeamSearchProvider.search()`, `runTaskNow()` firing the actual scheduled prompt: `search_context` was never called during the digest run, despite the prompt explicitly instructing it. Direct RPC search works fine, so this isn't a data/scoping bug — it's the model not following the instruction. Root cause not yet diagnosed. Full writeup in §13. Also surfaced concrete cost of §9a.6's already-known rule-2 dedupe gap: one fact now stored as 7 near-duplicate entries |
| 8 | ~~Tool calls per run~~ | **CLOSED as a pricing input** |
| 9 | ~~Credential encryption scheme and accepted key types~~ | **CLOSED (2026-08-20).** Per-team envelope encryption (§8.8) closed the old "one flat key for every team" gap; the root key itself is now a Cloudflare Secrets Store binding in both local dev and production. Production had actually been running with **no valid `CREDENTIAL_KEY` binding at all** for four commits — `wrangler.jsonc` pointed it at `stranded-local`, a store id that only ever existed locally, so every deploy since it landed had been failing outright at `wrangler deploy` (`store ... not found`, code 10182), not silently degrading. Confirmed with the user that nothing had been saved through the vault in production yet, so no decrypt-preservation step was needed — cut over to the account's single auto-provisioned `default_secrets_store` (Cloudflare caps accounts at one store; 100 is the per-account *secret* quota, not a store count) with a freshly generated key, written via `wrangler secrets-store secret create ... --remote` piped from a scratch file so the value never appeared in any tool output or chat transcript. The old plain `CREDENTIAL_KEY` secret was gone from the account the moment the binding type changed — nothing left to separately delete. Unblocks the email agent (§8.2b) |
| 10 | **What $99 earns beyond "unlimited"** | **Open and newly weak** |
| 11 | ~~Does a tool-aggregation vendor remain a first-party or BYO path?~~ | **CLOSED v7.8 — no. Full removal, not economically useful. No BYO path either. §8** |
| 12 | ~~Own harness, or build on Think?~~ | **CLOSED v7.5 — build on Think, wrapped. §10a** |
| 13 | ~~Team memory write path~~ | **CLOSED v7.5 — four rules, gated team writes, attribution. §9a.6** |
| 14 | **Which actions require approval, and who may give it** | **Partly answered (Aug 2026) — `run_agent` for `member` role is the first real instance, not just role-hiding: gated via `RunAgentApprovalWorkflow`, decided by owner/admin, `decided_by` always resolved server-side from the verified JWT, never a client-supplied value (§14 item 12). Which *other* actions need this is still open — no second gated action exists yet** |
| 15 | ~~UI framework~~ | **CLOSED v7.7 — Next.js via `@opennextjs/cloudflare`, in a separate `web` Worker. §14a** |
| 16 | ~~Auth and team management~~ | **CLOSED v7.7 — better-auth + organization plugin. Sign-in method narrowed to Google-only (Aug 2026), no email/password. §14a.3** |
| 17 | ~~Database split~~ | **CLOSED v7.7 — D1 control plane, DO SQLite per-team, R2 for skills and archives. §9b.2** |
| 18 | ~~Visual design system~~ | **CLOSED (Aug 2026) — "Modern-Brutalist," ported pixel-for-pixel from `strandedx`, one system for the whole product, no exceptions. §14d** |
| 19 | ~~Per-agent chat routing~~ | **CLOSED (Aug 2026).** `/chat?agent=:name` now threads a client-supplied agent name through all three places the open decision named: the chat page (reads `?agent=`, defaults to the primary for every existing bookmark/link), token minting (`mintAgentToken`/`signAgentToken` carry it as a signed `agentName` JWT claim, defaulting to `agent_default` for every other `api/team/*` proxy route that never passes one), and the agent Worker's WS upgrade handler (server.ts's final fallback block, which used to hardcode `${teamId}:agent_default`). The signature only proves the claim wasn't tampered with in transit, not that it's still a real agent — real enforcement is the same `agentNamesForFanout(team.listAgents())` check every other `:name`-taking route already uses; an unknown or destroying name gets a plain 404 before any DO is ever addressed, not a silent fallback to the primary. **Live-verified against a real `wrangler dev` Durable Object** (not just unit tests): minted a token naming a nonexistent agent and confirmed the 404 fires before the DO forward; minted one naming `agent_default` and confirmed it reaches the DO's own router; created a real second agent via `POST /api/team/agent` and confirmed a token naming it reaches that DO specifically, distinct from the primary. `/agents` (per-row "Chat →") and `/agents/:name` ("Open chat") now link into this — the latter closes the exact gap b7bb3e8 documented ("a user cannot open chat *against* an already-created secondary agent to keep editing it further"), since `ProposeConfigCard`'s edit-target is now the real agent being chatted with, not always `agent_default`. |
| 20 | Dynamic (per-turn) tool selection | **Deferred (Aug 2026) — discuss later, settling on static for now.** Live-caught bug: a brand-new chat with no memory or history still blew a BYOK provider's 8,000 TPM cap on "hi," because every connected vendor's *full* MCP tool schema is sent on every turn regardless of message content — Think's own token accounting (`Session._estimateTokenCount`) never counted this at all, only context-block text, so the cost was invisible until measured directly. Shipped fix: a **"Prompt footprint" panel** (`/agents/:name`, `getPromptFootprint()` in `server.ts`) breaks a turn's real cost down by source — soul/instructions/knowledge/skills text plus every connected vendor's tool schema size, per tool — and a **static per-agent, per-vendor tool denylist** (`agent_profile.disabled_mcp_tools`) lets a human uncheck individual tools a vendor exposes but this agent's job never calls. Enforced via `StrandedAgent.beforeTurn` returning `TurnConfig.activeTools` — confirmed against the AI SDK's own `filterActiveTools` (`node_modules/ai`) that this actually drops schemas from the request, not just from what the model may call. Default is empty (every tool active) — no agent loses capability until a human opts a specific tool out. **What's deferred**: automating that choice per-turn instead of once, statically. Two real approaches surfaced and neither is built: (a) embedding-based retrieval (Workers AI, fits §11's "our own small-model internal work, never itemised" carve-out) — cheap, but a bad retrieval silently makes a needed tool unreachable for that turn with no human visibility; (b) progressive disclosure via Think's `beforeStep` hook (per-step, not per-turn — confirmed distinct from `beforeTurn`), mirroring the `skills` block's already-shipped `load_context` pattern (row 20 of the memory build-out, §9a.4): start a turn with a small tool catalog plus an "enable more" meta-tool, widen `activeTools` once the model asks. (b) is the safer shape — the model can always ask for more, nothing is silently hidden — but unverified: unconfirmed whether Think still counts an *inactive* step's tool schemas toward prompt cost (`_systemPromptForTurn` receives the full unfiltered `tools` object, not the per-step filtered one — if it stringifies tool definitions into the prompt text itself, this saves nothing). Do not build either without re-reading this row and checking that specifically first. |

---

## 18. The three sentences that settle arguments

**Engineering:** If Cloudflare already provides the primitive, do not rebuild it — make it
useful to a *team* of AI agents. The team layer is always ours.

**Product:** If a feature makes us look more like a workflow builder and less like a
persistent team backend, question whether it belongs.

**Strategy (revised Aug 2026):** We are one person with no customers, pre-MVP, not
pre-validation — "find out whether ten developers want this" is real work, but it belongs to
the MVP-validation phase, not this one. Right now the distraction wearing a suit is the
opposite failure: shipping fast in a way that doesn't hold up past one developer's own
testing. Build every implementation to a real scalability tier (§14c), leaning on what
Cloudflare's Agents SDK already ships instead of reinventing it.

---

# Part 5 — Engineering history

This file holds the full incident write-ups that used to live in `CLAUDE.md` — the
forensic "here's what was reported, here's what was actually wrong, here's the fix"
narratives for issues that are now closed and stable. `CLAUDE.md` keeps a short summary
of each (the load-bearing rule) with a pointer here; this file has the detail behind it.

**Precedence:** this file is a historical record, not a decision source. If anything
here conflicts with current `CLAUDE.md` text or the code, the code and `CLAUDE.md` win —
this is "how we got here," not "what is true now."

Sections are in the same order they used to appear in `CLAUDE.md`, each still dated.

---

## The definition/instance split — what shipped and what didn't (14 Sep 2026)

The first build-order item. Scoped down from a full physical migration to the part that is
both real and safe to ship to a live product with no integration-test harness against real
Durable Objects: **addressing and the instance registry**, not moving `agent_profile` itself.

**What shipped, all in `apps/agent`:**

- **`agent-instance.ts`** — `AgentInstanceRef { teamId, definitionName, endUserId }` and
  `instanceKeyFor()` / `parseInstanceKey()`. The owner instance's key
  (`endUserId: null`) is **byte-identical** to the `${teamId}:${agentName}` every call site
  computed inline before this existed — introducing it moved no data and changed no running
  DO's identity. The end-user branch (`${teamId}:${name}:u:${endUserId}`) was written and
  tested before anything called it.
- **`agent-instances.ts`** + a new `agent_instances` table in `TeamDO` (`team.ts`'s
  `ensureReady()`, right beside `team_agents`') — the **instance** registry: which DOs exist
  for a definition, and who owns each (`end_user_id = NULL` = the builder's own instance).
  `registerAgent` seeds the owner row; `removeAgent` clears every instance row for that
  definition; `listAgents` lazily backfills a row for every definition registered before this
  table existed (same read-through idiom already used for the legacy OAuth-grant fallback).
- `team-agents.ts` and `agent-profile.ts` got header comments naming which side of the split
  they are (`team_agents` = definition registry; `agent_profile` = definition *data*, still
  physically instance-resident at the time) — vocabulary now matches architecture.
- 17 new tests (`agent-instance.test.ts`, `agent-instances.test.ts`), full suite green
  (33 files, 713 tests), `tsc --noEmit` clean, changes confined to `apps/agent`.

**What deliberately did NOT ship in this pass, and why:**

- **`agent_profile` (instructions, tools, model, knowledge) was not moved off the instance
  DO.** That is the physical half of the split — a definition-level store multiple instances
  could share — and it touches 60+ read/write sites across a 7,800-line `server.ts` with no
  `@cloudflare/vitest-pool-workers` to catch a mistake before production does. There was also
  nothing to share it *with* yet: zero definitions had a second instance. (This was resolved
  differently than planned once end-user auth shipped a real second instance — see
  "`agent_profile` is shared, not copied" in `CLAUDE.md` for what happened.)
- **`StrandedAgent` still parsed its own `this.name` ad hoc, not through `parseInstanceKey`.**
  Found while building this: 30+ call sites in `server.ts` did `this.name.split(":")[0]` /
  `[1]` / `.slice(teamId.length + 1)` — two subtly different idioms, both assuming exactly two
  colon-delimited segments. That was true for every key in production at the time (owner-only)
  and would break, mostly silently, the day an end-user-suffixed key was ever actually
  constructed. Flagged loudly in both `agent-instance.ts`'s header and at `server.ts`'s
  OAuth-callback redirect (the one place that already asserted the two-segment invariant in
  prose) — the migration to `parseInstanceKey()` shipped together with the first real end-user
  instance, per the plan.
- **Tearing down a multi-instance definition wasn't handled.** `removeAgent` cleared every
  `agent_instances` *row* for a destroyed definition, but didn't destroy the Durable Objects
  behind any non-owner rows — there were none yet.

---

### "Google login is broken on production" — a shadowed cookie, and one wrong diagnosis (6 Sep 2026)

**Reported:** preview signs in fine, production "doesn't hit the backend after you choose the
account" and "sends me back to the login page."

**The first diagnosis was wrong, and the wrong version stood in this file for several
hours.** It claimed the sign-in worked and the user was merely looking at a confusing no-team
screen, citing `/api/auth/organization/list` and `get-full-organization` returning **200** as
proof the session was real. Those endpoints had in fact returned **401 on every single call
production ever served** — 8 of 8 across 20 hours, never one 200. The redirect to `/login` was
real. The technique used to check was sound; the reading of it was invented.

**Root cause: two session cookies, and better-auth reads the wrong one.** Before `6c268cf`
(31 Aug, the feedback board's subdomain) production set its session cookie **host-only** — no
`Domain` attribute. That commit enabled `crossSubDomainCookies`, so it now sets
`Domain=.stranded.page`. A browser that signed in before 31 Aug held **both**, sent both, and
`cookies/index.mjs`'s `getCookie` took the first match — the stale one. It never self-healed:
each new sign-in wrote a fresh session row and updated the *other* cookie, which is why the
`session` table filled up with valid rows that nothing could use.

- **Preview was immune by accident.** `02903b7` renamed preview's cookie to `stranded-preview`
  to stop it colliding with production's on the shared parent domain. A brand-new name has no
  legacy twin, so preview could never reproduce this — the single reason "works on preview,
  not production" was so misleading here.
- **It follows the cookie jar, not the account.** Two different accounts 401'd from the
  affected profile; a third signed in cleanly in incognito minutes later. That is the test:
  **incognito**, not another account.
- **New users were never affected**, so this needed no code fix — only clearing the cookies.
  The blast radius was browsers that signed in before 31 Aug, all of which were the owner's.
- **The trap re-arms on any change to the session cookie's name, `Domain` or `Path`.** Next
  time it takes out every logged-in user at once, silently, with no way for them to work out
  why. Treat such a change as a breaking migration, never a config tweak.

**How to actually tell whether a session is real.** `get-session` returns 200 with a null body
either way and tells you nothing. `organization/list` and `get-full-organization` return 401
with no session — but so does everything else, so a 401 alone only says "no session", not why.
The decisive step is a **status-code breakdown over time**, not a single page load:
`query_worker_observability`, `view: "calculations"`, grouped by `$metadata.trigger` **and**
`$workers.event.response.status`. Eight 401s and zero 200s is a broken environment; a mix is a
broken browser. Checking one request would have shown the same 401 and proved nothing.

Real UI problems were also found and fixed on the way, and they stand on their own — the first
screen after a sign-in genuinely was unreadable, it just was not the cause. At the time
`stranded-control-prod` held users but **zero `organization` and zero `member` rows**, so every
successful sign-in did land on `/org`'s no-team screen, which was `AuthShell` — the login page's
own centred card, frame and logo — captioned "Almost there / No active team yet" with **"Log in"
in the corner**:

- **`AuthShell` is used by signed-out *and* signed-in screens.** The signed-in ones (`/org`
  no-team, `/org` pick-a-team, `/org/new`) now pass `onCrossLinkClick` and get **Sign out** —
  the only useful sideways exit when you are already authenticated. Offering "Log in" to
  someone who just logged in is what made this unfalsifiable from the user's side.
- **The no-team screen leads with "You're signed in"** and shows the account's email, because
  the first job of the first screen after a sign-in is to confirm the sign-in.
- `/org/new` read `canCreate` off a non-ok body, so a 401 rendered "You already have a team"
  at someone with none. Non-ok now fails open, matching what its own comment always claimed.

**Production and preview do not share a database.** A person with teams on preview is a new
user on production, and that is not a bug — but it means preview can never exercise the
first-run path. Test onboarding on production with an account that has no team there.

---

## The OAuth token was never lost, only mislaid (5 Sep 2026)

**Symptom:** connect GitHub, it says `ready`; reload the page, it says `authenticating`; every
time, and only reconnecting appeared to fix it. Same root cause as the silent tool failures.

Everything `DurableObjectOAuthClientProvider` stores is keyed by **clientId** — `tokens()` is
literally `if (!this._clientId_) return undefined`. The only thing that ever set it on
`VendorMcpOAuthProvider` was the synchronous `set serverId` hook reading `staticClients`, which
comes from `server.ts`'s `pendingOAuthClients`: **an in-memory Map that does not survive DO
eviction.** So the instance that finished the consent flow could read its own token and the very
next instance could not. The SDK saw no token, concluded the server needed authorizing, and the
badge fell back to `authenticating`. Reconnecting "worked" only because it repopulated the map.

`saveStaticOAuthClient` had been durably recording `serverId -> clientId` at connect time all
along — it was just only ever consulted by `clientInformation()`. Every clientId-keyed path
(`tokens`, `saveTokens`, `isBroken`, `markBroken`) now recovers through one `ensureClientId()`.

**The base class's getters throw rather than return undefined when unset**, which is why
`peek()` exists — do not "simplify" it into a truthiness check.

Reproduced first, as a test that fails without the fix: two provider instances over one storage,
the second constructed with an empty static map, exactly as a reload does it. Those tests are in
`mcp-oauth-provider.test.ts` and are the regression guard.

---

## An MCP client could not tell which team or which agent it was talking to (10 Sep 2026)

**Asked how a coding agent picks a team when someone is in two, and how it picks an agent
when a team has five.** Neither had an answer in the product; both were the human's naming
discipline standing in for a fact the server knew and never said.

**The team half is fixed with a signed claim.** A person in several teams connects
`/api/mcp/t/{slug}` once per team - one endpoint per team is the whole point of that route,
since an MCP client holds a long-lived token and never learns the browser switched teams. But
both connections then described themselves *identically*: same tools, same "this team's shared
memory", and `MCP_SERVER_NAME` is the same constant for every team in the product. The only
thing telling them apart was whatever the human typed after `claude mcp add`. `teamSlug` now
rides the capability token and every tool description names its team.

- **It had to be a claim, because nothing on this side knows the answer.** `agent` never reads
  D1, and TeamDO holds the soul, the agent registry, memory and activity but **no record of its
  own team's name**. `teamId` was always on the token and cannot do this job - it is an opaque
  better-auth organization id, which tells a model nothing. Same reasoning, same shape as
  `maxAgents`.
- **Only the inbound-MCP mint sets it.** Every other `mintAgentToken` caller is a browser-session
  proxy route that never reads the claim, and populating it there would buy a D1 lookup per mint
  for nothing. So **absent is the ordinary case, not a migration state**, and it resolves to
  `null` rather than to a placeholder - a wrong team name is worse than no team name.
- **It is a display hint and never an authorisation input.** A malformed one costs a label, not
  the request (contrast `maxAgents`, a real ceiling, which refuses). The DO name still derives
  from `teamId` and only from `teamId`; `identity.test.ts` asserts a token whose slug disagrees
  with its teamId still resolves to the teamId.
- **It went on the descriptions, not the advertised server name.** `MCP_SERVER_NAME` is stamped
  on every `$mcp_*` event and PostHog's `$mcp_server_name` breakdown groups by it, so a per-team
  name would shatter that into one "server" per customer. Descriptions are also what the model
  actually reads - a client namespaces tools by the **local** name in its own config, not by what
  the server calls itself.
- **No two-phase rollout needed, unlike `iss`/`aud`.** `deploy.mjs` ships agent before web, and
  the agent side treats absent as null, so the window where agent is new and tokens are old
  degrades to "no team named" rather than to a 401.

**The agent half is fixed by saying the roster out loud.** `run_agent`/`get_task` take an
optional `agentName` and fall back to `agent_default`. Nothing ever said what the alternatives
were: the descriptions were static strings, there is no `list_agents` tool, and a team's real
names appeared **only in the error you got for guessing one wrong**. On a five-agent team a
coding agent could reach the primary or discover the other four by failing first.

- **`describeAgentRoster` (`agent-fanout.ts`) is built FROM `agentNamesForFanout`**, so the
  description can only ever advertise names the two handlers' own guard already accepts. A
  listed-but-rejected agent would be worse than no list.
- **The registry is read once per request and shared.** That is what makes
  `createStrandedMcpServer` async. `run_agent`/`get_task` each used to fetch it themselves and
  now read it from there, so they pay nothing new; `initialize`, `tools/list`, `recall` and
  `get_activity` pay one Team DO RPC. Accepted deliberately: **an MCP tool description is static
  text fixed at registration**, so there is no lazy way to name a team's real agents in one.

**The roster says what each agent is FOR, not just that it exists.** A team with "Bot 1" and
"Bot 2" was otherwise a coin flip, and `run_agent`'s guard only checks that a name EXISTS - a
valid-but-wrong one sails straight through it. `team_agents.purpose` is one line derived from
`agent_profile.instructions` by `agentPurpose` (`agent-profile.ts`), denormalized onto the
registry the way `task_count` and `schedule_summary` already are, written at the single
`updateAgentSummary` call site on the config-patch path.

- **It is the first line, not a summary.** Generating one would put a model call on the
  config-save path, and the first line of an instruction block already is, by convention and in
  every agent this product has made, the sentence saying what the agent does.
- **Whitespace is flattened and the result capped at 100 chars.** It is interpolated into an MCP
  tool description that repeats it once per agent and that the model re-reads on every
  `tools/list`; a newline or a run of markdown would let a stored instruction restructure the
  text around it.
- **NULL until an agent's config is next saved, and that is the whole backfill.** Everything
  reading it degrades to the display name, which is what it showed before. The tempting
  alternative - reading each agent's instructions live - is **five DO reads on every MCP
  request**, exactly the per-request cost `/api/team/connections/overview` is a page-load fan-out
  to avoid.
- **The column needed the idempotent `ALTER TABLE` beside `current_stage`'s**, and three test
  fixtures build this table themselves - `agent-destroy`, `agent-naming`, `team-agents` - so a
  column added to the DDL and not to them fails as `no such column`, not as a type error.

**Rejected on the way: one MCP endpoint per agent.** `/api/mcp/t/{slug}/a/{agent}` would pin the
agent in the URL the way the slug pins the team, and it is the wrong shape. Two of the four tools
(`recall`, `get_activity`) are **team**-scoped, so five agents means five identical copies of the
same team-memory tool in the model's context; it multiplies OAuth consents by five on a product
whose onboarding is already the long pole; and it does not remove the choice, it relocates it -
the model would pick between endpoints on their **local config names**, the same signal as
`agentName` plus a good display name. The decisive objection is that it would **look like a
permission boundary and not be one**: the same bearer token is accepted at every path here
(`withMcpAuth` checks signature and expiry only, and `mcp-team.ts` says the segment is routing,
never authorization), so connecting only `stranded-billing` would not stop anything reaching
another agent. A URL that implies scoping it does not enforce is worse than no URL.

**The blast radius is why that gap is tolerable and the team one was not.** Picking the wrong
agent messages the wrong agent *inside the same team* - same memory, same credentials, cost is a
wasted turn and one tick of `recordTriggerFire("mcp")`. Picking the wrong team would cross a
tenant boundary. Different severity, different urgency.

**A taken team name used to dead-end onboarding, same commit.** `organization.slug` is UNIQUE
across the whole deployment - it is the `{team}` segment above and has to name one team globally -
so the second team called "Acme" *anywhere in the product* collided, better-auth answered
`ORGANIZATION_ALREADY_EXISTS`, and `/org/new` rendered "Could not create organization" at someone
using their own company's name, on the first screen of onboarding. `lib/team-slug.ts` now retries
with a suffixed slug: the team keeps the typed name, only the slug moves, and nobody types a slug
from memory since the connect URL is only ever built by `mcpTeamUrl()`. Three details are
load-bearing - **only `ORGANIZATION_ALREADY_EXISTS` is retried** (the one-team-per-user refusal and
a 401 are answers, not collisions), **the suffix is random rather than `-2`/`-3`** (a counter has to
be probed upward, which leaks how many teams share a name and burns the budget on a popular one),
and **the attempts are bounded at four** - an unbounded retry against a shared unique index is how
a form spins forever. It also covers a name that slugifies to `""` ("日本語", an emoji), which
would have created a team whose MCP endpoint was `/api/mcp/t/` and could never be connected to.

---

## A dead refresh token could never be reconnected (10 Sep 2026)

**Reported:** the Connections page offering GitHub under "Available vendors", and Connect
answering `Failed to connect to "github": Failed to connect to MCP server at
https://api.githubcopilot.com/mcp/: The refresh token passed is incorrect or expired.` Every
time. There was no way out of it from any surface in the product.

**Nothing in the product ever deleted a stored token.** `removeMcpServer` drops the agent
DO's `cf_agents_mcp_servers` row and nothing else; the grant lives in the Team DO under the
provider's own key prefix. So Connect, Reconnect and Disconnect-then-Connect all re-ran the
identical doomed refresh — `auth()` tries a stored `refresh_token` before it will consider a
new consent flow — and a grant that died was terminal.

**The SDK does recover from this on its own, and the reason it did not here is one string.**
`auth()` catches `invalid_grant`, calls `invalidateCredentials("tokens")` and re-runs, landing
on a fresh consent redirect. GitHub answers a dead refresh token with **HTTP 200** and
`{"error":"bad_refresh_token"}`, `OAuthError.fromResponse` copies that into `code` verbatim,
so the `code === InvalidGrant` branch misses and `authInternal` rethrows. Everything after
that is the SDK behaving correctly on a non-standard code.

- **`isDeadGrantError` (`mcp-oauth-provider.ts`) is the classifier and its tests are the
  spec.** Matched on text because the code is dropped on the way — the message that reaches
  `connectVendor`'s catch is the vendor's `error_description` inside the Agents SDK's own
  wrapper. It requires the words "refresh token" *plus* a verdict on it, or one of the two
  codes; a tool error quoting a branch called `expired` must never wipe a grant.
- **It is deliberately not `isAuthFailure`.** That one classifies a *tool call* mid-turn,
  where the only allowed consequence is marking the connection broken. Deleting a team's
  stored credential is bigger and happens only on a human's Connect click, after the vendor
  has refused a real exchange.
- **`invalidateCredentials` had to be overridden.** Like everything else in that class it is
  keyed by `clientId`, and the SDK calls it on whichever instance is awake — where nothing has
  set one. It deleted nothing at all and silently re-ran the same dead refresh. Same root
  cause as "The OAuth token was never lost, only mislaid" above, one method further on.
- **`clearVendorOAuthGrant` (TeamDO) also clears the legacy team-wide grant, but only when
  this agent was falling back to it.** Otherwise the scoped delete removes nothing and the
  retry reads the same dead token straight back.
- **The recovery runs up to twice per click, and the second pass is the whole point.** An
  agent with its own scoped grant on top of a legacy team-wide one has *two* grants that can
  be dead, and clearing the scoped one only hands the retry the legacy one underneath. The
  first version cleared once and shipped; preview then showed it exactly - `502` (cleared the
  scoped grant, retry hit the legacy one), `200` on the next click. One pass per layer is one
  click. It terminates because each pass deletes a grant and there are only ever those two.
- **A 502 from this route now logs why.** It used to leave nothing behind anywhere - the only
  record was the sentence in the clicker's browser, which is why the diagnosis above started
  from an error string pasted by hand.

**GitHub throttles its token endpoint, and diagnosing this used a lot of it.** After the fix
landed, consent completed and the code-for-token exchange came back `HTTP 429 ... "Access to
this site has been restricted. Please wait a few minutes before you try again."` - github.com's
secondary rate limit, not an OAuth error at all, which is why it renders as a zod parse failure
wrapped around a raw body. **Each click can spend up to three token-endpoint calls** (the attempt
plus two grant-clearing retries), each Retry re-consents and exchanges a fresh code, and roughly
a dozen of those within twenty minutes is enough to get restricted. The recovery loop does not
fire on a 429 - `isDeadGrantError` deliberately does not match it - but the arithmetic is still
the reason to wait rather than retry.

---

## Email and Slack production cutover (5-6 Sep 2026)

Full timeline behind the condensed "Email and Slack" summary now in `CLAUDE.md`.

**Each needed one manual step only a person can do:**

| | the manual step | the vars |
|---|---|---|
| Email | an Email Routing catch-all delivering to an agent Worker — preview 5 Sep, moved to production 6 Sep 2026 | `EMAIL_DOMAIN` |
| Slack | a Slack app created at api.slack.com — preview app 5 Sep, production app 6 Sep 2026 | `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET` |

**Production state as of 6 Sep 2026 — both live.** All three Slack secrets set on
`stranded-agent`, `EMAIL_DOMAIN` at the top level of `apps/agent/wrangler.jsonc`, production
deployed, zone catch-all pointed at `stranded-agent`. Ordering mattered: **the var ships
first, the catch-all is repointed second** — reversed, unmatched mail reaches a Worker with
no email handler and bounces in the window between.

**What was verified, and what was not, at the time.** Production's `/slack/events` was proved
live by signing a real `url_verification` challenge with the production signing secret (200,
challenge echoed). The email path was verified only as far as the routing rule — an actual
message crossing MX → Worker → `onEmail` → a turn had not yet been observed on either
environment at the time this was written.

**The landing page's trigger count (5 vs 7) briefly drifted from what was actually live** —
it said six with email in it for two deploys before anyone noticed, which is why "the copy
moves when the setup step is done and the channel is verified end to end, not when the code
lands" became the rule. The count went to seven *before* either channel worked in production
(a deliberate, stated-risk call), and the gap was closed from the other end within the hour.

**Slack got a second app for production, not a moved URL**, because a Slack app has exactly
one Event Subscriptions Request URL and Slack ships no dev/staging sandbox. Repointing the one
app's URL instead would have looked like it worked and quietly orphaned every install:
`slack_routes` lives in `PlatformDO`, and the two environments are separate Workers with
separate Durable Object namespaces, so production's index would have been empty and every
event would land as an unconnected workspace — answered 200 and dropped.

**The catch-all is the only way to route generated addresses, and a zone has exactly one.**
Email Routing's named rules are literal-match with no wildcards. `support@`, `contact@` and
`stranded@` still forward to their real inboxes; only otherwise-unmatched mail reaches the
Worker, and it now bounces instead of vanishing silently. Reversible in one API call:
`PUT /zones/{id}/email/routing/rules/catch_all` with
`{"enabled": false, "matchers":[{"type":"all"}], "actions":[{"type":"drop"}]}`.

---

## Security review — the four fixes in detail (9 Sep 2026)

Full detail behind the condensed "Security review" summary now in `CLAUDE.md`.

- **`rejectUnsafeVendorUrl` moved to its own module** (`vendor-url.ts`, 42 tests) and had a
  dead branch in it the whole time it was inline: `new URL("https://[::1]/").hostname` is
  `"[::1]"` — **brackets included** — so `host === "::1"` never matched and IPv6 loopback
  walked straight through. Now also covers `fc00::/7`, `fe80::/10`, CGNAT, `0.0.0.0/8`, and
  IPv4-mapped IPv6 in **both** spellings, because the URL parser rewrites `::ffff:127.0.0.1`
  into `::ffff:7f00:1` and matching only the dotted form catches nothing real. It guards the
  custom MCP URL *and* the custom LLM `baseURL` — the second is where the team's API key gets
  sent, which is why it earns tests. It checks the URL as written and never resolves a name;
  that is tolerable only because a Worker's `fetch` egresses to the public internet. Add a
  Tunnel, Hyperdrive or private-network binding and that reasoning expires.
- **`?token=` is read only on real WebSocket upgrades.** The doc comment always said the query
  param was for the handshake specifically (a browser cannot set a header there); the code took
  it on any request, so every route accepted a capability token in its URL — and a token in a
  query string is a token in an access log, a proxy log and a browser history. Knock-on: the
  Day-1 static chat page at `/` was only reachable via `/?token=`, so it moved above the
  identity gate and behind `ENABLE_DEBUG_ROUTES` rather than re-opening the param for GETs.
- **Capability tokens carry `iss`/`aud`** (`stranded-web` → `stranded-agent`). Verified
  leniently on purpose: absent is accepted, wrong is refused. `deploy.mjs` ships agent before
  web, so requiring them outright would 401 every request for the length of one deploy. Phase
  two — pass them to `jwtVerify` and delete the block — is safe five minutes after web deploys.
- **Dependencies:** the scary `npm audit` numbers are dev-only. Runtime `better-auth@1.6.29`
  and `drizzle-orm@0.45.2` are both past their advisory ranges; the vulnerable 1.4.21/0.41.0
  copies exist only under `@better-auth/cli`, a devDependency. The one genuinely runtime-
  reachable issue was `fast-uri` (`agents` → MCP SDK → `ajv`), fixed by `npm audit fix`, which
  also moved wrangler 4.123 → 4.130 within its existing range. The count went 14 → 18 and that
  is not a regression — newer wrangler pulls newer miniflare/esbuild/sharp, each with its own
  dev-tooling advisory.

---

## Analytics: the whole top of the funnel was missing (10 Sep 2026)

Reported as "PostHog is unreadable, and the accuracy is bad." Both halves were true.
Before this: `$pageview` zero ever, `$identify` zero ever, `$mcp_*` zero ever, ~227 events
total from at most 6 people, and every person in the UI was a bare UUID.

`posthog-js` was added to `apps/web` (`lib/posthog-browser.ts`,
`components/app/analytics-provider.tsx`) — the first client-side tracking in the product.
Load-bearing decisions:

- **The environment comes from `window.location.hostname`, never a `NEXT_PUBLIC_` variable.**
  `npm run deploy` and `npm run deploy:preview` run the same `next build`, so a baked value
  would be identical in both Workers — this is the wrangler-`--env` trap arriving through a
  third door.
- **Autocapture is off, everywhere.** It reports the text of what was clicked, which on these
  screens is a team name, an agent's display name, a memory entry, a line of transcript.
- **Session recording runs on the marketing paths only.** A replay of `/memory` would be a
  video of a team's knowledge base.
- **`persistence: "sessionStorage"`, so no cookie and no consent banner.** `memory` persistence
  was tried and rejected — it regenerates the id on every page load, inflating visitor counts.
- **Every URL is scrubbed by `sanitize_properties`, not at the call site**, because doing it
  only where the pageview is sent left `$web_vitals`/`$pageleave` carrying the raw query
  string — those are assembled by the SDK from `window.location` directly.

**The MCP zero is a real product fact, not a telemetry bug**: the path is wired end to end,
and no MCP client has ever completed a request against either environment.

**The activation funnel cannot be computed for anyone who signed up before 31 Aug 2026**,
when instrumentation shipped. Nothing backfills it and nothing should.

---

## One social card, shared by every link (9 Sep 2026)

Before this the site had no social metadata at all — every link pasted anywhere rendered as a
bare URL. The card is `apps/web/public/og.png`, committed (not generated per request) and
declared once on the root layout so every route inherits it by default. Rendered by
`scripts/generate-og.mjs` (`npm run og -w apps/web`, by hand, never in the build), borrowing
`next/og`'s bundled satori/resvg. Same image everywhere is deliberate: nearly every route is
behind a login, so a per-page card would advertise a page the reader cannot open.

Gotchas for next time the script is touched: satori reads `.woff` not `.woff2` (Google's CSS
API serves woff2 to modern user-agents, so the script deliberately sends an old one); satori
has no `inset` shorthand (`inset: 0` silently collapses a box to zero — use explicit
`top`/`left`/`width`/`height`); a still needs higher decorative-ring alpha than the animated
hero version since there's no motion to catch the eye. `metadataBase` is the production host
even on preview, so a preview-shared link's card 404s until production has shipped the same
change — accepted, since the alternative leaks `preview.stranded.page` into shared links.

---

## The legal pages described a different product (9 Sep 2026)

Checked against code, not assumed, and fixed in three ways: (1) both pages named Dodo Payments
and a `/pricing` route that don't exist — replaced with "every account is comped Pro, nothing
is charged, no payment details collected, Dodo not active today"; (2) BYOK (the largest data
flow in the product — prompts and memory going to the team's own model provider on every run)
was undisclosed — Privacy now names all five `LlmProvider` values; (3) three collection paths
were missing entirely — `capture-email`, the feedback board's display name, and content
arriving from third parties via an agent's email/webhook/Slack connection (those senders never
agreed to anything; the policy now puts telling them on the customer). Terms §4 (permissions)
and §12 (indemnification) were added the same pass, plus a `USD 100` liability-cap floor since
"what you paid us in twelve months" is currently zero for everyone.

---

## What the Overview and Connections screens showed after the 9 Sep 2026 pass

- The fleet graph's first column used to be a Team node restating the sidebar; it became a
  triggers column instead — one node per inbound channel an agent actually has, real edges
  only, because drawing every channel on every agent would diagram the product, not the fleet.
- "Connected on `<agent>`" was dropped from the vendor node in favor of health
  ("Sign-in expired — reconnect" vs "Working") — a vendor can be connected and still dead.
- Every trigger surface distinguishes "set up" from "will actually fire": `live` is
  `enabled && !tripped`, so a disabled trigger reads "Off" and a tripped one reads
  "Stopped — rate limit", never a green badge either way.
- `/connections` lost two catalog-of-one sections ("Available tools", "Vendor connections")
  in favor of a "By agent" section built on the connections-overview fan-out.

---

# Part 6 — blobatar

> Deterministic geometric blobatars from any string. No dependencies, ~4.4 KB gzipped.

Install: `bun add blobatar` (or npm/pnpm/yarn). Source and issues: https://github.com/Alain00/blobatar. MIT.

```ts
import { blobatar } from "blobatar";

blobatar("alain@example.com"); // => '<svg xmlns="..." viewBox="0 0 100 100">â€¦'
```

```sh
bun add blobatar @blobatar/react
```

```tsx
import { Blobatar } from "@blobatar/react";

<Blobatar name={user.email} size={48} />;
```

```html
<script setup>
import { Blobatar } from "@blobatar/vue";
</script>

<template>
  <Blobatar name="alain@example.com" :size="48" />
</template>
```

Svelte, Solid and Preact ship the same component as `@blobatar/svelte`,
`@blobatar/solid` and `@blobatar/preact`. Same props, same behavior; each is
compiled by its own framework rather than re-using React's, so its runtime
behaves as that framework's users expect.

```sh
bun add blobatar @blobatar/react-native
npx expo install react-native-svg          # or bun add react-native-svg
```

```tsx
import { Blobatar } from "@blobatar/react-native";

<Blobatar name={user.email} size={48} />;
```

React Native builds real `react-native-svg` elements rather than markup, since
the platform has no `innerHTML` and its `<Image>` does not decode SVG. Two
things follow, and both are the platform rather than the package: `size` is
required, because there is no CSS box to inherit one from, and the motion layer
is a separate component (see below) rather than a prop and a stylesheet. An
Expo app is a React Native app and `react-native-svg` is the same library in
both, so there is no `@blobatar/expo` and there is not going to be one.

```sh
npx shadcn@latest registry add @blobatar=https://blobatar.dev/r/{name}.json
npx shadcn@latest add @blobatar/avatar
```

```tsx
import { Blobatar } from "@/components/ui/blobatar";

<Blobatar name={user.email} src={user.avatarUrl} />;
```

The shadcn item is a composition rather than a copy of the generator: it wraps
shadcn's `Avatar`, takes a `src` alongside the `name`, and falls back to a
blobatar when there is no profile image. What it installs into your project is
that wrapper, which you own; the generator stays in `blobatar` and
`@blobatar/react` as ordinary dependencies, so it keeps rendering what this
version of this package renders.

A blobatar always stands for somebody â€” a user, a bot, a team, a repo â€” so the
value it is generated from is that somebody's `name`: a username, a display
name, an email, a handle, an id. Any string works and the same string always
renders the same blobatar.

```ts
import { blobatarUri } from "blobatar/uri";

el.style.backgroundImage = `url("${blobatarUri(user.id)}")`;
```

## When to use it

Reach for blobatar when something needs a picture of somebody it has no picture
of: a user who has not uploaded an avatar, a commit author, a bot, a team, a
repository, a seat in a list. It turns any string into a stable geometric face,
so the same handle is the same creature everywhere it appears â€” with nothing
stored, no upload, and no request if you render in-process.

- **In an app you control** â€” install the package for your framework and render
  from the name you already have. No network, no cache to warm, ~4.4 KB.
- **Where an avatar has to be a URL** â€” an `<img src>`, an email, a Slack or
  GitHub profile field, an OG image, anything rendered by software you do not
  control: call `https://blobatar.dev/avatar/<name>`. No key, no account. See
  [the developer page](https://blobatar.dev/docs) and
  [the OpenAPI spec](https://blobatar.dev/openapi.json).
- **Replacing Gravatar** â€” swap the host and keep the rest of the URL. Its
  parameters are accepted, and every string renders, so nobody is left without
  an avatar.
- **As a deterministic placeholder in tests or fixtures** â€” the same seed is
  the same markup, byte for byte, forever within a major version.

It is the wrong tool for two jobs. It is not an identicon-compatible drop-in:
the shapes are its own, so switching from another generator changes every
existing avatar. And it is not an image host â€” there is no upload and nothing
you send is kept.

## Shapes

A soft body and two capsule eyes, drawn from ten silhouettes: `round`,
`organic`, `boxy`, `nub`, `cloud`, `sun`, `capsule`, `triangle`, `hexagon` and
`droplet`. They are weighted so rounds and pebbles are everyday and the louder
shapes remain a find. Transparent backdrop by default; the body is the blobatar.

The main entry also carries the palette and trait utilities. If all you do is
render, import the renderer on its own and save about a kilobyte:

```ts
import { blobatar } from "blobatar/blob";
```

## What it guarantees

**Determinism.** The same name always renders the same blobatar within a major
version. Numeric ranges, the shape thresholds, the tone set and the expression
roster are all part of that contract, and it is enforced rather than intended:
`test/golden/gen2.txt` records 1312 renders and a shape histogram over 20,000
seeds, so moving any of them fails the build.

**Stability across versions.** Traits are addressed by string key rather than
drawn from a sequential stream, so adding a trait in a later minor cannot
disturb existing blobatars. Adding a shape or a tone _would_ â€” those move
together, as a **generation**.

Adding a silhouette is not additive: the shape thresholds partition [0, 1), so
a new one has to take its share from the existing ones and every name in the
moved region gets a different creature. New shapes therefore arrive only in a
new package major. Upgrading `blobatar@1` â†’ `@2` is the opt-in; applications that
stay on v1 keep both its output and package size. A major contains one frozen
generation, so the ordinary API remains just `blobatar(name, options)`.

**Contrast.** Eyes clear 4.5:1 against the body at every hue and every tone â€”
verified at 1Â° resolution in the test suite. Polarity flips automatically, so
the near-black tone gets light eyes rather than an invisible face.
Colors passed via the `palette` option bypass all of this, by definition.

**Name normalization.** Names are NFC-normalized, trimmed and lowercased before
hashing, so `Alain@Example.com` and `alain@example.com` agree, as do the
precomposed and decomposed spellings of `cafÃ©`. Pass `normalize: false` to hash
the raw string. Hashing runs over UTF-8 bytes, so non-ASCII and astral-plane
names (`æ—¥æœ¬èªž`, `ðŸ¦Š`) behave consistently across engines.

**No element ids.** Nothing uses `<defs>`, gradients or filters, so rendering
several hundred blobatars on one page cannot produce id collisions.

## Options

| Option       | Default     | Notes                                                                   |
| ------------ | ----------- | ----------------------------------------------------------------------- |
| `size`       | â€”           | Emits `width`/`height`. Omit to let CSS size it.                        |
| `background` | none        | `"squircle"`, `"circle"`, `"square"`, or `false`.                       |
| `hue`        | â€”           | Locks hue in degrees; the name then drives shape only.                 |
| `tone`       | â€”           | Locks the swatch as a 0â€“1 position in the set, pale to ink. `1` sits on the top edge and renders as `0`; use `0.999` for ink. |
| `traits`     | â€”           | Pins individual traits as 0â€“1 positions, or a list to choose among. See below. |
| `palette`    | â€”           | Per-key hex overrides. Bypasses the contrast guarantee.                 |
| `normalize`  | `true`      | NFC + trim + lowercase.                                                 |
| `contrast`   | `true`      | Enforce the contrast floors.                                            |
| `title`      | â€”           | Adds a `<title>` for screen readers.                                    |
| `animate`    | â€”           | `"hover"` or `"always"`. See below â€” it changes how the blobatar renders. |
| `expression` | `idle`      | One of fourteen poses, imported as a value. See below.                  |

## Configuring

Every axis of a blobatar is a named trait, and `traits` pins any of them. Values
are the 0â€“1 position the hash would otherwise have produced, so they are read in
the same units, through the same ranges, as a hashed one:

```ts
// Always a sun with wide eyes â€” colour and everything else still per name.
blobatar(user.email, { traits: { shape: 0.95, "eye.ratio": 0 } });
```

Keys you leave out still come from the name. That is the useful middle ground:
lock the two things that carry your brand, and every user still gets their own
creature.

A **list** narrows a key without fixing it â€” the name still chooses, but only
from what you named:

```ts
// Round, cloud or sun, never the other seven. Which one is still per name.
blobatar(user.email, { traits: { shape: [0.11, 0.825, 0.965] } });
```

The choice is per name, stable, and spread evenly over the values you list. An
empty list is the same as leaving the key out.

Pin everything and the name stops mattering, which is how you build one fixed
blobatar â€” pass any constant string alongside a full map.

Nothing is bypassed. The layout runs in full, so an eye cluster too large for
its body is scaled to fit exactly as a hashed one would be, and no combination
of values can put an eye outside the body or geometry outside the frame â€” the
test suite sweeps the corners of the space to prove it. The flip side is that an
extreme value can land short of where you asked; `_layout()` reports what it
actually resolved to.

`hue` and `tone` state two of these traits in friendlier units â€” degrees and a
swatch position â€” and take precedence over `traits.hue` and `traits.tone`.

Trait keys are stable across minors, like the traits themselves. The ranges they
are read into are what a stated position is relative to, so those are frozen per
major alongside the shape thresholds and the tone set.

Trait names are not enumerated here on purpose: they follow the layout. Read the
shared ones off `styles/compose.ts` and the per-silhouette ones off
`styles/shapes.ts`, or let the editor write the map for you.

## Animation

Off by default. When on, the blobatar idles: a soft breathe, a bob, a blink, and
the occasional glance to one side. Every timing and direction is drawn from the
name, so a grid reads as a crowd rather than a drill team.

```tsx
import { Blobatar } from "@blobatar/react";
import "blobatar/motion.css"; // required â€” nothing animates without it

<Blobatar name={user.email} animate="hover" size={48} />;
```

```html
<script setup>
import { Blobatar } from "@blobatar/vue";
import "blobatar/motion.css"; // required â€” nothing animates without it
</script>

<template>
  <Blobatar name="alain@example.com" animate="hover" :size="48" />
</template>
```

**Turning this on changes the rendering mode, and that is not free.** A static
blobatar is a single `<img>`; an animated one is inline SVG, roughly a dozen DOM
nodes. Content inside an `<img>` is an isolated document that `:hover` cannot
reach and host-page CSS cannot style, so there is no way to have both. A list of
400 blobatars is exactly the case the `<img>` default was chosen for.

`"hover"` animates one blobatar at a time â€” the right default for a grid, where
continuous ambient motion is both visual noise and 400 live animations.
`"always"` is for the single-blobatar case: a profile header, an onboarding
screen.

Motion respects `prefers-reduced-motion` by going fully static, and does not
trigger on touch, where a tap would otherwise latch hover on.

The glance is a large-size effect â€” at 40px it moves the eyes about half a
pixel. It is worth the most on a profile header, which is what `"always"` is
for. Eyes may cross outside the body outline on a hard glance; that is intended,
and reads as a face turning rather than as a bug.

Every web adapter takes `animate`: React, Vue, Svelte, Solid and Preact. The
string API does not, and still returns static markup. Supporting it there means
every consumer of `blobatar()` carries the motion code whether they animate or
not, which is a real cost for a feature most callers will never use. If you need
animated markup without a framework, open an issue: it wants its own entry point
rather than a branch inside `blobatar()`.

### Following the pointer

The eyes can track the cursor. This is the one motion layer that needs
JavaScript, so it ships as its own entry point and a second stylesheet, and a
page that never imports them pays nothing for it.

Every adapter wraps it, each behind a `/gaze` subpath of its own so that
importing `Blobatar` links none of it:

```tsx
import { Blobatar } from "@blobatar/react";
import { useGaze } from "@blobatar/react/gaze";
import "blobatar/motion.css";
import "blobatar/gaze.css"; // required â€” the eyes hold still without it

const { ref } = useGaze({ travel: 3 });
<Blobatar ref={ref} name={user.email} animate="always" size={200} />;
```

The binding takes the shape its framework reaches an element with, and that is
the only thing that differs between them â€” same options, same targets, same
driver:

| | |
| --- | --- |
| `@blobatar/react/gaze` | `useGaze()` hands back a `ref` |
| `@blobatar/preact/gaze` | the same hook; the ref goes on `elementRef`, since Preact keeps `ref` from a function component's props |
| `@blobatar/vue/gaze` | `useGaze(blobRef, â€¦)` takes the template ref you already own |
| `@blobatar/solid/gaze` | `createGaze()` *is* the ref |
| `@blobatar/svelte/gaze` | `gaze()` is an attachment: `{@attach eyes}` |

Each adapter's README has the two-line integration. Anywhere else, drive it
yourself against the `<svg>`:

```ts
import { gaze } from "blobatar/gaze";

const g = gaze(svgEl);
```

The excursion is what opts a blobatar in. `--mo-track-travel` is registered with
an initial value of `0px`, so with the stylesheet loaded and nothing else done
every blobatar on the page holds still. Every binding takes it as `travel`;
without one, set the property on the blobatar or on anything above it, and that
subtree follows:

```css
.hero .mo-eyes { --mo-track-travel: 3px; } /* viewBox units, ~1.5â€“4 reads well */
```

Pick one route, not both. A rule matching `.mo-eyes` wins over the hook's
`travel`, not the other way round: the hook writes the property inline on the
`<svg>` and the eyes inherit it from there, and a declaration on the element
itself always beats an inherited value however that value was written. Set both
and the rule is what you get, silently. The symptom is a face that renders
perfectly and never moves, which is the same thing you see when nothing sets the
excursion at all.

The idle glance stands down on its own while the gaze is driving, so the eyes
are not being aimed at two things at once, and it fades back in when the driver
detaches rather than snapping.

`gaze()` returns a handle. `lookAt` is the one seam for aiming it, and it takes
five kinds of thing:

```ts
g.lookAt({ x: caretX, y: caretY }); // a point in client coordinates â€” a caret
g.lookAt(button); // an element: its centre, re-read as the page moves
g.lookAt("pointer"); // the cursor
g.lookAt("rest"); // its own centre, held: deliberately not looking
g.lookAt(null); // nothing â€” the eyes ease home and the idle glance comes back
```

A driver starts at `null`, so `gaze(svg)` arms the layer and moves nothing until
it is aimed. `gaze(svg, { target: "pointer" })` is the cursor-following blobatar
most pages are after, and it is spelled out rather than assumed: constructing a
driver is not the same as deciding what it should watch.

`"rest"` and `null` are both "stop looking at that" and they are not the same
request. `"rest"` keeps the idle glance stood down, so the stillness reads as a
face choosing not to look; `null` hands the blobatar back to its own life with
the driver still attached. Neither is `stop()`, which is teardown: it removes
every listener and both properties, and the eyes snap rather than glide.

Passing an element is the one worth reaching for. The driver already re-reads
its own box on scroll, resize and its own resizes, so a watched element rides on
the same machinery and keeps its aim through all three â€” which is exactly the
pair of listeners a caller otherwise writes by hand around `getBoundingClientRect`,
and usually only one of them.

It follows the same rules as the rest of the motion layer, and for the same
reasons: nothing attaches under `prefers-reduced-motion` or without a fine
pointer, and both are watched rather than sampled once, so turning reduced
motion on mid-session detaches the driver. A settled blobatar under a still
pointer schedules no frames at all.

`blobatar/gaze` also exports the pursuit as pure arithmetic â€” `step`, with no
clock and no DOM â€” for renderers that solve frames out of order.

This is a large-size effect. On a 40px avatar in a list it is a fraction of a
pixel; it earns its place on the one big blobatar a page is about.

### React Native

There is no stylesheet on this platform and no `:hover` for one to key off, so
the motion layer is a second component rather than a prop:

```tsx
import { AnimatedBlobatar } from "@blobatar/react-native/animated";

<AnimatedBlobatar name={user.email} size={48} animate />;
```

`animate` is a boolean the app drives, defaulting to false. The always-on mode
is the only one a touch screen has, and *when* to run it is a question the app
can answer and a component drawn into a scroll view cannot. Turning it on or off
ramps over 400ms rather than cutting, and lands on exactly the still blobatar.

The loops are Reanimated worklets, so a screen full of blobatars animating at
once costs no React render per frame. `react-native-reanimated` and
`react-native-worklets` are optional peer dependencies needed only by that
subpath: `Blobatar` stays at the package root and links neither.

## Expressions

A pose the blobatar holds until you change it. Setting one morphs from whatever
it was wearing.

| pose        | reads as                                                    |
| ----------- | ----------------------------------------------------------- |
| `idle`      | the default â€” byte-identical to passing nothing              |
| `happy`     | tall arcs, lifted, tilted in parallel                        |
| `sad`       | small eyes dropped low, brows in                             |
| `mad`       | wide flat bars in a `\ /`, warm-tinted, trembling            |
| `surprised` | the only pose that grows the eyes â€” wide and lifted          |
| `wink`      | one eye shut, the other open                                 |
| `sleepy`    | level lids low over a sunk body                              |
| `smug`      | narrow and cocked â€” a head tilt, not a brow                  |
| `unsure`    | one eye squeezed, the pair barely moved                      |
| `scared`    | small, converged, shivering                                  |
| `love`      | narrow and drawn together, rose-tinted                       |
| `shy`       | small, low, converged, pale blush                            |
| `sick`      | wide bars slumped into a `/ \`, green-tinted, faint tremor   |
| `thinking`  | eyes at two heights, trading places â€” a loader with a face   |

Expressions are **imported as values, not named as strings**, so you ship the
ones you use and nothing else:

```tsx
import { happy, idle } from "blobatar/expression";

<Blobatar name={user.email} animate="always" expression={happy} size={64} />;
```

`thinking` is the one pose that keeps moving. It holds a staggered pair of eyes
and, with `blobatar/motion.css` loaded, seesaws them on a 900ms cycle â€” the
two-dot loader, drawn with the two dots a blobatar already has. Set it while you
are fetching and clear it when you are done; like every other pose it is a state
you hold, not an animation you fire. Without the stylesheet, or under
`prefers-reduced-motion`, it holds one frame of that swing, which still reads as
a creature with its attention somewhere else. Whatever it is waiting on still
needs to be announced somewhere real in your DOM â€” the face is decoration.

The same values work with `@blobatar/vue`; only the import of the component
itself changes.

The first expression you import costs about 340 bytes (the shared serializer and
bake, paid once) and each untinted one after it about 35. The four tinted poses â€”
`mad`, `love`, `shy`, `sick` â€” are the exception: the first of them pulls in the
OKLab colour path for about 720 bytes, and each tinted one after that costs about
60, because they share one walk with four targets. The whole roster is about 1.5
KB over `blob` alone; a consumer who imports none carries no pose code at all,
which is why `expression` is a value rather than a string.

**A state, not an event.** Nothing returns to `idle` on its own and there are no
timers. If you want a burst, schedule the clear yourself:

```ts
setMood(happy);
setTimeout(() => setMood(idle), 1200);
```

**Independent of `animate`, in both directions.** Without `animate` you get the
pose statically, which is why this works in the string API and under
`prefers-reduced-motion`. The _morph_ needs `animate`, because that is what puts
the blobatar in inline SVG where CSS can reach it. Setting `expression` never
turns `animate` on for you â€” that would silently flip a 400-blobatar grid from 400
`<img>` tags to 400 SVG trees.

```ts
blobatar(name, { expression: happy }); // static, posed, no morph
```

`idle` renders byte-identical markup to omitting the option, so adding this
moved no existing blobatar.

The pose moves parts the blobatar already has â€” eye scale, tilt, offset, a rigid
body shift, a tremor and a tint â€” and never adds a mark, so a blob grows no mouth
when it is happy. That ceiling is real and worth knowing before you reach for it.
`happy`, `surprised` and `wink` read unmistakably, because a shape nothing else
in the roster wears is doing the work. The rest read as clearly different from
idle and from each other, without announcing the emotion the way a mouth would:
`sick` is not going to read as nausea on its own, but you will never mistake it
for `sleepy`. Two capsules and a soft body only go so far, and every pose here is
separated from its nearest neighbour by three channels rather than one â€” never by
its tint alone, so the roster still works in greyscale. See
[docs/expression-spec.md](https://github.com/Alain00/blobatar/blob/main/packages/blobatar/docs/expression-spec.md) for what carries signal and
what does not.

Expressions are decorative and do not reach assistive technology: `title` names
who the blobatar is and does not change with the pose. Under reduced motion the
pose is adopted instantly at full strength â€” the morph is removed, the
expression is not.

## How it works

**One primitive carries the symmetric shapes** â€” the superellipse
`|x/a|^n + |y/b|^n = 1`. `n=2` is an ellipse, `nâ‰ˆ4` a squircle, `nâ‰ˆ5` a rounded
bar. Each quadrant is one cubic BÃ©zier whose control offset is solved so the
curve passes exactly through the 45Â° point; at `n=2` that yields 0.5523, the
standard circle constant. Four segments keeps a part at ~130 bytes of path data.

**A closed Catmull-Rom spline carries the organic ones.** Radii sampled around a
circle and joined into a loop, so a hash perturbing them by Â±16% produces
lopsided pebbles with no noise function. Catmull-Rom interpolates its points
exactly, which is what makes the radii mean what they say and keeps containment
predictable.

**Overlapping fills replace boolean geometry.** Clouds, suns and nubs are just
extra circles drawn in the same `<g fill>` behind the core. They union visually
for free â€” no path arithmetic, no clip paths, no element ids.

**Eye dimensions are fractions of the body radius**, not absolute units. Bodies
range from 22 to 38 units depending on how much room the decoration needs, and
absolute sizes would drift off a small sun while looking lost on a large round.

Colors are resolved from OKLCh to hex at render time rather than emitted as
`oklch()`, because server-side rasterizers largely do not support it and blobatars
get rasterized server-side constantly.

Whole blobatars land at 590â€“1060 bytes of markup.

## On blobatar.dev

- [blobatar editor](https://blobatar.dev/editor): Tune a blobatar by hand â€” silhouette, body, eyes, colour â€” and copy the trait overrides that reproduce it.
- [blobatar components](https://blobatar.dev/components): Ready-made interface built on blobatar: a presence avatar with unread and thinking states, an agent list, a user table and a group chat. Each one installs with the shadcn CLI.
- [blobatar docs](https://blobatar.dev/docs): How to call the blobatar avatar endpoint, what parameters it takes, how errors come back, and which package to install. No key, no account.
- [About blobatar](https://blobatar.dev/about): What blobatar is, what it guarantees about determinism, stability and contrast, and who maintains it.
- [Contact blobatar](https://blobatar.dev/contact): How to reach blobatar: issues and pull requests on GitHub, and an email address for security reports, wall removals and anything that should not be public.
- [Privacy at blobatar.dev](https://blobatar.dev/privacy): blobatar has no accounts and no profiles. What the site, the avatar endpoint and the wall each store, how long, and how to have a placement removed.
- [OpenAPI spec](https://blobatar.dev/openapi.json): the avatar endpoint as OpenAPI 3.1 â€” every parameter, its accepted values, and the error codes. Generated from the endpoint's own parser.
- [Sitemap](https://blobatar.dev/sitemap.xml): every indexable page here.