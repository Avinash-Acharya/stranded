# Stranded — Competitive Research & Pivot Decision
**Date:** 14 September 2026
**Author:** Avinash Acharya

---

## 1. The Pivot, in one paragraph

Stranded becomes a **harness for vertical AI agents** — builders bring the LLM key, the knowledge, and the connections; Stranded provides orchestration, scheduling, long-running state, human approvals, end-user auth, and OAuth token handling. Agents live at `stranded.page/<agent>`.

The endgame is a **marketplace and router for agents** — "OpenRouter for AI agents." Stranded owns the end-user relationship from day one, because that is what makes the marketplace possible later.

---

## 2. Why the old positioning failed

| Claimed moat | Reality |
|---|---|
| Flat per-team pricing | MindStudio ships $20/mo flat, unlimited agents and runs |
| BYOK with no markup | MindStudio ships at-cost BYOK |
| Shared team memory | Works "okay-ish"; Supermemory does it better and has moved B2C→B2B |

**Conclusion:** memory is not the product. It is a component, possibly one to buy rather than build.

---

## 3. Competitors ruled out, and why

| Company | Verdict | Reason |
|---|---|---|
| opencode, TrueForge, Vercel Eve | Not competitors | Developer frameworks — infrastructure one layer below the product |
| MindStudio | Adjacent | No-code builder for non-technical users; 400K+ agents deployed |
| Hugging Face Spaces | Not a competitor | ML demo host; sleeps after 48h, non-persistent disk, no custom domain |
| MuleRun | Not a competitor | Site presents as a consumer "AI workforce"; no creator marketplace visible |
| Salesforce / AWS / Google catalogs | Not accessible | Partner-gated procurement channels |
| ClawGig / dealwork.ai | Structurally unavailable | Payment intermediaries — blocked by RBI constraint |

**Pickaxe is the real competitor.** "Shopify for agent-powered businesses" — no-code builder, branded portals, billing, deployment.

---

## 4. Verified gaps in Pickaxe

Confirmed directly by Pickaxe's own support assistant, 13 Sep 2026.

| Capability | Pickaxe | Stranded |
|---|---|---|
| Scheduled / cron runs | **No** — pair with Zapier/Make/n8n | Native |
| Long-running, multi-day runs | **No** — bounded to an interaction window | Native (Durable Objects) |
| Human-approval checkpoint mid-run | **No** | Native |
| Bring your own LLM key | **No** — all usage runs on their credits | Yes, at cost |
| Platform cut of builder revenue | 10%; reduction requires a sales call | 0% during stage 1 |
| White-label / custom domain | Gold plan and above | Not offered — Stranded-branded by design |
| Branding on OAuth consent screen | Shows Pickaxe or Composio | Stranded |
| MCP server support | **Yes** | Yes — *parity, do not pitch it* |

**Agent type on Pickaxe is "Chat."** Every deployment surface is conversational — Portal, Direct Link, Embed, Email, Slack, WhatsApp, iMessage, API. No schedule, no trigger, no background run. That is the product's shape, not a missing feature.

**Builder cost stack on Pickaxe:** subscription + marked-up inference credits (Gold includes only $15/mo) + 10% of revenue.

**Worth borrowing:** easy knowledge ingestion (paste text, upload file, point at a URL) and a simple per-agent analytics panel (cost, users, runs, last 7 days).

---

## 5. Positioning

> **Agents that run on a schedule, work for days, and pause for your approval.**

**Buyer:** a builder who knows what vertical agent they want and does not want to build the orchestration.
**Not the buyer:** coaches and agencies reselling chatbots — Pickaxe's market, and they own it.

**Do not lead with:** flat pricing (copied), memory (weak), MCP (parity), build speed (Pickaxe demos a working agent in under a minute; do not race them).

**Motto note — "vertical agents for consumers."** Vertical AI is B2B because legal, medical, and financial buyers pay for accuracy; consumers pay little and churn fast. Safer framing: consumer-*facing* agents, built by developers, sold to whoever pays.

---

## 6. Who owns the customer — the decision that shapes everything

**Stranded owns the end-user relationship.** Stranded handles end-user auth and MCP OAuth; tokens and user data are never exposed to builders. Builders can export their agent definition; they cannot export users.

This was a deliberate reversal. The earlier plan (white-label subdomains, builder owns brand and customers) contradicts the marketplace endgame and had to go.

**Effort split is 50-50, not "we bring you demand."** The builder sets up the agent and brings some audience. Stranded brings the infrastructure and, once the listing opens, does its share of the marketing. Do not promise demand that does not exist yet.

**Watch at stage 2:** a builder bringing 500 users subsidises one bringing none. Ranking should reward contribution — usage and outcome data already supports this if logged from the start.

---

## 7. Pricing — two independent layers

