# Engineering history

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
