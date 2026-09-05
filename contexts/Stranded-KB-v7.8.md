# Stranded — Knowledge Base v7.8

**Status:** Active. Supersedes v7.7 and everything before it. v6 remains the architecture
reference (Durable Objects, Blueprints, gateway, schema). **Where v7.8 and anything older
conflict, v7.8 wins.**

**Change in v7.8 — Composio removed. Not a dependency, not an option, not implemented:**

1. **Full removal, not a demotion.** v7.2–v7.6 progressively demoted Composio to an
   optional BYO adapter for one narrow bucket. **v7.8 removes it entirely** — not
   economically useful at our scale. No account, no BYO path, no code path. §8 rewritten.
2. **Tool connectivity is two buckets, not three.** Bucket C (public consumer OAuth — a
   random person connecting their personal Gmail with no admin) is **out of scope**, not
   "deferred to a vendor." Our buyer has admins; bucket A + bucket B + vendors' own MCP
   servers cover them. §8.2.
3. **Pricing consequence, stated plainly: tools are no longer a tier lever at all.** Free,
   Pro and Scale now offer identical tool connectivity. They never should have been sold on
   tools — the upsell was always agents, people, runs and control (§11a.4) — but the row
   is now honestly identical instead of nominally different. §11a.1.
4. **§0 deleted.** It was a countdown to buy a Composio plan before a price change. There is
   nothing to buy.
5. **Open decision #11 closed.** "Does Composio remain a first-party path at all?" — No.
6. **The general rule survives, detached from the vendor.** Never let a third party's
   per-unit meter sit under a flat rate we publish. That is now a standing rule about *any*
   vendor, proven once, not a Composio-specific scar. §4.2.

**Amended in place, Aug 2026 (post-v7.8, no version bump — same convention as every other
dated correction already inline in this doc) — the prebuilt-agent strategy is retired:**

1. **§13's "one prebuilt agent, bucket A, zero configuration" resolution is retired, not just
   its Sentry candidate swapped for another.** `sentryTriageDigest` — the seeded daily-digest
   task that used to exist on every team's `agent_default` before a human ever touched
   onboarding — is gone, and nothing replaces it as a *seeded* default. Driven by repeated,
   explicit, escalating user instruction across several sessions against any agent, tool, or
   task existing before the user creates it themselves — a silently-materialized agent (or one
   auto-carrying a Sentry credential/task the user never pasted) reads as a trust violation,
   not a convenience. New §13a records the correction in full; §17 decisions #1 and #3 are
   reopened accordingly, not left reading as closed.
2. **Onboarding is now chat-driven, not a static form sequence.** LLM key → a real
   conversation with the agent (the same `propose_config`/`BUILDER_MODE_INSTRUCTIONS`
   mechanism §14 item 7's chat-editing already uses for any unconfigured agent, not a second
   onboarding-only code path) → editable name → connect only what that conversation actually
   named as needed → done. Every step after the LLM key is skippable; skipping all of them
   still yields a real agent with just a key and a model, never a silently seeded tool or
   task. §13a.
3. **Sentry is no longer a bucket-A (pasted token/org/project) credential.** It moved to
   the same "paste any MCP server URL" path every other MCP vendor without a registered
   platform app uses (§8.4) — Sentry publishes its own remote MCP server, so there was never
   a reason to hand-maintain a REST client and a bucket-A form for it. **Bucket A is IMAP-only
   now** (§8.2b unchanged) — §14c row 10 corrected, §17 decision #3 reopened.
4. **The primary agent's non-deletability is now stated in the product, not just implied by
   the routing.** Every chat/approval/MCP route still addresses `agent_default` by its fixed
   name (§9b.1, §14a.4), so it was never actually deletable on its own — `/agents/:name` now
   says so explicitly instead of just omitting the button. §13a.
5. **A real offboarding-order bug fixed: destroy the agent DOs before deleting the D1
   `organization` row, never after.** §14c row 14b previously described (and had verified) the
   old order — archive → D1 delete → DO `destroy()` — which has a real failure mode: a stuck
   DO left the team's D1 row already gone while its agents were still live, so the error
   message's own advice ("the team was left intact, retry") was false — there was no team left
   to retry through, since `member` rows had already cascaded away with `organization`. Fixed
   by moving `destroy()` before the D1 delete, so a failed destroy leaves D1 (and the owner's
   ability to retry) untouched — the actual point of the archive/destroy split (§9c.5, §14c
   row 14b corrected).

**Amended in place, Aug 2026 (post-v7.8, no version bump) — three live-caught bugs from a real
custom-vendor OAuth connect, plus one grounding fix:**

