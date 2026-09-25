# Engineering reference (full detail)

**This is not the top-level instructions file — `CLAUDE.md` is.** `CLAUDE.md` was trimmed to
an index on 15 Sep 2026 because it had grown past 120,000 characters; everything that used to
live there in full is preserved here, verbatim, unabridged. `CLAUDE.md` states the rules too
easy to violate by not knowing them and points here for the reasoning, the history and
everything else. Where the two ever disagree about current deployed state, `CLAUDE.md` and
`wrangler.jsonc` win — this file can lag; `CLAUDE.md` is kept current on purpose.

Precedence below `CLAUDE.md`, above `contexts/engineering-history.md` (dated incident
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

- `contexts/stranded-research-and-pivot.md` (14 Sep 2026) — **the current strategy, and it
  outranks both the KB and this file wherever they disagree about what the product is for.**
  It carries the competitive research behind the pivot, the positioning, the pricing shape,
  the architecture decisions that follow from it, and the three stages. It says nothing about
  what is deployed; for that, this file and `wrangler.jsonc` still win.
- `contexts/Stranded-KB-v7.8.md` — the product and architecture knowledge base. Still
  authoritative for *engineering* decisions and the reasoning behind them, and its §15 "do
  not build" list still catches real mistakes. Its **positioning, pricing, marketplace
  stance and build order are superseded** by the pivot doc above. Parts of it are a dated
  historical record rather than current state — where it describes what is deployed, this
  file and `wrangler.jsonc` win.
- `contexts/llms.txt` — an index of Cloudflare Agents SDK documentation pages (the `llms.txt`
  format), used as a link reference into `developers.cloudflare.com/agents/`. always verify the theory by visiting this docs.
- `contexts/engineering-history.md` — the full incident write-ups for issues this file only
  summarizes below. Lowest precedence: a historical record, not a decision source. Follow a
  "full detail in engineering-history.md" pointer when you need the forensic trail; otherwise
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

It runs **light and dark, light by default (8 Sep 2026; was dark by default), with a toggle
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
build detail (test counts, exact call sites): `contexts/engineering-history.md`.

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
it. Full narrative: `contexts/engineering-history.md`.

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

**Open beta is stated on the hero and highlighted on `/terms` (10 Sep 2026).** A bordered chip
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
that taught "copy follows verification, not code landing"): `contexts/engineering-history.md`.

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
check. Full narrative: `contexts/engineering-history.md`.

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
than spinning forever against a collision). Full narrative: `contexts/engineering-history.md`.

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
`contexts/engineering-history.md`.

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
narrative: `contexts/engineering-history.md`.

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

Four fixes, detail in `contexts/engineering-history.md`: `rejectUnsafeVendorUrl` (its own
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
`contexts/engineering-history.md`.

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
narrative: `contexts/engineering-history.md`.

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
`contexts/engineering-history.md`.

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
built on the same fan-out. Full narrative: `contexts/engineering-history.md`.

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
nouns would reject real facts too. Full narrative: `contexts/engineering-history.md`.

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

**Positioning this rests on (owner, 25 Sep 2026): we are not a marketplace.**
Builders bring their own customers - they built a vertical agent for a niche
they know, and their own audience trusts them more than a directory. The
pitch is print-on-demand: they bring the buyers, we only earn when one turns
up. That is why the wallet is only drawn on per active customer, and why the
payment wall says so in one line.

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

- `Stranded-KB-v7.8.md` is versioned and self-describing — the top of the file lists what
  changed vs. v7.7/v7.6/etc. Where it conflicts with older reasoning, the newest version
  wins. Section numbers (e.g. §9a.6, §14a.3) are referenced throughout the doc and above;
  use them to jump to the relevant section (`grep -n '^## ' contexts/Stranded-KB-v7.8.md`
  to list all sections).
- §17 "Open decisions" tracks what is still undecided (e.g. product name/domain, which
  bucket-A tool ships first, credential encryption scheme) versus closed (marked
  `~~struck~~` with **CLOSED**). Don't silently make a call on an open decision that's
  flagged as blocking — surface it.
- `llms.txt` is a link index into Cloudflare's Agents SDK docs, not embedded content — fetch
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
