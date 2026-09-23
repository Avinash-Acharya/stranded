import { relations, sql } from "drizzle-orm";
import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .default(false)
    .notNull(),
  image: text("image"),
  // The subscription, recorded per account (Sep 2026). "free" | "pro" |
  // "scale" - lib/plan.ts owns the tier list and what each one allows, and
  // is the only module that should read these three columns.
  //
  // Not a better-auth table column by accident: it is declared in auth.ts's
  // `user.additionalFields` AND in auth-cli.config.ts, so `npm run
  // auth:generate` regenerates it instead of silently dropping it the way it
  // would drop a column it has never heard of.
  //
  // Defaults to "pro" because that is currently true of every account and
  // nobody is billed - see plan.ts. The default is the thing to change when
  // billing ships, not the column.
  plan: text("plan").notNull().default("pro"),
  // When and why this plan was granted - the audit trail for a comp. Both
  // nullable: a plan that arrived via the column default (every account
  // today) has no explicit grant event, and "NULL means it was the default"
  // is a more honest record than backfilling a timestamp nobody set.
  planGrantedAt: integer("plan_granted_at", { mode: "timestamp_ms" }),
  /** Free text, operator-written: "founding collaborator - comped, no
   *  charge", a Dodo subscription id later, whatever explains the row. Never
   *  parsed, never shown to the user. */
  planNote: text("plan_note"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    activeOrganizationId: text("active_organization_id"),
  },
  (table) => [index("session_userId_idx").on(table.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", {
      mode: "timestamp_ms",
    }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", {
      mode: "timestamp_ms",
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const organization = sqliteTable(
  "organization",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    logo: text("logo"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    metadata: text("metadata"),
    // One-team-creation-per-user cap (Aug 2026): who ran /organization/create,
    // set once via auth.ts's beforeCreateOrganization hook and never
    // reassigned - deliberately not "current owner" (ownership can transfer
    // or the creator can leave) and deliberately not the same thing as
    // member.role === "owner" elsewhere. auth.ts's
    // allowUserToCreateOrganization-adjacent check queries this column, not
    // member rows, so being invited as owner into someone else's team - or
    // being a member of several teams - never counts against it. Nullable
    // because every org that predates this column has no recorded creator.
    createdBy: text("created_by"),
  },
  (table) => [uniqueIndex("organization_slug_uidx").on(table.slug)],
);

export const member = sqliteTable(
  "member",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").default("member").notNull(),
    // Per-team display handle (Aug 2026): the same person can be a member of
    // several teams and needs a different handle in each if their preferred
    // one is already taken there - unique per organizationId, not globally
    // (member_org_username_uidx below). Nullable because every member row
    // that predates this column has none yet; SQLite treats each NULL as
    // distinct under a unique index, so existing members don't collide with
    // each other. app-shell.tsx's UsernameGate blocks the app until a member
    // still missing one sets it.
    username: text("username"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("member_organizationId_idx").on(table.organizationId),
    index("member_userId_idx").on(table.userId),
    uniqueIndex("member_org_username_uidx").on(table.organizationId, table.username),
  ],
);

export const invitation = sqliteTable(
  "invitation",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role"),
    status: text("status").default("pending").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    inviterId: text("inviter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [
    index("invitation_organizationId_idx").on(table.organizationId),
    index("invitation_email_idx").on(table.email),
  ],
);

// KB §14 item 6: better-auth's mcp plugin (auth.ts) — an OAuth 2.1 provider
// for inbound MCP clients, generated via `npm run auth:generate` and merged
// by hand rather than letting the CLI overwrite this file wholesale (it
// regenerates the entire schema from auth-cli.config.ts's plugin list and
// has no idea about activationEvent/capturedEmail below, which aren't
// better-auth tables).
export const oauthApplication = sqliteTable(
  "oauth_application",
  {
    id: text("id").primaryKey(),
    name: text("name"),
    icon: text("icon"),
    metadata: text("metadata"),
    clientId: text("client_id").unique(),
    clientSecret: text("client_secret"),
    redirectUrls: text("redirect_urls"),
    type: text("type"),
    disabled: integer("disabled", { mode: "boolean" }).default(false),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("oauthApplication_userId_idx").on(table.userId)],
);

export const oauthAccessToken = sqliteTable(
  "oauth_access_token",
  {
    id: text("id").primaryKey(),
    accessToken: text("access_token").unique(),
    refreshToken: text("refresh_token").unique(),
    accessTokenExpiresAt: integer("access_token_expires_at", {
      mode: "timestamp_ms",
    }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", {
      mode: "timestamp_ms",
    }),
    clientId: text("client_id").references(() => oauthApplication.clientId, {
      onDelete: "cascade",
    }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    scopes: text("scopes"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("oauthAccessToken_clientId_idx").on(table.clientId),
    index("oauthAccessToken_userId_idx").on(table.userId),
  ],
);

export const oauthConsent = sqliteTable(
  "oauth_consent",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id").references(() => oauthApplication.clientId, {
      onDelete: "cascade",
    }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    scopes: text("scopes"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
    consentGiven: integer("consent_given", { mode: "boolean" }),
  },
  (table) => [
    index("oauthConsent_clientId_idx").on(table.clientId),
    index("oauthConsent_userId_idx").on(table.userId),
  ],
);

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  members: many(member),
  invitations: many(invitation),
  oauthApplications: many(oauthApplication),
  oauthAccessTokens: many(oauthAccessToken),
  oauthConsents: many(oauthConsent),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

export const organizationRelations = relations(organization, ({ many }) => ({
  members: many(member),
  invitations: many(invitation),
}));

export const memberRelations = relations(member, ({ one }) => ({
  organization: one(organization, {
    fields: [member.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [member.userId],
    references: [user.id],
  }),
}));

export const invitationRelations = relations(invitation, ({ one }) => ({
  organization: one(organization, {
    fields: [invitation.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [invitation.inviterId],
    references: [user.id],
  }),
}));

export const oauthApplicationRelations = relations(
  oauthApplication,
  ({ one, many }) => ({
    user: one(user, {
      fields: [oauthApplication.userId],
      references: [user.id],
    }),
    oauthAccessTokens: many(oauthAccessToken),
    oauthConsents: many(oauthConsent),
  }),
);

export const oauthAccessTokenRelations = relations(
  oauthAccessToken,
  ({ one }) => ({
    oauthApplication: one(oauthApplication, {
      fields: [oauthAccessToken.clientId],
      references: [oauthApplication.clientId],
    }),
    user: one(user, {
      fields: [oauthAccessToken.userId],
      references: [user.id],
    }),
  }),
);

export const oauthConsentRelations = relations(oauthConsent, ({ one }) => ({
  oauthApplication: one(oauthApplication, {
    fields: [oauthConsent.clientId],
    references: [oauthApplication.clientId],
  }),
  user: one(user, {
    fields: [oauthConsent.userId],
    references: [user.id],
  }),
}));

// Block 9 / KB §11a.10's activation funnel: exactly these four event kinds,
// not a general-purpose event system - "signup" is fired per-team at team
// creation (not at account signup, since there's no active org yet at that
// instant), matching the fact that every other step is already per-team.
export const activationEvent = sqliteTable(
  "activation_event",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    kind: text("kind", {
      enum: ["signup", "llm_key_pasted", "tool_key_pasted", "first_successful_run"],
    }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index("activation_event_organizationId_idx").on(table.organizationId),
    index("activation_event_kind_idx").on(table.kind),
  ],
);

// Block 9: the landing page's pre-signup email capture. No user/org link -
// this is deliberately reachable by someone who never signs up at all.
export const capturedEmail = sqliteTable(
  "captured_email",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [index("captured_email_email_idx").on(table.email)],
);

// The feedback board (Aug 2026), served on its own subdomain
// (feedback.stranded.page) by this same Worker - see next.config.ts for
// why a subdomain rather than a route, and lib/auth.ts for the
// cross-subdomain cookie that makes one sign-in cover both hosts.
//
// Product-wide, not per-team: this is one board for everyone using Stranded,
// the way a public roadmap is. `organizationId` records which team the author
// was in when they posted - useful context on a bug report, never a filter,
// and nullable because someone can be signed in with no active team.
export const feedbackPost = sqliteTable(
  "feedback_post",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organization.id, {
      onDelete: "set null",
    }),
    /** "bug" | "feature" - checked in lib/feedback.ts, not by a CHECK
     *  constraint, so the error is a readable message rather than a D1
     *  constraint failure. */
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    /** "open" | "planned" | "shipped" | "declined". Only ever written by an
     *  admin path; every board write from a normal user leaves it "open". */
    status: text("status").notNull().default("open"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index("feedback_post_userId_idx").on(table.userId),
    index("feedback_post_status_idx").on(table.status),
    index("feedback_post_createdAt_idx").on(table.createdAt),
  ],
);

// One row per person per post - the unique index IS the ballot-stuffing
// defence, which is why the board is signed-in only. Deliberately no
// denormalised score column on feedback_post: a counter maintained beside
// the rows it counts drifts from them, and a SUM over an indexed column at
// this scale costs nothing. Same call, and the same reasoning, as the
// approvals badge (KB 14c.1).
export const feedbackVote = sqliteTable(
  "feedback_vote",
  {
    id: text("id").primaryKey(),
    postId: text("post_id")
      .notNull()
      .references(() => feedbackPost.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** 1 or -1. A withdrawn vote deletes the row rather than storing 0, so
     *  "has this person voted" and "which way" stay the same question. */
    value: integer("value").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("feedback_vote_post_user_uidx").on(table.postId, table.userId),
    index("feedback_vote_postId_idx").on(table.postId),
  ],
);

// End-user auth (pivot doc §8, build-order item 2, 14 Sep 2026): a THIRD
// identity axis alongside builder/member. A person who chats with a team's
// hosted agent, as opposed to someone who owns or works on that team. Reuses
// the same `user`/`session`/`account` rows and the same Google OAuth client
// builders already sign in through - one Stranded identity per person
// regardless of role - rather than a second auth surface.
//
// Deliberately not a `member` row and not an `invitation`: nothing in
// lib/plan.ts's membershipLimit/seatsInUse selects from this table, so an
// end user can never count against a team's people-per-team ceiling, which
// was never meant for them (see CLAUDE.md "What the pivot does to this
// codebase").
export const endUser = sqliteTable(
  "end_user",
  {
    // Generated fresh here (crypto.randomUUID()), NOT user.id. This is the id
    // that travels on the wire (the end-user capability token's `sub`) and
    // into apps/agent's instance-DO addressing (agent-instance.ts's
    // `endUserId`). Scoping it per-organization rather than reusing the
    // global user.id means two different builders can never correlate the
    // same underlying person across their two unrelated teams just by
    // comparing values - each team only ever sees an id meaningful within
    // its own roster. The unique index below is what makes this person's
    // *first* visit to *this* team always resolve back to the same row (and
    // therefore the same Durable Object instance) on every later visit.
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("end_user_org_user_uidx").on(table.organizationId, table.userId),
    index("end_user_organizationId_idx").on(table.organizationId),
    index("end_user_userId_idx").on(table.userId),
  ],
);

// An append-only event log, not a boolean flag, because this is the table
// that becomes the billing ledger once stage-1 BYOP payment integration
// exists (pivot doc: the builder owns their own payment processor, Stranded
// only ever exposes a usage-read surface over data already recorded - never
// a billing system of its own). Scoped per-agent (agentName), not per-team,
// since a builder may eventually price different agents differently.
//
// Current entitlement status for a given (endUserId, agentName) is always
// derived as "most recent event ordered by occurredAt", never stored as a
// mutable column on end_user itself - the same reasoning lib/plan.ts's "the
// subscription is a row, not a constant" already applies to builder plans.
//
// Not enforced anywhere yet (14 Sep 2026): every agent is reachable by any
// signed-in end user regardless of what's recorded here. What ships now is
// only the data model, seeded honestly - every first-ever visit writes one
// "granted" event with note "comped - pre-billing", mirroring
// `user.plan`'s own "a real row, unenforced, ready for billing later"
// precedent. A future paywall becomes "read the latest event and check it
// isn't revoked" plus a real webhook writing renewed/revoked events, never a
// migration or a backfill of data nobody recorded.
export const endUserEntitlementEvent = sqliteTable(
  "end_user_entitlement_event",
  {
    id: text("id").primaryKey(),
    endUserId: text("end_user_id")
      .notNull()
      .references(() => endUser.id, { onDelete: "cascade" }),
    agentName: text("agent_name").notNull(),
    // `payment_failed` joined the list on 17 Sep 2026 and needed NO migration:
    // the column is plain `text NOT NULL` with no CHECK constraint, so this
    // enum is a TypeScript narrowing and nothing more. The other three were
    // deliberately reused rather than renamed - "subscribed" IS granted and
    // "cancelled" IS revoked - so the rows already in production keep meaning
    // what they said.
    //
    // A FAILED PAYMENT DOES NOT REVOKE ANYTHING, and this is the reason the
    // value is recorded rather than acted on. Stripe retries a failed card for
    // days; cutting somebody off on the first attempt punishes an expired card
    // rather than a non-payer. It does not need to revoke either: a grant
    // expires at the end of the period it was paid for, and the next period
    // only exists because a renewal arrived. No payment, no grant, access ends
    // on its own - so there is nothing here for a cron or a cut-off rule to
    // get wrong.
    eventType: text("event_type", {
      enum: ["granted", "renewed", "revoked", "payment_failed"],
    }).notNull(),
    occurredAt: integer("occurred_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    /** Free text: a processor reference, "comped - pre-billing" for the rows
     *  written before billing existed - never parsed, same role as
     *  user.plan_note. */
    note: text("note"),
    /** Which tier this event came from. Null for a comped row. */
    planId: text("plan_id"),
    /** How many runs this event granted. The balance is the sum of these
     *  minus what has been used, over rows that have not expired - which is
     *  what makes the log the source of truth rather than a counter that can
     *  drift from it. */
    grantRuns: integer("grant_runs"),
    /** When the grant dies. Null means never, which is what a prepaid pack is
     *  and what makes a pack and a subscription the same row. */
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    /** THE SECOND IDEMPOTENCY KEY, and the one that catches what an event id
     *  cannot: two DIFFERENT events granting the same period. A new Stripe
     *  subscription fires `checkout.session.completed` AND an `invoice.paid`
     *  with `billing_reason: subscription_create` - both real, both new, both
     *  meaning one month. Keyed on the period rather than the message, so the
     *  second one loses whichever order they arrive in, and it works the same
     *  way for a provider whose event names we have never seen. */
    grantKey: text("grant_key"),
  },
  (table) => [
    index("end_user_entitlement_event_endUserId_idx").on(table.endUserId),
    index("end_user_entitlement_event_agentName_idx").on(table.agentName),
    // SQLite treats NULLs as distinct in a unique index, so the comped rows
    // and every non-grant event coexist happily without one.
    uniqueIndex("end_user_entitlement_event_grantKey_uidx").on(table.grantKey),
  ],
);

export const endUserRelations = relations(endUser, ({ one, many }) => ({
  organization: one(organization, {
    fields: [endUser.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [endUser.userId],
    references: [user.id],
  }),
  entitlementEvents: many(endUserEntitlementEvent),
}));

export const endUserEntitlementEventRelations = relations(
  endUserEntitlementEvent,
  ({ one }) => ({
    endUser: one(endUser, {
      fields: [endUserEntitlementEvent.endUserId],
      references: [endUser.id],
    }),
  }),
);

// THE PUBLIC LISTING INDEX (17 Sep 2026) - one row per agent that has been
// published, and the only table in D1 that exists to be read ACROSS teams.
//
// WHY THIS IS IN D1 AT ALL, given that all per-team data lives in Durable
// Object SQLite. Because the question it answers is not a per-team question.
// "Show me the agents somebody could use" spans every organization at once,
// and a Durable Object is by construction unable to answer it - a directory
// built on the registries would mean waking every team's DO on every page
// load, which is the same fan-out `team_agents` denormalizes columns to avoid
// at the scale of one team. The slug and the operator's name this has to join
// against live here too. So: cross-tenant read, keyed on something only D1
// knows, one small row per PUBLISHED agent, nothing per-customer and nothing
// operational.
//
// IT IS A SNAPSHOT, NOT THE SOURCE OF TRUTH. The registry on the agent Worker
// still owns an agent's real category/description/pricing; publishing copies
// them here, and editing the copy on the builder's Listing tab is what moves
// them. That is deliberate: a listing should say what the builder decided it
// would say when they published it, not silently change under an existing
// customer because somebody edited a field. Unpublishing clears
// `publishedAt` and keeps the row, so re-publishing does not cost the demo.
/**
 * ONE ROW PER TEAM THAT HAS ARMED AUTOMATIC RECHARGE (21 Sep 2026).
 *
 * The trust doc calls this essential rather than nice-to-have, and the spend
 * gate is why: a balance that reaches zero mid-month stops every agent that
 * builder runs, which their own customers experience as a dead product. A
 * builder who has said "recharge me" should not find that out from a customer.
 *
 * THE ROW IS THE AUTHORIZATION. It exists only after the builder crossed a
 * hosted Dodo page and approved a mandate themselves, and `subscriptionId` is
 * the handle that came back on `subscription.active`. No row, no charge - the
 * absence is the off switch, which is why disarming DELETES rather than
 * flipping a flag: a dormant row holding a live mandate is exactly the thing
 * nobody should have to remember to check.
 *
 * THREE NUMBERS, ALL THE BUILDER'S. `thresholdCents` is when to act,
 * `amountCents` is how much, and `lastChargedAt` is the cooldown that stops a
 * declining card being retried in a loop - a charge attempt costs the builder
 * a decline fee at their bank, and a loop of them costs a relationship.
 */
export const autoTopup = sqliteTable("auto_topup", {
  /** The organization. One arming per team, so the id IS the key. */
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  /** Dodo's on-demand subscription - the mandate handle. Null between the
   *  builder starting the flow and `subscription.active` arriving, which is
   *  the one state where the row exists and cannot be charged. */
  subscriptionId: text("subscription_id"),
  /** Recharge when what is left falls below this. */
  thresholdCents: integer("threshold_cents").notNull(),
  /** How much to add. Capped by the same band a manual top-up is. */
  amountCents: integer("amount_cents").notNull(),
  /** The cooldown's anchor. Null until the first automatic charge. */
  lastChargedAt: integer("last_charged_at", { mode: "timestamp_ms" }),
  /** Why the last attempt did not work, for the builder to read. Cleared on
   *  success, so a stale message never outlives the problem. */
  lastError: text("last_error"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .notNull(),
});

export const agentListing = sqliteTable(
  "agent_listing",
  {
    /** `<organizationId>/<agentName>` - derived, never random, so publishing
     *  twice updates rather than duplicating. */
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** The agent's DO name - the second segment of its public URL, and the one
     *  thing about an agent that can never change. */
    agentName: text("agent_name").notNull(),
    displayName: text("display_name").notNull(),
    category: text("category"),
    /** The builder's description - what this does, for someone who isn't them. */
    summary: text("summary"),
    /** Denormalized from the registry's `purpose`, which is derived from the
     *  agent's own instructions. Shown under the description as the agent's
     *  own one-liner rather than the marketing one. */
    purpose: text("purpose"),
    /** Descriptive only. Stranded is not in the money flow (BYOP) and enforces
     *  nothing here - the listing page says so in those words. */
    pricingNote: text("pricing_note"),
    /** JSON `TranscriptTurn[]`, sliced SERVER-SIDE out of a conversation the
     *  agent really had with its builder on the customer path. Never text the
     *  browser supplied - see lib/listing-demo.ts. */
    demo: text("demo").notNull(),
    demoRecordedAt: integer("demo_recorded_at", { mode: "timestamp_ms" }),
    /** THE AGENT'S OWN INSTRUCTIONS, published (21 Sep 2026). The builder's
     *  CLAIM about what this agent does, in their own words, and a thing no
     *  competitor in this category publishes. Nullable because every listing
     *  written before this column existed has none, and a listing missing its
     *  instructions should read as "not captured yet" rather than as an empty
     *  prompt. */
    instructions: text("instructions"),
    /** JSON `AgentDisclosure` - the machine-generated TRUTH the instructions
     *  above are checked against: which servers this agent reaches, who runs
     *  each one, what it is switched on for. Derived on the agent Worker from
     *  rows the agent actually runs on, never from anything typed into the
     *  listing form. See apps/agent/src/disclosure.ts. */
    disclosure: text("disclosure"),
    /** NULL means "not listed": either never published, or taken down. The
     *  agent still works and its customers still have it - publishing governs
     *  the directory and the public page, never access. */
    publishedAt: integer("published_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("agent_listing_org_agent_uidx").on(table.organizationId, table.agentName),
    index("agent_listing_publishedAt_idx").on(table.publishedAt),
  ],
);

// WHAT THE PEOPLE WHO USE IT SAY (22 Sep 2026).
//
// THE SECOND TABLE READ ACROSS TEAMS, and it is the same exception
// `agent_listing` is rather than a new one: "what do this agent's customers
// think of it" is a question asked from the public directory, by a stranger,
// about a team they have no relationship with - which a Durable Object cannot
// answer without being woken by every passer-by, and which has to aggregate
// over rows belonging to many different end users at once.
//
// ONE REVIEW PER CUSTOMER PER AGENT, enforced by the unique index rather than
// by a read-then-write, because two tabs both read "none yet". Editing is an
// upsert onto the same row, so a changed mind replaces an opinion instead of
// stacking a second one.
//
// WHO MAY WRITE ONE IS NOT DECIDED HERE. `endUserId` alone would let anybody
// who ever loaded the page leave a rating; the route checks that this person
// has actually RUN the agent, against the run count on the operator's own
// TeamDO, before it ever reaches this table. See `lib/reviews.ts`.
//
// `authorName` IS A COPY, ON PURPOSE, and it is the whole consent story. It is
// NOT joined from `user.name` at read time: /privacy promises a builder never
// learns which person did what, and a live join would quietly turn every
// review into a name lookup against the account table. What is published is a
// string this customer typed (prefilled with their own given name) at the
// moment they chose to say something in public - so the name on a review is
// there because its author put it there, not because we had it.
export const agentReview = sqliteTable(
  "agent_review",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** The agent's DO name - the one thing about an agent that never changes,
     *  so a rename cannot orphan its reviews. */
    agentName: text("agent_name").notNull(),
    /** The opaque per-organization id, never `user.id` - the same value the
     *  builder's customer list shows, and for the same reason. */
    endUserId: text("end_user_id")
      .notNull()
      .references(() => endUser.id, { onDelete: "cascade" }),
    /** 1-5. Range enforced at the route, which is the only writer. */
    rating: integer("rating").notNull(),
    /** Optional. A rating with no words is still a rating, and demanding a
     *  paragraph is how a review form collects nothing. */
    body: text("body"),
    /** See the header: a copy the author typed, never a join. */
    authorName: text("author_name").notNull(),
    /** The builder's one public reply (23 Sep 2026) - reviews double as the
     *  support channel for now, so a customer's comment can be answered where
     *  they wrote it. Null until the builder answers. */
    replyBody: text("reply_body"),
    replyAt: integer("reply_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("agent_review_org_agent_user_uidx").on(
      table.organizationId,
      table.agentName,
      table.endUserId,
    ),
    index("agent_review_org_agent_idx").on(table.organizationId, table.agentName),
  ],
);

export const agentListingRelations = relations(agentListing, ({ one }) => ({
  organization: one(organization, {
    fields: [agentListing.organizationId],
    references: [organization.id],
  }),
}));

// BUILDER-DECLARED PLANS (17 Sep 2026) - what an agent costs, in a shape a
// machine can meter against, rather than the free-text `pricingNote` beside it.
//
// STRANDED IS NOT IN THE MONEY FLOW AND THIS TABLE DOES NOT PUT IT THERE. The
// builder keeps their own processor, their own checkout, their own customer
// relationship; an India-based entity cannot act as a payment aggregator, so
// there is no Connect, no platform account, no revenue share and no payout
// anywhere in this design. What a row here says is "a payment of this size
// buys this much use of this agent" - a declaration, not an integration. Money
// in is the builder's processor's job. Metering and cutoff are ours.
//
// ONE MECHANISM, NOT THREE. A plan grants a number of RUNS and optionally
// expires:
//   flat monthly   -> grants N, period "month", expires at the period end
//   prepaid credits-> grants N, period "once",  never expires
//   free tier      -> grants N, price 0, no checkout URL, expires or not
// There is no `kind` column and no branch on one, because the difference
// between a subscription and a credit pack is entirely "does the grant
// expire". Everything downstream sums live grants and subtracts use.
//
// NOTHING RESETS ON A SCHEDULE. A new period exists because a renewal payment
// arrived, so there is no cron that can grant an unpaid month and no clock to
// get wrong. `period` here only sets how far out a grant's expiry is written
// when one lands.
//
// THE PRICE IS READ LIVE, unlike the listing copy beside it. `agent_listing`
// is deliberately a snapshot so a builder's words cannot change under a
// customer mid-read, but a price is not copy: a stale one is a number somebody
// may act on, and the drift warning that suits a description does not suit a
// bill. So the public page joins this table at request time and a price change
// is live the moment it is saved.
export const agentPlan = sqliteTable(
  "agent_plan",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** The agent's DO name. Not a foreign key - the agent registry lives in
     *  Durable Object storage, which D1 cannot reference. */
    agentName: text("agent_name").notNull(),
    /** The builder's name for the tier: "Starter", "Pro", "Top-up". */
    name: text("name").notNull(),
    /** One line under the name on the public card. Optional. */
    blurb: text("blurb"),
    /** MINOR UNITS (cents, paise) so no float ever touches a price. 0 is a
     *  free tier, which is a real plan and not an absence of one. */
    priceAmount: integer("price_amount").notNull().default(0),
    /** ISO 4217, lower case, as processors write it. */
    currency: text("currency").notNull().default("usd"),
    /** How many runs one payment buys. The unit is a RUN, decided rather than
     *  assumed: it is the thing a customer can count, and the only quantity
     *  every one of the seven triggers produces exactly one of. */
    grantRuns: integer("grant_runs").notNull(),
    /** "month"/"year" expire the grant at the end of that period and expect a
     *  renewal to replace it; "once" never expires, which is what makes a
     *  credit pack and a subscription the same row. */
    period: text("period", { enum: ["month", "year", "once"] })
      .notNull()
      .default("month"),
    /** The BUILDER'S OWN checkout link - a Stripe Payment Link, a Razorpay
     *  page, anything that takes money on their account. Stranded appends
     *  `client_reference_id` and sends the customer there; it never sees the
     *  payment. NULL means this tier needs no payment (a free tier), which is
     *  the only case where a grant can land without one. */
    checkoutUrl: text("checkout_url"),
    /** Display order on the public page. */
    sort: integer("sort").notNull().default(0),
    /** ARCHIVED, NEVER DELETED. Entitlement events reference the plan that
     *  granted them, and a ledger whose grants point at rows that no longer
     *  exist cannot be audited. Archiving hides a tier from the public page
     *  and stops new signups; it leaves everyone already on it alone. */
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    index("agent_plan_org_agent_idx").on(table.organizationId, table.agentName),
  ],
);

export const agentPlanRelations = relations(agentPlan, ({ one }) => ({
  organization: one(organization, {
    fields: [agentPlan.organizationId],
    references: [organization.id],
  }),
}));

// THE BUILDER'S OWN PAYMENT PROCESSOR, POINTED AT US (17 Sep 2026).
//
// One row per builder per provider. They paste the URL we generate into their
// Stripe dashboard once, and paste the signing secret back here. That is the
// entire integration: events come IN, nothing ever goes out.
//
// WHY A SIGNING SECRET IS NOT AN API KEY, and why holding one does not break
// the "no Stripe keys" rule. A signing secret can do exactly one thing: prove
// that a message we received was sent by the account that holds it. It cannot
// charge a card, read a customer, issue a refund or list a balance - there is
// no API it is accepted by. The rule exists so that a compromise of Stranded
// can never move somebody's money, and a verification-only secret cannot.
// This is also why the code hand-rolls HMAC over WebCrypto instead of adding
// the Stripe SDK: shipping an API client into a Worker that must never call
// the API is how "no keys" quietly stops being true.
export const processorEndpoint = sqliteTable(
  "processor_endpoint",
  {
    /** Opaque, and the first path segment of the webhook URL. NOT the
     *  organization id: the URL is pasted into a third party's dashboard and
     *  may be read by anyone with access to that account, so it should name
     *  nothing about us. */
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** "stripe" today. The column exists so that adding Razorpay is a new
     *  adapter and a new row rather than a second table. */
    provider: text("provider").notNull(),
    /** SHA-256 of the URL's second segment. HASHED, NOT ENCRYPTED, because
     *  nothing ever needs to read it back - a request either presents the
     *  right one or it does not. Its job is to stop somebody who guesses an
     *  endpoint id from being able to post to it at all, which keeps
     *  unsigned junk away from the signature check rather than being the
     *  security boundary itself. */
    pathSecretHash: text("path_secret_hash").notNull(),
    /** AES-GCM, key from the WEBHOOK_KEY Worker secret. ENCRYPTED rather than
     *  hashed because HMAC verification needs the real bytes back. */
    signingSecretCiphertext: text("signing_secret_ciphertext"),
    signingSecretIv: text("signing_secret_iv"),
    /** THE BUILDER'S CUSTOMER PORTAL LOGIN LINK (22 Sep 2026) - Stripe's
     *  no-code portal, one URL per account, pasted here the same way the
     *  webhook URL is pasted there.
     *
     *  IT IS THE ONLY CANCEL PATH THIS PRODUCT CAN HAVE. Stranded holds no
     *  API key for anybody's processor and initiates nothing, so "cancel my
     *  subscription" is not a button we are able to build - and a customer
     *  who cannot find the exit reaches for a chargeback, which costs the
     *  builder the money AND the fee. A link is the whole of what we can
     *  offer, and it is enough: the portal cancels, updates the card and
     *  prints past invoices, all on the builder's own account.
     *
     *  NOT A SECRET, unlike everything else on this row. The portal asks for
     *  an email and mails a one-time code, so the link alone authenticates
     *  nobody - which is what makes it safe to hand to every customer of
     *  this team. Stored in the clear because it is shown back, edited, and
     *  pasted into a page a customer reads. */
    portalUrl: text("portal_url"),
    /** Last time anything arrived, and the last thing that went wrong. Both
     *  shown to the builder, because "I pasted the URL and nothing happened"
     *  is otherwise unanswerable without reading logs they cannot see. */
    lastEventAt: integer("last_event_at", { mode: "timestamp_ms" }),
    lastErrorAt: integer("last_error_at", { mode: "timestamp_ms" }),
    lastError: text("last_error"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("processor_endpoint_org_provider_uidx").on(
      table.organizationId,
      table.provider,
    ),
  ],
);

// EVERY EVENT WE HAVE ALREADY SEEN. Stripe's own documentation is explicit
// that endpoints "might occasionally receive the same event more than once"
// and that the fix is to log event ids - and equally explicit that `created`
// must NOT be used for this, because distinct events can share a timestamp
// and arrive out of order. So the primary key is the id and nothing else.
//
// A duplicate that double-credited would be a customer paying once and
// receiving twice, which is the single most expensive bug this design can
// have. The insert happens BEFORE the grant is applied and its failure is the
// signal to stop, so the race between two concurrent deliveries of the same
// event resolves to exactly one winner rather than to whichever finished last.
export const processorEvent = sqliteTable(
  "processor_event",
  {
    /** `<provider>:<the provider's own event id>`. Namespaced so two
     *  processors cannot collide on an id neither knows the other uses. */
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    /** The provider's own type string, kept verbatim rather than mapped, so a
     *  delivery can be found again in their dashboard. */
    eventType: text("event_type").notNull(),
    /** "applied", "unmatched", "ignored" or "failed" - what we did with it. */
    outcome: text("outcome").notNull(),
    receivedAt: integer("received_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [index("processor_event_org_idx").on(table.organizationId, table.receivedAt)],
);

// WHICH CUSTOMER A PROCESSOR'S PAYER IS.
//
// THIS TABLE EXISTS BECAUSE ONLY THE FIRST PAYMENT SAYS WHO IS PAYING. A
// checkout carries `client_reference_id`, which we set to the customer's
// `end_user.id` - a renewal three months later carries nothing but a customer
// and subscription id. So the first payment has to write down the link, or
// nothing after it can ever be matched.
//
// AND WHY NOT MATCH ON EMAIL. Because the billing address on a card is not the
// Google account somebody signed in with, and the two differ constantly - a
// work card, a partner's card, a plus-address. An email match is not a
// fallback that occasionally misses; it is one that occasionally hits the
// WRONG person, silently, and puts a stranger's runs on somebody else's
// balance with nothing in the data to show it happened. An unmatched payment
// is parked for a human instead. That is worse for one builder once and better
// for everybody always.
export const payerBinding = sqliteTable(
  "payer_binding",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    /** `<provider>:sub:<id>` when there is a subscription, `<provider>:cus:<id>`
     *  otherwise. The most specific key available, because one person can hold
     *  two subscriptions on one customer record. */
    lookupKey: text("lookup_key").notNull(),
    endUserId: text("end_user_id")
      .notNull()
      .references(() => endUser.id, { onDelete: "cascade" }),
    /** Which agent this payment buys. A builder may sell several. */
    agentName: text("agent_name").notNull(),
    /** Which tier, so a renewal grants what the tier grants today. Nullable:
     *  a tier can be archived while somebody is still on it. */
    planId: text("plan_id"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("payer_binding_org_key_uidx").on(table.organizationId, table.lookupKey),
    index("payer_binding_endUserId_idx").on(table.endUserId),
  ],
);

// A PAYMENT WE COULD NOT PUT A NAME TO - parked, visible, and resolvable by
// hand rather than guessed at.
//
// This is the honest half of refusing to match on email. It will happen: a
// builder shares a payment link somewhere other than through Stranded, a
// customer pays from a second Stripe account, a `client_reference_id` gets
// stripped by a link shortener. Each of those ends here, where the builder can
// see the amount and the payer's email side by side with their customer list
// and say which person it was.
//
// THE EMAIL IS STORED, and it is the only place in this product that keeps a
// customer's billing email. It is here because without it the row is
// unresolvable - "somebody paid you $5" is not something a human can act on -
// and it is their own customer's address, which their processor already shows
// them. Deleted with the row once resolved.
export const unmatchedPayment = sqliteTable(
  "unmatched_payment",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    eventType: text("event_type").notNull(),
    providerCustomerId: text("provider_customer_id"),
    providerSubscriptionId: text("provider_subscription_id"),
    payerEmail: text("payer_email"),
    amount: integer("amount"),
    currency: text("currency"),
    receivedAt: integer("received_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("unmatched_payment_org_idx").on(table.organizationId, table.resolvedAt),
  ],
);

// THE BUILDER'S WALLET (20 Sep 2026) - Layer 1, Stranded billing its own
// builders. Do not confuse it with `end_user_entitlement_event` above, which
// is Layer 2: a builder's own customers paying the builder, through the
// builder's own processor, money Stranded never touches.
//
// APPEND-ONLY AND SIGNED, for the same reason the entitlement log is: the
// balance is the answer to "why do I have $12 left", and a mutable counter
// cannot answer that after the fact. One row per movement, positive for a
// top-up and negative for a charge, balance = SUM. No `balance` column
// anywhere, so there is nothing that can drift from the rows that explain it.
//
// CLOSED-LOOP, AND THAT IS A LEGAL CONSTRAINT RATHER THAN A FEATURE CHOICE.
// This balance buys Stranded services and nothing else - never spendable with
// a builder, never withdrawable as cash. In India a prepaid balance spendable
// only with its issuer sits outside the RBI prepaid-instrument regime; the
// moment it can pay a third party or be cashed out it is licensed territory,
// the same wall as the payment-aggregator question that made BYOP the model.
//
// ONE CURRENCY, deliberately. Minor units of USD, integer, never a float.
// Dodo settles a top-up in whatever the builder pays in and hands us an
// amount; what lands here is what it converted to. A `currency` column would
// imply a wallet that can hold two, which is a balance nobody can add up.
//
// NOTHING WRITES THIS YET. There is no top-up flow and no charge job - see
// `src/lib/wallet.ts`. The table exists now because the rows are what cannot
// be backfilled later, the same reason `end_user_entitlement_event` shipped
// unenforced on 14 Sep 2026.
export const walletEntry = sqliteTable(
  "wallet_entry",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Signed minor units. Positive adds, negative spends. A charge is stored
     *  negative rather than as a separate table so the balance is one SUM. */
    amountCents: integer("amount_cents").notNull(),
    /** Plain text with no CHECK constraint, so a fifth kind needs no
     *  migration - the same narrowing-only enum `eventType` above uses. */
    kind: text("kind", {
      enum: ["topup", "charge", "adjustment", "refund"],
    }).notNull(),
    occurredAt: integer("occurred_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    /** Free text: a Dodo payment id, "founding cohort credit", whatever
     *  explains the row. Never parsed. */
    note: text("note"),
    /** THE IDEMPOTENCY KEY. A processor delivers at least once, and a monthly
     *  charge job can run twice - both would otherwise double. Names the
     *  THING being paid for (a payment id, or `charge:<org>:<YYYY-MM>`), not
     *  the message, so two different events meaning one charge still collapse
     *  to one row. Nullable because a hand-written adjustment has no natural
     *  key, and SQLite treats NULLs as distinct in a unique index. */
    entryKey: text("entry_key"),
  },
  (table) => [
    index("wallet_entry_org_idx").on(table.organizationId, table.occurredAt),
    uniqueIndex("wallet_entry_entryKey_uidx").on(table.entryKey),
  ],
);

/**
 * A BLOG POST (21 Sep 2026), and the only table in this database whose rows
 * are written by nobody but us.
 *
 * WHY D1 AND NOT MARKDOWN FILES IN THE REPO, which is what most small sites
 * do. Because a post in the repo ships on a deploy, and this app deploys by
 * hand - so publishing a paragraph would mean a full `opennextjs-cloudflare
 * build` and a Worker upload, which is the sort of friction that ends with
 * nobody writing anything. A row is written from the operator console and is
 * live on the next request.
 *
 * `publishedAt IS NULL` IS THE WHOLE DRAFT GATE, exactly as it is for
 * `agent_listing` - the same shape, deliberately, so there is one rule in
 * this codebase for "is this public yet" rather than two. A draft is
 * unreachable rather than 404-with-a-hint: the public reads filter on the
 * column, and the console reads without the filter.
 *
 * THE BODY IS MARKDOWN AND IS RENDERED, NOT INJECTED. `react-markdown` was
 * already a dependency for the agent chat, so there is no new parser here and
 * no `dangerouslySetInnerHTML` anywhere near this table. That matters more
 * than it looks: the console writing these rows authenticates with a
 * hand-typed platform secret, and a stored-HTML design would turn one leaked
 * secret into stored XSS on the marketing site.
 *
 * NO AUTHOR FOREIGN KEY. A post is written by the company, not by a user row,
 * and an author is a display string. Joining a public page to `user` to print
 * a byline would be the one query on this site that reads the account table
 * for a stranger.
 */
export const blogPost = sqliteTable(
  "blog_post",
  {
    id: text("id").primaryKey(),
    /** The URL. Lowercased, hyphenated, unique, and never reused - it is what
     *  a link somebody shared resolves against. */
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    /** One sentence for the index card and the meta description. Optional:
     *  the index falls back to the opening of the body. */
    excerpt: text("excerpt"),
    /** Markdown. Rendered at read time; see the header. */
    body: text("body").notNull(),
    /** Display string, no relation. Null prints nothing rather than
     *  "Anonymous". */
    author: text("author"),
    /** NULL is a draft. The one gate. */
    publishedAt: integer("published_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (table) => [index("blog_post_published_idx").on(table.publishedAt)],
);

// IN-APP NOTIFICATIONS (23 Sep 2026), for builders and customers alike: a new
// review, a reply, a payment we could not match, an agent that stopped
// because its team ran out of credit. One row per RECIPIENT, so "read" is
// per person and a team of three each clears their own.
//
// `critical` rows are also emailed, once, through Cloudflare Email Sending -
// and only the few kinds that stop work or park money (notifications.ts has
// the list). Renewal and receipt mail is the processor's job, not ours.
//
// `dedupeKey` makes a repeated event one notification: the agent reports
// "out of credit" on every refused turn, and the key carries the day, so the
// builder hears it once a day rather than once a message.
export const notification = sqliteTable(
  "notification",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    href: text("href"),
    critical: integer("critical", { mode: "boolean" }).notNull().default(false),
    dedupeKey: text("dedupe_key"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
    readAt: integer("read_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("notification_user_created_idx").on(table.userId, table.createdAt),
    uniqueIndex("notification_user_dedupe_uidx").on(table.userId, table.dedupeKey),
  ],
);