1. **§8.4a's OAuth callback routing description was stale — rewritten to match the code, which
   had already moved off the KV namespace it still described.** The mapping now lives on
   `PlatformDO` (read-after-write consistent, unlike KV's eventual consistency) and carries
   `agentName` alongside `teamId`, not just `teamId` — the old `teamId`-only shape silently
   only worked for the first agent connected to a given vendor.
2. **A `CREATE TABLE IF NOT EXISTS` does not retroactively add a column to a table that
   already shipped to production.** `oauth_callback_routes`' `agentName` column (above) never
   actually landed on the live `PlatformDO` singleton until an explicit `ALTER TABLE ... ADD
   COLUMN` backfill was added — a general rule for every DO-SQLite table in this codebase, not
   specific to this one table. §8.4a.
3. **A pasted OAuth client id/secret (`secretSource: "team"`, §8.7) must be durably persisted
   at connect time, not just stashed in memory for the initiating request.** The OAuth
   callback is a separate request that can land on a freshly-woken DO instance — an in-memory-
   only stash left it with no way to recover which client id/secret to use, a 100%-reproducing
   failure on every custom "OAuth app" vendor connect, not a rare race. §8.4a.
4. **A new always-on guardrail against presenting unverified vendor-search results as
   identity fact.** Live-caught: an agent asked to confirm "is this my GitHub account" ran a
   name search instead of an authenticated identity call and presented a stranger's profile as
   the user's own. §16.
5. **Same guardrail extended to self-described tool capabilities.** Live-caught, same day: an
   agent contradicted its own earlier, correct, read-only-GitHub answer with a generic,
   ungrounded "full write access" claim later in the same conversation. The fix answers only
   from the tool's actual current tool list and refuses to silently contradict an earlier,
   narrower answer in the same conversation. §16.
6. **Dark/light vendor logo variants for admin-added vendors**, `platform_vendors.logo_url_dark`
   / `logo_url_light` (PlatformDO), fixing an unrelated silent bug found in passing: the
   admin-vendor-edit endpoint's full-row upsert always overwrote the stored logo back to
   `null` on every unrelated field edit, because the caller had no way to know the current
   value and always sent `logoUrl: null`. §8.7.
7. **§4.4's "seats, invites, audit, admin" row, filled in.** The Team page's "our team" column
   was aspirational until now: members carry a **per-team-unique** display username (unique on
   `(organizationId, username)`, not globally — the same person can hold a different handle on
   a different team), gated for every existing member (not just new signups) by a full-app
   blocking screen until set. Owner/admin can remove a member or edit a member's role from the
   same page; both are thin UI triggers over better-auth's own `removeMember` /
   `updateMemberRole` endpoints, which already enforce the rules that matter server-side (an
   admin can't grant or touch the `owner` role; the org's last owner can't be removed or
   demoted away). Superseded in part by item 11: `owner` is no longer grantable *at all*.
8. **Team *creation* capped at one per user — deliberately not the same rule as "how many teams
   can this user belong to."** A user may be a member of any number of teams (someone else
   invites them in); only running `/organization/create` a second time is refused. better-auth's
   built-in `organizationLimit` counts total
   memberships, which is the wrong axis for this rule, so it's tracked as its own thing instead:
   `organization.createdBy`, set once by a new `beforeCreateOrganization` hook and never
   reassigned. ~~Existing pre-migration organizations have no recorded creator, so the cap
   only binds going forward, not retroactively.~~ **That hedge was the bug — see item 13.**
9. **Invite-link redirect bug, live-caught: an unauthenticated visitor following an invite link
   to a *second* team lost the invite and landed back on their existing team instead.**
   `/accept-invite` correctly sends them to `/login?next=/accept-invite?id=...` (or the
   `/signup` equivalent) when not signed in, but neither page ever read `next` — both
   hardcoded `callbackURL: "/org"`. A returning user with exactly one existing membership gets
   that team auto-activated by auth.ts's own session-create hook, so `/org` rendered *that*
   team and the invite was never seen, let alone accepted. Fixed by forwarding `next` (same-
   origin-only, open-redirect guarded) through both pages into `callbackURL` /
   `newUserCallbackURL`.
10. **Inbound MCP (§14 item 6) verified live end-to-end against production, not just unit-
    tested — a real MCP client (`@modelcontextprotocol/inspector`) driven through the full
    chain: Google OAuth → better-auth's `mcp` plugin token issuance → `api/mcp/route.ts`'s
    per-request D1 membership/role lookup → signed capability token over the service binding
    → `agent`'s tool execution. `tools/list` matched source exactly (`recall`, `get_activity`,
    `run_agent`, `get_task`).** One thing confirmed already-correct, two real gaps found, one
    suspected gap ruled out:
    - **Already correct, confirmed by reading the code:** role/membership is re-resolved fresh
      from D1 on every single MCP call, keyed only by the token's `userId` — never trusted from
      a stale claim. A demoted or removed member is cut off on their next call, not at token
      expiry.
    - **Real gap, open:** `oauth_access_token` (schema.ts) has no `teamId` column — the token is
      bound only to `userId`. Because membership is re-checked live (above), a removed member
      is cut off immediately, but if later added to a *different* team, that same unrevoked
      token would silently start serving the new team's data with no re-consent screen shown.
      Nothing deletes a user's tokens on `removeMember` either. **Todo:** add `teamId` to
      `oauth_access_token`, set once at consent and never re-derived, checked on every call;
      delete tokens on removal as belt-and-braces.
    - **Real gap, open:** a zero-membership account hitting `/api/mcp` gets a bare `400
      {"error": "...must belong to exactly one team..."}` with no path forward — confirmed live
      with a fresh Google account. For §5.1's "distribution thesis" channel, a brand-new user's
      *first* touch being an MCP connection is exactly the case this stranded. **Todo:** a real
      message/next-step instead of a bare 400. No `create_agent` MCP tool though — same
      reasoning as the standing decision not to build `create_task` ahead of a second real use
      case.
    - **Suspected gap, ruled out on closer testing:** "zero agents" first looked like a live
      product gap from a local-dev pass, but was a local-fixture artifact — production's real
      Dev Team has a working agent (confirmed live: ran a real Sentry sweep on request). The
      sharper finding instead: `recall` against that same production team returned "(nothing
      found)" despite the agent's real activity — nothing has crossed the §9a.6 four-rules
      memory-write bar yet, so "ask your coding agent what the team decided" (§5.1) has no
      content behind it on the one real team that exists. **Todo, bigger:** find out why real
      agent activity (e.g. the Sentry checks above) hasn't produced a memory write, before
      leaning on `recall` as the front door.

    A near-complete webhook-triggers implementation plan (channel 3, §5.1) was drafted this
    same session, then explicitly parked in favor of this verification pass instead — cheaper
    to find the real gaps in the one distribution channel already built than to ship a second,
    unproven one. Revisit webhooks after the two open todos above.