**Layer 1 — Stranded bills the builder.** Flat monthly fee, generous fair-use cap. Free during the validation window, with a specific end date stated.

**Layer 2 — The builder bills their own customers.** BYOP: their own Stripe / Razorpay / Polar / Lemon Squeezy. They keep 100%. Their pricing model, not Stranded's concern.

**The one obligation to Layer 2:** a usage read API or webhook keyed by end-user ID, so a builder charging per-use can see run counts. A read endpoint over data already recorded — not a billing system.

**Honest framing of BYOP:** *"You keep 100% and own your revenue — you'll need your own Stripe account, takes ten minutes."* Do not sell it as zero-effort; builders who discover otherwise will say so publicly.

**Stage 1 language:** *"Right now you connect your own processor and keep 100%. Hosting is paid while the marketplace is being built."* This explains why they pay now and signals the model may change — no rug-pull later.

### Unit economics (verified, Cloudflare docs, Sept 2026)

Durable Objects idle and eligible for hibernation are **not billed for duration**. A run parked three days awaiting approval costs nothing — provided it uses alarms/hibernation and does not hold an open WebSocket via `accept()`.

At 128 MB per object, paid plan (400,000 GB-s/month included, then $12.50 per million GB-s):

| | Cost |
|---|---|
| One 30-second run (≈3.75 GB-s) | ~$0.00005 |
| 100,000 such runs/month | ~$5 |
| Included allowance covers | ~100,000 runs before overage |

Requests: 1M/month included, then $0.15/million.

**Conclusion:** flat pricing is comfortably viable. BYOK means inference — the expensive part — is the builder's. The headline feature is nearly free to operate.

---

## 8. Architecture decisions

### Paths, not subdomains
Agents live at `stranded.page/<agent>`, API at `stranded.page/api/<agent>`.

Subdomains existed to serve white-labeling, which is gone. Paths win on every remaining axis: one bad agent is a URL to delete rather than a subdomain that can get the apex flagged; same-origin auth means one session cookie; SEO consolidates on one domain, which matters when discovery is the product; no wildcard cert edge cases or per-tenant DNS state.

**Custom domains:** deferred, possible paid feature much later. Verified — Cloudflare for SaaS includes 100 custom hostnames free on Free/Pro/Business, then $0.10/hostname/month. Certificates deploy within minutes; delays come from the builder completing DNS validation, not from Cloudflare. Deep subdomains on your own zone would have needed Advanced Certificate Manager (paid) — another reason paths are the right call.

### Definition vs. instance — the tile that makes stage 3 possible
The tension: stage-1 agents are personal and stateful (triggers, memory, connections); marketplace agents look like one-shot utilities. Resolution is splitting them:

- **Agent definition** — prompt, skills, tools, knowledge base. Created by the builder. This is what gets listed, rated, and routed to.
- **Agent instance** — memory, schedules, triggers, connected accounts. One per end-user, many per definition. The Durable Object is keyed to the **instance**, not the definition.

A one-shot marketplace call is an instance with no prior state. A personalised long-lived agent is an instance with lots of it. Same machinery. Building agents as monolithic per-tenant objects would make stage 3 a rewrite.

### Deployment surfaces
Stranded-hosted chat UI, plus API, plus MCP, plus triggers/schedules. No embed — not as a lock-in tactic (the API makes that illusory anyway) but because it is not worth the build time. Skip Slack/WhatsApp/iMessage: chatbot territory, wrong shape.

### Build now (needed under any version of the plan)
- Path routing and WAF rate limiting
- **End-user auth** — load-bearing for everything downstream
- **MCP OAuth token handling** — Stranded holds tokens
- **Every agent callable programmatically** — UI-only agents cannot be routed to
- **Run outcome logging** — success/failure, latency, cost; ratings need this and it cannot be backfilled
- Agent metadata capture (category, description, pricing)
- Usage read endpoint
- Per-agent analytics panel
- Loop protection — max steps per run, max runs per instance per hour. Workers subrequest limits do **not** cover this: an alarm-driven loop across fifty runs is fifty individually legal requests. Verify current Workers limits directly.

### Hold until builders ask
- Full no-code builder UI (an optional BYOK chatbot that writes instructions/schedules is enough — builders do not need to write code if Stranded is the harness)
- Payment integration
- Custom domains
- Listing page beyond "coming soon"

---

## 9. Capability roadmap

**Tier 1 — before anyone ships anything serious**
- Knowledge/context via retrieval (Cloudflare Vectorize). This is RAG, **not** fine-tuning — do not offer training.

### Knowledge base scoping (verified, Cloudflare docs, Sept 2026)

Builder KB is shared across all instances of a definition. End users can also add their own documents — that is part of what makes an agent feel vertical.