11. **Exactly one owner per team, and a team switcher in the shell — the two halves of "one
    account, several teams."** Item 8 capped *creating* teams at one per user but left the
    multi-membership case half-built in the UI: the only place a second team ever surfaced was
    `/org`'s "Pick a team" screen, which renders only when the session has **no** active org,
    so once one was active there was no way back to the others short of clearing the session.
    A switcher now sits in the app shell (desktop sidebar and mobile menu) where the team name
    already was, listing every membership. Switching is a **hard navigation to `/overview`**,
    not a client-side refetch — every page reads `/api/team/*` against the session's
    `activeOrganizationId`, several hold that result in component state (approval counts,
    member list, agent lists), and `/agents/[name]` is keyed to an agent name that need not
    exist in the team being switched into. (A `setActive` was briefly added to `/accept-invite`
    on the theory that accepting left the old team active — wrong, and worth recording so it
    isn't "fixed" twice: better-auth's accept endpoint calls `adapter.setActiveOrganization`
    itself after creating the member, so a user who accepts an invite already lands in the team
    they just joined.) The switcher offers "New team" only
    to a user who hasn't yet created one: the cap would refuse the second create anyway, and
    offering a button then refusing it is worse than not offering it.

    **Invite links are copied, not read.** There is no mail infrastructure yet (item 7's
    `sendInvitationEmail` only logs), so the invite link is the delivery mechanism and it was
    previously rendered as bare text — and as a *relative* path (`/accept-invite?id=…`), which
    people pasted into chat where it resolved against nothing. Each pending-invitation row now
    carries a copy-icon button that writes the absolute URL to the clipboard, origin taken from
    `window.location.origin` at click time (right host in dev and production, and never touched
    during SSR). Nothing has to expire or delete the link on acceptance: better-auth flips the
    invitation to `status: "accepted"` and the list only renders `pending`, so the row — the
    only place the link exists — disappears by itself. Worth knowing before treating a copied
    link as a secret: `acceptInvitation` rejects any session whose email doesn't match the
    invitation's, so a forwarded link is useless to a third party.

    **Owner is now an identity, not a grantable role.** A team has exactly one owner — whoever
    created it — and everyone else is `admin` or `member`. better-auth stops an *admin* from
    minting owners but deliberately lets an owner promote a second one; two new
    `organizationHooks` close both doors it leaves open: `beforeUpdateMemberRole` (promotion)
    and `beforeCreateInvitation` (inviting straight in as `owner` — the invite endpoint accepts
    any role string regardless of what the UI's picker offers). The role picker on `/org` drops
    its `owner` option and the owner's own row is never editable. Consequence to be aware of
    before it bites: **there is no ownership-transfer path now.** `organization.createdBy`
    (item 8) and the `owner` membership can no longer diverge, which makes the "deliberately
    not current owner" hedge in item 8 moot in practice — but if transfer is ever wanted, it
    has to be built as its own explicit endpoint that moves the role atomically, never by
    re-opening `updateMemberRole` to `owner`.

12. **Live-caught: a `propose_config` confirm-card offered "Confirm" again after a page
    reload, on a proposal already applied — and on a new-agent proposal, clicking it created a
    second agent.** The card's entire notion of "already saved" was React state
    (`useState<SaveState>`), while the transcript it renders from is durable, so every reload
    rebuilt the card in its initial `idle` state. This is the same duplicate-creation bug a
    2026-08-28 fix already closed for repeat clicks *within* one session (the card remembers
    the agent it created, so Retry re-saves instead of re-creating) — reopened by the reload
    path, because that memory died with the component. **The general lesson, worth applying
    before it recurs: any "this action already happened" signal attached to a durable
    transcript has to be as durable as the transcript.** Chat here is not a view over
    ephemeral state; it is a view over DO SQLite that outlives every browser tab.

    Fixed with an `applied_proposals` table (`tool_call_id` primary key) on the **chat
    agent's** DO — deliberately not the agent that got configured, because for a new-agent
    proposal those are different objects and the created agent's real, possibly
    uniqueness-suffixed name is exactly what a reload has lost. Written by the same PATCH that
    does the config write (extra `proposalToolCallId`/`proposalChatAgent` fields) rather than a
    follow-up call, so the record cannot be lost between a successful write and a failed second
    request — which would land straight back in the bug. `ON CONFLICT DO NOTHING`, not
    `REPLACE`: after a partial failure (create succeeded, PATCH did not) the first application
    is the one that happened. Read back once per chat load via
    `GET /api/team/agent/:name/applied-proposals`; a failed read degrades to the old behaviour
    rather than to a worse one. Onboarding's copy of the card is wired the same way and matters
    more, since its proposals are the ones that create agents.

13. **The one-team-per-user cap (item 8) bound nobody, and "New team" kept showing to owners
    who had already used their create. A migration hedge written as a footnote turned out to
    be the whole behaviour.** Item 8 recorded that pre-migration organizations have no
    recorded creator "so the cap only binds going forward" — true, and worth much more
    attention than a closing sentence. Confirmed by querying production D1 rather than
    reasoning about it: `created_by` is **NULL on every organization that exists**, so the
    `beforeCreateOrganization` check matched nothing and every owner could create a second
    team. One test account (`orga-owner@stranded-test.dev`) had already done exactly that —
    "Org A Team" *and* "Org A Second Team" — which is the proof the rule was never live.

    The fix is a second signal rather than a data migration: **an `owner` membership
    anywhere** counts as "already created a team", checked alongside `createdBy`. That is
    true for pre-migration rows too, since a creator has always been written in as `owner`.
    It is only sound because item 11 made owner non-grantable — nobody can be made an owner
    of a team they didn't create, so an owner membership cannot be a false positive. **If
    ownership transfer is ever built, this must be revisited:** the two signals would
    diverge and `createdBy` becomes the truthful one again. Both are kept, so new
    organizations keep recording an exact creator.

    Two process notes worth keeping, because this failure had nothing to do with the logic
    being wrong:
    - The check was correct code against columns that were empty. **A rule that reads
      existing data needs to be run against that data before it is called done** — the query
      that found this took one command.
    - The UI half derived its answer from `organization.createdBy` on the client, which made
      the button silently inherit the same empty column. It now asks
      `GET /api/team/can-create`, which runs the *same predicate the hook enforces*
      (`lib/team-creation.ts`), so the button and the server cannot disagree by
      construction. `/org/new` asks it too, so typing the URL isn't a way around it.

14. **Live-caught: the chat transcript labelled every user message with the *viewing* member's
    own handle.** On a team of more than one person, everyone's messages read as though the
    reader had sent them — a shared transcript misattributing half of itself. Not a display
    slip so much as a missing field: the chat transport carries a role (`user`/`assistant`)
    and nothing about who sent it, so the UI had only one identity available and used it for
    every bubble. The previous fix in this area ("show the viewer's own username instead of
    the literal `user`") made the label look right for a solo team and made it confidently
    wrong for a real one.

    Sender is now stamped in `onChatResponse`, server-side, from the same `currentUserId` the
    activity log is already attributed with, and written back onto the message with
    `addMessages(…, { mode: "upsert" })`. **Deliberately never from anything the client
    sends** — otherwise one member could label a message as another, which is §16's "treat
    what arrives as data" applied to identity rather than to fetched text. A scheduled turn's
    synthetic user message gets `SCHEDULER_ATTRIBUTION`, matching its activity row instead of
    pinning a robot's prompt on whoever chatted last. Messages stored before this have no
    stamp: they fall back to a plain `user`, except on a one-member team where there is only
    one possible sender.

15. **Live-caught: every write control on Connections and the agent page rendered for plain
    members.** The routes behind them were all owner/admin gated server-side (the agent Worker
    re-derives role from the capability token — the real enforcement point), so nothing leaked
    and nothing could actually be removed. But "Disconnect", "Remove", "Change key" and
    "Archive agent" were live buttons whose only possible outcome was a 403: the product told
    every member they could take the team's tools and model keys away, then refused. Fixed by
    hiding the controls a member's role can't use and saying why, on `/connections`, on
    `/agents/:name`, and in the per-agent vendor-connections card.

    **One real hole found while checking, not just a UI mismatch:** `POST
    /api/team/credential` was ungated — commented as deliberate, "for onboarding" — while its
    own DELETE and every sibling route was owner/admin. Storing a key over the team's existing
    one is the same power as deleting it, so a member could overwrite the default LLM
    credential every agent falls back to. Now gated on both sides; safe because onboarding is
    itself owner/admin-only (`POST /api/team/agent/primary` is gated, so no legitimate caller
    was ever a member). **The pattern worth remembering: the exception written into a comment
    as temporary was the one route with the hole.**

16. **The owner/admin permission model was advisory, not enforced: `/debug/*` on the agent
    Worker walked around all of it.** Found by auditing rather than by a failure. Thirteen
    dev-aid routes sat behind `resolveIdentity()` alone — which verifies the capability
    token's signature and **reads no role** — on a Worker that is publicly reachable by
    design (the browser opens its chat WebSocket straight against it, §14a.2). `web`'s
    `GET /api/agent-token` hands any signed-in **member** a real token, correctly, because a
    member needs one to chat. With it, a member could:

    - `POST /debug/credential` — overwrite the team's LLM key (the same power as the gated
      DELETE, and around the gate added to `POST /api/team/credential` the same week);
    - `POST /debug/mcp/disconnect` — drop a vendor connection;
    - `POST`/`DELETE /debug/team` — write or purge team memory outside §9a.6's four-rule
      write path *and* its conflict-approval flow;
    - `POST /debug/message` or `/debug/approved-turn` — run a turn, around the `run_agent`
      approval workflow that is the product's only gated action (§14 item 12).

    `/debug/approved-turn` additionally read `requestedBy` **from the request body**, so the
    caller chose the attribution written into the activity log's `triggeredBy` and any
    memory the run wrote — a colleague could be recorded as having asked for it. Now taken
    from the verified token's `userId`, the rule this file's own line ~1600 comment already
    stated.

    Fixed with **one choke point** (`debug-routes.ts`, called immediately after
    `resolveIdentity`), not a check pasted into thirteen handlers — the failure mode was
    thirteen handlers each individually forgetting, and a per-handler fix leaves the
    fourteenth to forget too. Two independent conditions: `ENABLE_DEBUG_ROUTES` must be
    exactly `"true"` (wrangler.jsonc's `vars` pins it `"false"`, and this Worker has no
    `env.production` block, so `"false"` is what production deploys; `.dev.vars` turns it on
    locally), **and** the caller must be owner/admin. Default-deny, so a debug route added
    later is off in production before anyone remembers to think about it. The disabled case
    answers 404, not 403 — a hidden surface shouldn't confirm it exists. `/debug/
    platform-secret` is deliberately untouched: it returns *before* `resolveIdentity` behind
    its own admin-secret gate and is a real production admin route that only shares the
    prefix.

    Extracted as a pure module specifically so it could be tested (8 cases, including the
    member-with-a-valid-token regression) — this repo has no
    `@cloudflare/vitest-pool-workers`, so a boundary written inline in the fetch handler is a
    boundary with no tests. **The general lesson: a route's gate is not "whatever the
    front door checks." `resolveIdentity` answers *who*, never *may they* — every route
    added behind it owns its own authorization, and the ones nobody thought of as product
    surface are exactly the ones that never got one.**

    **DEPLOYED Aug 31 2026** (`apps/agent` version `3e069ce3`). `ENABLE_DEBUG_ROUTES`
    reads `"false"` in the live binding list, and every `/debug/*` path answers 401 to an
    unauthenticated caller. **The exposure this entry describes is closed in production.**
    Honest limit on that claim: the 404-for-everyone behaviour was live-verified against
    `wrangler dev` with real minted tokens, not against production, because doing so needs a
    real capability token this session had no way to mint.

17. **Security pass over the whole surface, after item 16 showed the permission model was
    only as good as the least-considered route.** Item 16's `/debug/*` gate is now
    **live-verified**, not just unit-tested: a real HS256 capability token minted against a
    running `wrangler dev` Worker, three ways. Flag on + owner then 200; flag on + member
    then 403 on every debug route; flag off (the production setting) then 404 for
    **everyone, owner included**; non-debug routes unaffected in all three. That closes the
    verification gap the previous entry left open.

    **Second hole of the same kind, found by auditing rather than by a failure:
    `POST /api/team/agent/:name/tasks/:taskId/run` had no role gate on either side.** Running
    a scheduled task on demand *is* running the agent - the team's LLM budget, every tool
    that task is allowed, and any side effect it has (mail sent, memory written, a vendor API
    called). A member could fire any of the team's tasks, as often as they liked, which is
    the `run_agent` approval workflow (KB 14 item 12) walked around a second time. The
    web-side route had written the decision down explicitly: *"any team member can trigger a
    run the same way any member can view a config"* - **the bug was in the sentence, not the
    code. Reading and executing are not the same permission, and a comment asserting they
    are is worth more scrutiny than a missing check.**

    Six smaller findings, all fixed:

    - **`POST /api/capture-email` was an unauthenticated, unbounded write into the same D1
      that holds every user, session and organization row.** Not a junk-data problem, an
      availability one: D1 is capped per database, so filling it stops auth writing sessions
      for everyone. Now fronted by the **Workers Rate Limiting binding** (GA - the platform
      primitive, not a counter hand-rolled into D1/KV), plus per-address idempotency and a
      hard row ceiling. The binding is a floor, not the defence: its own docs say limits are
      **per Cloudflare location** and the API is *"permissive, eventually consistent, and
      intentionally designed to not be used as an accurate accounting system"* - the row cap
      is the actual backstop.
    - **`PLATFORM_ADMIN_SECRET` was compared with a plain inequality** at all three admin
      gates - the one secret between the internet and every team's shared vendor client
      secrets. Now `crypto.subtle.timingSafeEqual` over SHA-256 digests of both sides, which
      is Cloudflare's own documented Workers pattern (hashing first is what makes comparing
      different-length values safe; `timingSafeEqual` throws on a length mismatch, and
      returning early on that leaks the real secret's length).
    - **A custom LLM `baseURL` accepted plain http** - `normalizeBaseUrl` allowed it - and
      had no private-address check, while the pasted custom-MCP-server URL beside it had
      both. So a custom provider could ship the team's API key as `Authorization: Bearer
      <key>` **in cleartext**, on validation and on every turn after. Now routed through the
      same `rejectUnsafeVendorUrl` the MCP path uses: one definition of "a URL this Worker
      will call", reused rather than copied.
    - **A pasted IMAP host went straight into `cloudflare:sockets`' `connect()` unvalidated**
      - a credential field doubling as "open a TCP connection from this Worker to any host
      and port you name." Now a hostname and port check before the socket opens.
    - **`GET /platform-assets/:key` was an unauthenticated R2 read with a fully
      caller-controlled key.** Constrained to the exact shape the admin logo upload writes.
      Not a traversal fix (R2 keys are flat) - it stops the route being an open GET of
      whatever that bucket ever comes to hold.
    - **`safeNext` (the `?next=` open-redirect guard) missed the backslash variants**, which
      browsers normalise into protocol-relative URLs that leave the origin while passing a
      naive double-slash test. It also existed as two identical copies, in login-client and
      signup-client - **two copies of a security rule is one copy too many, since only one
      of them ever gets fixed.** Now one tested module mirroring better-auth's own
      relative-callback rule. better-auth validates `callbackURL` server-side and already
      rejected these, so this was defence-in-depth, not an open door.

    **Checked and found already sound** - recorded so the next pass doesn't re-derive it:
    CSRF on the custom `api/team/*` routes (better-auth's cookies are `SameSite=Lax` and
    every mutating route is POST/PATCH/DELETE, so a cross-site form cannot carry the
    session); XSS (no `rehype-raw`; the one `dangerouslySetInnerHTML` is a static theme
    script); the memory-delete, approval-decision, agent create/delete and offboard routes
    (all correctly gated, offboard owner-only on **both** sides); and no credential material
    in any read route's response (`listLlmCredentials` returns id/name/provider/model/
    baseURL, never the key).

    **On not reinventing wheels - checked against the SDK docs, not assumed:**
    - The capability-token design is **exactly** Cloudflare's documented pattern for
      cross-domain WebSocket auth (`/agents/runtime/operations/cross-domain-authentication/`):
      the SDK ships no built-in primitive, and the docs prescribe "a signed, short-lived
      token in the connection URL", verified in `onConnect`, with "expiration times short
      (minutes, not hours)". The 5-minute TTL matches. **Nothing to change here.**
    - **Think Actions now ships `authorizeTurn()`/`authorizeAction()` with declarative
      `permissions`, plus `approval: true` and `kind: "durable-pause"` with
      `approveExecution`/`rejectExecution`** (`/agents/harnesses/think/actions/`). That
      overlaps the hand-rolled `RunAgentApprovalWorkflow` substantially. **Deliberately not
      rewritten during a security pass** - it ships, it is live-verified, and replacing a
      working approval path mid-audit is how audits cause outages. But it is the first thing
      to evaluate before a *second* gated action is added (open decision #14), and
      per-action `permissions` would put the check next to the capability itself instead of
      on every route that has to remember one - which is the exact failure mode of both
      holes above.
    - Agents SDK 0.20.1 is installed; **readonly connections**
      (`shouldConnectionBeReadonly`) exist and would suit a member's chat socket. Not built,
      noted.

    **Process note, earned twice in one sitting.** Two regexes written during this pass were
    silently corrupted in transit - an escaped backslash became a pipe, escaped dots became
    "any character" (so a private-range filter would have rejected the real public host
    `10mail.com`). Both still compiled and both still looked right; one was caught only
    because the new test asserted the actual attack string rather than a paraphrase of it.
    **A wrong security regex does not announce itself: prefer explicit string checks or
    character classes over escape-heavy patterns, and assert real hostile input in tests.**

    **`apps/web` has tests now** - it had none at all, while holding auth, the role gates,
    the one-team cap and the invite flow. Minimal by design (pure `src/lib` modules, no
    jsdom, no Workers pool), the same shape `apps/agent` settled on. 304 tests in
    `apps/agent`, 6 in `apps/web`.

    **DEPLOYED Aug 31 2026** — `apps/agent` (`3e069ce3`) and `apps/web` both shipped to
    production. Every fix in this entry is live.

18. **Inbound MCP worked for exactly one shape of account, and the team switcher had just
    made that shape uncommon.** `api/mcp/route.ts` required `memberships.length === 1` and
    answered 400 otherwise - *"this account must belong to exactly one team for MCP
    access."* That was an honest scope cut when it was written, because a user could only
    be in one team. Item 12 of this changelog (the team switcher) ended that, and nothing
    connected the two: **the very accounts the switcher exists for were the accounts locked
    out of the product's headline feature, by an error telling them to leave a team.** A
    zero-membership account got the same bare 400 with no way to act on it.

    The fix is the URL the landing page has advertised since the first draft - **one
    endpoint per team**, `/api/mcp/t/{slug}` - so someone in five teams connects five times
    under five names instead of picking a winner. `/api/mcp` survives as the unqualified
    form (it is the `resource` better-auth's mcp plugin advertises, so a strict RFC 9728
    client will insist on it) and now resolves rather than refusing: sole membership, else
    the team the browser last had active, else a 400 that **lists the working per-team URLs**
    instead of describing the problem. An MCP client prints that string in a terminal and
    nothing else, so the error is the entire support experience.

    **The path segment is routing, not authorization** - the distinction is written into
    `lib/mcp-team.ts` because it is the thing a later reader will get wrong. Verified in
    better-auth's source rather than assumed: `getMCPProtectedResourceMetadata` returns one
    configured `resource` string for the whole deployment and `withMcpAuth` checks only
    signature and expiry, so **the same bearer token is accepted at every path here.** What
    binds a request to a team is the membership lookup - the slug only ever selects from
    rows already belonging to `session.userId`, and an unmatched slug is a 404 that
    deliberately does not distinguish "no such team" from "you are not in it", since this
    endpoint is reachable by anyone holding any valid token and would otherwise be a
    slug-enumeration probe.

    **A third unauthenticated D1 insert, found while reading the plugin for the above:
    `POST /api/auth/mcp/register`.** OAuth 2.1 Dynamic Client Registration. Its handler
    calls `getSessionFromCtx` and then uses the result *only* to stamp `userId` on the row -
    it never refuses when there is no session. That is correct per the MCP spec, which
    requires registration to be reachable by a client with no credentials yet, so **it
    cannot be closed with auth.** It is item 17's `capture-email` bug a second time, into
    the same D1 that holds every user, session and organization row, and it gets the same
    two defences rather than a new mechanism: the Workers Rate Limiting binding, plus a hard
    ceiling on `oauth_application`. Keyed on `cf-connecting-ip` (the only header a client
    cannot forge) rather than on the written value the way capture-email is, because DCR has
    no such value - every field in that body is attacker-chosen and free to vary, which is
    exactly why the row ceiling carries the real weight. **No blanket limiter on the other
    `/api/auth/*` routes** - that stays its own decision, not a side effect of this one, and
    a limiter in front of the OAuth callback is how you break sign-in for a shared office IP.

    **The endpoint is now discoverable, which it never was.** A product whose whole pitch is
    "one endpoint" had that endpoint written down in exactly one place: a hardcoded fake
    host on the landing page (`mcp.stranded.example/mcp/t/acme` - a domain that does not
    exist and a path that was never routed). The single concrete promise on the page was
    the one thing a visitor could not act on. `/org` now shows the real
    `claude mcp add` command with a copy button, built from the origin the person is
    actually looking at and their own team slug; the landing page shows the real host and
    the real path. Not role-gated - connecting a terminal is something every member does
    for themselves, and the endpoint re-derives their role from their own membership row on
    every call, so a member pasting it gets a member's token, not the owner's.

    28 tests in `apps/web` now (up from 6), including the two-team regression that names
    the old behaviour. **Also not yet deployed.**

19. **Onboarding recommended the hardest connection path available, and the feedback board
    now exists.** Two things, both about the same gap: the product knew things it never told
    anyone.

    **The builder prompt was stale in a way nothing could catch.** It told the model, flatly,
    that every vendor connects by pasting an MCP server URL. That stopped being true the day
    the admin dashboard shipped a runtime vendor catalog — one-click vendors existed, and
    onboarding could not mention them, because the prompt is a static string and the catalog
    is loaded per request. The connect step made it worse: it only ever handled bucket-A
    pasted keys, so a chat that concluded "you'll need Linear" ended on a screen with nothing
    about Linear on it. The prompt now carries the live catalog (**id and label only** — the
    model is choosing what to recommend, not how to authenticate) and has two cases it must
    decide between *before* describing anything: **2a** one-click, name the exact id; **2b**
    not one-click, `vendorId: null`, and **do not guess** whether it will want no auth, a
    token or an OAuth app — the connect screen works that out from the server itself.

    **`propose_config` gains `connections`, kept separate from `tools`, and the separation is
    the whole security argument.** `tools` is bucket-A ids that become real capabilities the
    moment a human confirms, which is exactly why it is validated against a closed catalog.
    `connections` is a note for the human doing the connect step: it grants nothing, connects
    nothing, and **no code path reads it to decide what an agent may call.** Stored in a new
    `agent_profile.recommended_connections`, deliberately **not** `enabled_vendors` — that
    column is the permission model and stays unpatchable by the model (§16). A model that
    invents a vendor here produces a wrong card, not a widened permission. Non-null vendor ids
    are still checked against the live catalog at PATCH time, in `server.ts` where the runtime
    catalog lives, so a stale id fails the write rather than rendering a dead Connect button.

    The connect step embeds **the agent page's own `VendorConnections` card**, not a second
    copy of it, and resolves one-click status against the **live** catalog rather than against
    what the model claimed — a vendor can be delisted between the chat and the screen, and a
    Connect button for something no longer there is worse than being told to paste a URL.
    Anything unmatched gets the paste-a-URL form prefilled with the label, the only field that
    can be prefilled honestly. That form sits behind a **"+"** that folds away on each
    successful save and comes back, so three connections are three explicit saves.

    **Also now stated, for the first time anywhere in the product: agent quality depends far
    more on the model you pick than on Stranded.** Put in `LlmKeyForm` rather than
    onboarding's copy so it appears at every point a key is chosen or changed — a team that
    picks a small model and concludes the agent is "unreliable" has diagnosed the wrong
    component, and nothing was telling them otherwise.

    **The feedback board, on `feedback.stranded.page`.** A subdomain, deliberately, not a
    route: it is a different thing with a different audience, something people link to and
    share, and it should read as the Stranded feedback board rather than a page buried inside
    a signed-in app. **Served by the same `web` Worker anyway**, and that is not a compromise
    of the subdomain decision — it is what makes it cheap. A third Worker would need a second
    better-auth instance against the same D1 and the same secret, hand-synced, to answer the
    one question the board asks: who is this. §14a's one-Worker-per-concern rule exists to
    stop exactly that. So: one deployment, two hostnames, and a Host-based rewrite is the
    whole difference. The session is shared by scoping better-auth's cookie to
    `.stranded.page`; **SameSite stays `lax`** (a subdomain of the same registrable domain is
    same-site), so item 17's CSRF finding is unchanged — what *does* change is blast radius,
    and no subdomain of this domain may now point at anything that isn't this Worker.

    Signed-in only in both directions, because **the unique index on `(post_id, user_id)` is
    the entire ballot-stuffing defence and only means something if every voter is a real
    account.** Score is computed with a `SUM`, never stored: a counter maintained beside the
    rows it counts drifts from them, which is the same call — and the same reasoning — as the
    approvals badge in §14c.1. Posting is capped per user per day and the table has a ceiling,
    because item 17's lesson (an unbounded write into the D1 that also holds every user and
    session is an *availability* bug) applies to authenticated writes too, not only anonymous
    ones.

    **The host routing is a `next.config.ts` rewrite, and getting there took two dead ends
    worth recording.** First a `middleware.ts`; Next 16 deprecates that convention in favour
    of `src/proxy.ts` exporting a named `proxy`, so that warning was followed rather than
    suppressed (per `apps/web/AGENTS.md`'s standing warning that this is not the Next.js in
    anyone's training data). **Then the OpenNext build refused it outright: "Node.js
    middleware is not currently supported. Consider switching to Edge Middleware" — and Next
    16's proxy convention *always* runs on the Node.js runtime.** The two are simply
    incompatible on this stack, and there is no version of that file which ships.

    **What makes this worth a paragraph is where it surfaced.** `tsc` was clean, `next build`
    was clean, every test passed, and the whole thing was committed and pushed — the failure
    appeared only at `opennextjs-cloudflare build`, the one step nothing runs until deploy
    day. **Adapter constraints are invisible to the framework's own toolchain: for anything
    touching a Next.js file convention, the OpenNext build is the real check, not `next
    build`.**

    Config rewrites sidestep the question entirely — they compile into the route manifest, so
    there is no middleware runtime to be the wrong one, and they cost nothing per request
    (which a proxy matching every path did). Deliberately **one** rule, on `/` only, not
    `/:path*`: a catch-all in `beforeFiles` runs ahead of filesystem routes and would swallow
    `/api/feedback` and `/api/auth/*` on the board's host, which the board calls from its own
    origin. The reverse redirect matches the app host *explicitly* rather than "any host that
    isn't the board" — a negative lookahead in a host matcher is exactly the pattern item 17
    warned about. `isFeedbackHost` was deleted along with the proxy; a tested function no
    caller reaches is worse than no function.

    **DEPLOYED Aug 31 2026, and the custom domain is attached.** `feedback.stranded.page`
    was added to the `stranded-web` Worker via `PUT /accounts/{id}/workers/domains` (record
    `bacefa20…`, zone `92187223…`) — **name caution, Sep 2026:** the Worker called
    `stranded-web` at the time of this entry is the one now called `stranded-web-preview`;
    `stranded-web` was later reused for the *production* web Worker, which is what this
    hostname is attached to today (§14a.5) — **not** at the dashboard, which an earlier draft of this
    entry wrongly claimed was the only way; the API does it, and doing it there means the
    same call is repeatable and reviewable. Cloudflare created the matching proxied
    `AAAA 100::` record automatically, identical to `stranded.page`'s own.

    Verified live: the board answers 200 on its own host and renders the board (not the
    landing page falling through); `/api/feedback` answers **401** on that same host, which
    proves both halves of the routing decision at once — the API route still resolves there
    rather than being swallowed by the rewrite, and the signed-in-only gate holds.
    `stranded.page/feedback` 307s to the subdomain. Migration 0005 is applied and recorded
    as row 6 in `d1_migrations`.

    **Deploy note worth keeping:** `wrangler.jsonc` still knows nothing about any of the
    three custom domains — they live only in Cloudflare's own config, so a fresh environment
    rebuilt from this repo would come up with no hostnames attached.

**Carried forward from v7.7 — the stack is decided and the build has a clock on it:**

1. **Stack closed.** Next.js (via the OpenNext Cloudflare adapter) for UI, better-auth for
   auth and teams, D1 for the control plane, Durable Object SQLite for everything
   per-team, R2 for skills and archives. New §14a. Open decisions #15–#17 close.
2. **Two Workers, not one, and this is architectural.** `web` (Next.js + auth) and `agent`
   (Agent classes + Durable Objects). Putting the Agent DOs inside the Next.js Worker
   breaks local dev and shares a 10 MiB bundle budget. §14a.2.
3. **better-auth's organization plugin covers §14 items 1–2 outright** — orgs, members,
   invitations, RBAC, migrations. Naming trap recorded: their "organization" is our "team",
   and their "team" is something else entirely. §14a.3.
4. **The 48-hour sprint plan written down.** Day 1 is the whole loop with a throwaway UI;
   day 2 is multi-tenancy and the real UI. New §14b.
5. **One discipline rule that makes day 2 cheap: `resolveIdentity()` exists on day 1 as a
   stub.** Everything downstream reads it. Day 2 swaps the stub for better-auth and nothing
   else changes. §14b.1.

**Carried forward from v7.6 — the remaining docs read:**

1. **Tracing is a third run-scaling meter.** Every span is one observability event. Free
   until **October 1, 2026**, then 20M/month then $0.60/M. §11a.12 #4.
2. **Agent naming convention decided — and it is painful to fix later.** Name = logical
   type, ID = instance, conversation = session. §9d.
3. **Webhooks promoted to channel 3.** The trigger side of background execution *is* the
   product, and it needs no paperwork at all. §5.1.
4. **Slack bucket B confirmed from the worked example** — `/install` for a single
   workspace, App Directory only for public distribution. §5.2.
5. **Code Mode recorded as a deferred token-cost lever.** §8.9.
6. **AI Search named as the vector escape hatch.** §9a.2.
7. **Agentic payments (x402/MPP) explicitly out of scope, with the reason recorded.** §15.

**Carried forward from v7.5:**

1. **Decision #12 CLOSED — build on Think.** §10a.
2. **Decision #13 CLOSED — the memory write path is four rules, not a graph.** §9a.6.
3. **`keepAlive()` is a billing switch.** Eviction is ~70–140s idle; `keepAlive()` resets
   that timer, which holds the meter open. §11a.12.
4. **Approvals largely shipped — `waitForApproval()` waits months without keeping an agent
   running.** §10. **The $99 audit story is ~10 lines of SQL.** §11a.9.
5. **The agent lifecycle written down.** §9c. **This replaces alarm chaining as the primary
   idiom.**
6. **Storage corrected: 1 GB per agent, not 10 GB.** §9b.5.

**Carried forward from v7.4:**

1. **Four of our six claimed advantages are now platform features.** §3.4, §4.3.
   **What survives is team scope and accumulated state. That is now the whole business.**
2. **The team layer is a custom provider** — three methods against a Team Durable Object.
   §9a.4.
3. **"Multiplayer" is not "team."** §4.4.
4. **Memory corrections** — pluggable search provider, four block types, prompt caching as a
   design rule with money attached. §9a.
5. **Slack unblocked via bucket B.** §5.
6. **Scheduling clarified.** `this.schedule()` wraps DO alarms. No 250 cap. §11a.13.

**Carried forward from v7.3:**

1. **Scheduling architecture decided.** DO alarms, not Cron Triggers. §11a.13.
2. **The instance model written down.** §9b.
3. **Platform hard limits recorded.** §11a.7b.
4. **No egress or bandwidth charge anywhere in the stack**, and no per-instance creation
   fee. This is why "unlimited" is honest. §11a.7.
5. **A free platform-level cost backstop** — `limits.subrequests` and `limits.cpu_ms`.

**Carried forward from v7.2:**

1. **Pricing rebuilt on zero marginal tool cost.** Unlimited runs, ~83%/~86% margins. §11a.
2. **Memory decision recorded.** No Supermemory, no vector search in Phase 1. §9a.
3. **Cloudflare recognised as a foundation-layer competitor**, not just a vendor. §4.1.

---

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
anything, check the Cloudflare Agents SDK docs (`contexts/llms.txt`'s index into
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

"Light mode only for now" above is spent: the system runs light **and** dark, dark is the
default, and every page carries a toggle. `ThemeScript` in the root layout puts `.dark` on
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