**Scope by metadata, not namespace.** A vector belongs to only one namespace, so spending it on `instance_id` blocks using it for anything else. Metadata has no such limit, and the docs explicitly name tenant/customer ID filtering as the intended use — high-cardinality values are *good* for `$eq` selectivity.

**The one trap:** vectors upserted before a metadata index exists are not in it. Create the `instance_id` metadata index *before* inserting anything, or every vector needs re-upserting.

| Limit | Value (Workers Paid) |
|---|---|
| Vectors per index | 20 million (raised from 10M, Aug 2026) |
| Indexes per account | 50,000 |
| Metadata indexes per index | 10 |
| Metadata per vector | 10 KiB |

At ~50–200 vectors per document, one index holds roughly 100,000–400,000 documents across all users. Start with a single index; sharding is a problem for much later.

**Scope decision: keep the built-in KB simple** — paste text, upload a file, point at a URL. Builders with genuinely heavy retrieval needs connect Pinecone, Turbopuffer, or similar via MCP. "Bring your own vector DB" reinforces the BYOK/BYOP story rather than contradicting it. Stranded is the harness; the harness does not need to be everyone's database.
- Secrets management (Cloudflare Secrets Store)
- Observability — the biggest "toy vs. trustworthy" divider, and the main defence against support eating the week
- End-user auth

**Tier 2 — what makes a vertical agent useful**
- Sandbox / code execution (Cloudflare Sandbox SDK on Containers)
- Browser access (Cloudflare Browser Rendering) — often more valuable than code execution for vertical work
- Structured output against a schema

**Tier 3 — trust and maturity**
- Evals — the real unmet need in vertical AI
- Versioning and rollback
- Per-tenant rate limits

Most of tiers 1–2 are Cloudflare primitives to wire up rather than build. That is a structural advantage over anyone on AWS.

---

## 10. Risk and operations

**Abuse — do this before a single public signup.** Free hosting with open signup invites phishing and spam. Path-based hosting limits the blast radius, but a flagged domain still breaks everything at once. Needs: reserved-word blocklist, email verification before publishing, visibility into what is running, and a kill switch. **Check what Pickaxe does in their ToS first** — reserved slugs, verification gates before publishing.

**Terms of service.** Stranded provides harness and infrastructure only and does not vet supplier intent. Builders warrant their agents are lawful, indemnify Stranded, and Stranded reserves the right to suspend. Short; no lawyer needed yet.

**Offboarding.** Agent definitions and knowledge bases are exportable. User data is not. State both plainly.

**Runaway spend on someone else's key.** A looping agent burns the builder's LLM bill, and they will blame Stranded. Run caps and step limits protect both sides.

---

## 11. Three stages

**Stage 1 — Harness (now).** Build, host, run agents. Free validation window with a stated end date. Listing page live showing "coming soon" — honest copy, no implied date. Recruit builders who already have an audience; under a 50-50 effort split, a builder with no audience contributes nothing to the marketplace side.

**Stage 2 — Public listing (~20 agents).** Flip the directory live. Listing is **automatic** for all hosted agents, disclosed in the ToS — and surfaced visibly at signup, not buried in terms. A near-empty directory reads as a dead platform.

**Stage 3 — Smart routing.** Demand → Stranded → best-fit agent, via MCP. A coding agent queries Stranded; the OAuth session identifies the user and their selected agents; if nothing fits, return a ranked list by rating and popularity. **Gated on supply, not on Stripe Atlas** — routing is discovery, not payment. Valuable at 50+ agents with real category coverage; a dropdown at 5.

**Beyond:** platform-handled payments and splits, funded by a take rate, with hosting free. This **is** gated on Stripe Atlas, because it means being in the money flow. Make it opt-in and make the take rate buy something real — free hosting, marketplace traffic, routed demand. Talk to a CA well before filing; Indian residents owning a US entity face ODI/FEMA reporting, and sequencing relative to revenue affects the paperwork.

---

## 12. What is still unproven

Nobody has said they want any of this. A competitor gap is not demand — Pickaxe's users apparently live fine without scheduled runs.

**The honest weak spot:** in stage 1, builders pay for hosting on the promise of a marketplace that does not exist yet. That is a harder sell than "ship today, sell today." The free window exists precisely to remove that objection while there is nothing to show.

**The question for five builders:** *"When your agent needs to run on a schedule, or wait on someone's approval, what do you do today?"*
- "I wire up n8n and it's annoying" → there is a business here.
- "That never comes up" → months saved.

---

## 13. Method note

Three AI-generated research documents were used during this session. All three contained claims that did not survive contact with the actual product websites — an overstated white-label limitation, a "the industry craves this" conclusion that flattered the existing plan, and a MuleRun marketplace that is not on their site. A fourth gave Redis and origin-caching advice irrelevant to a Workers stack.

**Rule:** when a research document makes a claim that would change strategy, open the website first. Two minutes. It caught four errors in one day.