import { betterAuth, APIError } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { mcp, organization } from "better-auth/plugins";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";
import { userAlreadyOwnsATeam } from "./team-creation";
import { isReservedSlug } from "./team-slug";
import { DEFAULT_PLAN, seatsInUse, teamPlanSnapshot } from "./plan";
import { capture as captureAnalytics, captureGroup, emailErrorCode } from "./analytics";
import { renderEmail, type EmailContent } from "./email";

/**
 * KB §14a.3 trap 2: a module-level `export const auth = betterAuth({...})`
 * would capture `env.DB` as `undefined` at import time — the D1 binding
 * only exists inside a request in Workers. This is a factory instead: call
 * it fresh, per request, with that request's `env`. Every call site must
 * call `createAuth(env)` itself, never cache the result across requests.
 *
 * Keep this in sync with auth-cli.config.ts's plugin config — that file is
 * schema-introspection only and is never imported here.
 */
/** `.example.com` for a real domain, nothing at all for localhost - see the
 *  call site. Returns the whole `advanced` block (or undefined) so the
 *  spread at the call site adds no key when there is nothing to add. */
function crossSubDomainCookieConfig(baseUrl: string | undefined) {
  if (!baseUrl) return undefined;
  let hostname: string;
  try {
    hostname = new URL(baseUrl).hostname;
  } catch {
    return undefined;
  }
  if (hostname === "localhost" || hostname === "127.0.0.1" || !hostname.includes(".")) {
    return undefined;
  }
  return { advanced: { crossSubDomainCookies: { enabled: true, domain: `.${hostname}` } } };
}

/**
 * A distinct session-cookie name for the preview deployment.
 *
 * Production runs on stranded.page and, via crossSubDomainCookies above, sets
 * its cookie on `.stranded.page` - which a browser also sends to
 * **preview**.stranded.page, because that is a subdomain of it. Preview sets
 * its own cookie on `.preview.stranded.page`. Both used the default name, so
 * on preview two same-named cookies arrived together and which session won
 * was down to browser ordering: signing into one environment could silently
 * change who you were in the other.
 *
 * Renaming *preview's* cookie is the fix rather than production's, for two
 * reasons: production is a fresh database with no sessions to invalidate, and
 * the collision only ever happens on the preview host, so that is where the
 * disambiguation belongs. Preview users are signed out once, the first time
 * this ships.
 *
 * Anything that is not explicitly "preview" - including an unset var - keeps
 * the default name, so this can never quietly rename production's cookie and
 * sign out every real user.
 */
function cookiePrefixConfig(environment: string | undefined) {
  if (environment !== "preview") return undefined;
  return { advanced: { cookiePrefix: "stranded-preview" } };
}

export function createAuth(env: CloudflareEnv) {
  const db = drizzle(env.DB, { schema });
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    // A failed Google callback lands on /login, which says what happened and
    // has the button to try again (24 Sep 2026). Without it the error page
    // bounced to `/?error=state_mismatch` - the landing page, saying nothing.
    // The usual cause is a replayed callback: Back into Google's page
    // re-sends a state that was already used.
    onAPIError: { errorURL: "/login" },
    // Google, or an email and a password (owner, 23 Sep 2026). A password
    // account cannot sign in until it has clicked the link we mail it, which
    // is what keeps `emailVerified` true for every session, the same promise
    // Google made by construction (publishing depends on it).
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await sendAuthMail(env, user.id, "reset_password", user.email, "Reset your Stranded password", {
          heading: "Reset your password",
          lines: [
            "Someone asked to reset the password for your Stranded account. If it was you, the button below works for one hour.",
            "If it was not you, ignore this email. Your password has not changed.",
          ],
          action: { label: "Reset password", url },
          reason: "You got this because a password reset was requested for this address.",
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendAuthMail(env, user.id, "verify_email", user.email, "Confirm your email for Stranded", {
          heading: "Confirm your email",
          lines: ["Press the button to confirm your email and finish signing in to Stranded."],
          action: { label: "Confirm email", url },
          reason: "You got this because someone signed up to Stranded with this address. If it was not you, ignore it.",
        });
      },
    },
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
      },
    },
    // The per-account subscription (schema.ts's user.plan). Declared here so
    // better-auth knows the column exists and `npm run auth:generate` keeps
    // it - keep in sync with auth-cli.config.ts, which is what actually
    // regenerates the schema.
    //
    // All three are `input: false`: these are operator-set, and without it
    // better-auth would accept them as fields on a sign-up payload, which
    // would let anyone hand themselves `scale` at the point of creating an
    // account.
    user: {
      additionalFields: {
        plan: { type: "string", required: false, input: false, defaultValue: DEFAULT_PLAN },
        planGrantedAt: { type: "date", required: false, input: false },
        planNote: { type: "string", required: false, input: false },
      },
    },
    // Trap 2, second half (§14a.3): don't point the rate limiter at KV —
    // some endpoints pass a TTL under KV's 60s minimum and the write fails
    // silently. Leave rate limiting off this sprint.
    rateLimit: { enabled: false },
    // The feedback board is served by this Worker on its own hostname
    // (next.config.ts's host rewrite). Scoping the session cookie to the registrable
    // domain is what lets one sign-in cover both hosts, instead of the board
    // needing a second better-auth instance or a token handed across.
    //
    // SameSite is unchanged (better-auth keeps "lax" - see
    // createCookieGetter): a subdomain of the same registrable domain is
    // same-site, so the CSRF posture the custom api/team/* routes depend on
    // is exactly what it was. What does change is blast radius - the cookie
    // is *offered* to every host under this domain, so before pointing a
    // subdomain at anything that is not this Worker, check what will be
    // talking to it.
    //
    // "Offered", not "sent": a browser only attaches this cookie to a request
    // that carries credentials, which for a cross-origin request means the
    // caller opting in (fetch `credentials: "include"`, XHR
    // `withCredentials`). Same-origin defaults do not.
    //
    // Live example: rp.stranded.page is a CNAME to PostHog's managed reverse
    // proxy (third-party infrastructure). That is safe with the cookie scoped
    // here because posthog-js sets neither of those flags - checked in
    // posthog-js's request.ts, not assumed. If a future browser SDK on that
    // host ever does opt in, this session cookie goes to a third party, so
    // re-check before adding one.
    //
    // Off entirely on a host with no registrable domain. `localhost` has no
    // usable cookie domain, and better-auth throws outright when this is
    // enabled without one - which would take down local dev sign-in.
    // Merged by hand rather than spread one after the other: both of these
    // return an `advanced` object, and a second spread would replace the
    // first's rather than combine with it - silently dropping
    // crossSubDomainCookies on preview, which is the one environment that
    // sets both.
    advanced: {
      ...(crossSubDomainCookieConfig(env.BETTER_AUTH_URL)?.advanced ?? {}),
      ...(cookiePrefixConfig(env.ENVIRONMENT)?.advanced ?? {}),
    },
    // Block 10 fix: a returning login (not the signup->create-org flow,
    // which calls setActive explicitly) created a session with no active
    // org, landing on "No active team yet" even for a user who owns one.
    // Fires on every session creation, so it self-heals existing accounts
    // on their next login too, not just new ones. Only auto-picks when
    // there's exactly one membership - zero means nothing to restore, two+
    // means the user has to choose (handled client-side in org/page.tsx),
    // silently picking one would land them in the wrong team unannounced.
    // ALWAYS ASK (23 Sep 2026). The MCP plugin only shows a consent screen
    // when the authorize request carries `prompt=consent`, and that request is
    // written by whoever built the link - so a registered client could omit it
    // and have a signed-in user's browser hand it a code silently. Forcing the
    // flag here, before the endpoint runs, is what makes /oauth/consent
    // unskippable; see that page for the attack it closes.
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/mcp/authorize") {
          return { context: { query: { ...ctx.query, prompt: "consent" } } };
        }
      }),
    },
    databaseHooks: {
      // The top of the funnel. Every later question - activation rate, how
      // long from sign-up to first agent turn, which cohort retains - is
      // measured from this event, so it has to be the account's real
      // creation and not a first login.
      //
      // Awaited rather than handed to waitUntil: better-auth hooks get no
      // ExecutionContext, and a floating promise in a Worker can be cancelled
      // the moment the response is returned. `capture` never throws and never
      // rejects (see analytics.ts), so awaiting it cannot fail a sign-up -
      // the cost is one fetch on the slowest path a user takes exactly once.
      user: {
        create: {
          after: async (user) => {
            await captureAnalytics(env, "stranded-web", {
              event: "user_signed_up",
              distinctId: user.id,
              // Google hands us a verified address; a password account starts
              // unverified and waits on the mailed link.
              properties: { method: user.emailVerified ? "google" : "password" },
            });
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            if (session.activeOrganizationId) return;
            const memberships = await db
              .select({ organizationId: schema.member.organizationId })
              .from(schema.member)
              .where(eq(schema.member.userId, session.userId))
              .limit(2);
            if (memberships.length !== 1) return;
            return { data: { activeOrganizationId: memberships[0].organizationId } };
          },
        },
      },
    },
    plugins: [
      organization({
        // Trap 1 (§14a.3): better-auth's "organization" IS Stranded's
        // "team". Their unrelated `teams` sub-feature (groups inside an
        // org) stays OFF — do not enable it "for flexibility." Two things
        // named "team" in this codebase is exactly the kind of closed
        // decision the KB says not to reopen. `organization.id` becomes
        // `teamId` in every Durable Object name once Block 7 wires
        // resolveIdentity() to this.
        allowUserToCreateOrganization: true,
        // People per team, from the team's plan (KB §11a.1: Pro is 10).
        // better-auth checks this in exactly two places - accepting an
        // invitation and adding a member directly (crud-invites.mjs,
        // crud-members.mjs) - so this closes the *last* door, the one where
        // a seat is actually consumed. It counts accepted members only; the
        // beforeCreateInvitation hook below is what stops a team handing out
        // more invitations than it has seats in the first place.
        //
        // Resolved from `organization`, never from the `user` argument: on
        // the accept path that user is the *invitee*, whose own plan says
        // nothing about the team they are joining.
        membershipLimit: async (_user, organization) =>
          (await teamPlanSnapshot(env.DB, organization.id)).limits.maxMembers,
        // No email infra this block — log the accept-invite link
        // server-side instead of sending real mail (Day-1's "boring beats
        // designed" ethos carried into early Day 2, §14b.2).
        async sendInvitationEmail(data) {
          const url = `${env.BETTER_AUTH_URL}/accept-invite?id=${data.invitation.id}`;
          console.log(`[stranded-web] invite for ${data.email} -> ${url}`);
        },
        // One-team-creation-per-user cap (Aug 2026): a user can be a member
        // of, or even own (via someone else inviting them as owner), any
        // number of teams - only running /organization/create a second time
        // is blocked. organizationLimit (the built-in option) counts total
        // memberships, which isn't this rule, so this is a hook instead:
        // organization.createdBy (schema.ts) records who created a team,
        // checked here and set once, never reassigned.
        schema: {
          organization: {
            additionalFields: {
              createdBy: { type: "string", required: false, input: false },
            },
          },
        },
        organizationHooks: {
          // A team being created is the real start of the product for a
          // B2B tool - and `$groupidentify` is what makes the team itself an
          // analysable unit in PostHog, not just a property on somebody's
          // events. Without it, "which teams churned" can only be answered
          // as "which people stopped", which is a different and less useful
          // question when one team is several people.
          afterCreateOrganization: async ({ organization, user }) => {
            await captureGroup(env, "stranded-web", user.id, { type: "team", key: organization.id }, {
              createdAt: organization.createdAt?.toISOString?.() ?? undefined,
              // The public URL prefix, so a team row in PostHog names itself.
              slug: organization.slug,
            });
            await captureAnalytics(env, "stranded-web", {
              event: "team_created",
              distinctId: user.id,
              teamId: organization.id,
            });
          },
          // Expansion, which for a team product is the other half of
          // retention: a team that adds a second person behaves nothing like
          // one that never does. `invitation.email` is deliberately not sent
          // - the person is already identified by `user.id`, and the address
          // would add nothing but PII.
          afterAcceptInvitation: async ({ user, organization, member }) => {
            await captureAnalytics(env, "stranded-web", {
              event: "team_member_joined",
              distinctId: user.id,
              teamId: organization.id,
              properties: { role: member.role },
            });
          },
          beforeCreateOrganization: async ({ user, organization }) => {
            // The rule itself lives in team-creation.ts, shared with the UI
            // that decides whether to offer "New team" at all, so the button
            // and this check can't disagree. It deliberately checks an owner
            // membership as well as `createdBy` - see that file for why
            // `createdBy` alone bound nobody.
            if (await userAlreadyOwnsATeam(env.DB, user.id)) {
              throw new APIError("FORBIDDEN", {
                message:
                  "You have already created an org.",
              });
            }
            // Reserved slugs, and this is the half that actually enforces it:
            // slugCandidates() runs in the browser (org/new is a client
            // component), so it only ever stops the *honest* case - a team
            // genuinely called "Chat" landing on an unreachable agent URL. It
            // does nothing about a crafted organization.create carrying
            // `slug: "admin"`, which is the case that matters, so the list is
            // checked again here where it cannot be skipped. See
            // team-slug.ts's RESERVED_TEAM_SLUGS for what is on it and why.
            // `slug` is typed optional because the hook's argument type is
            // shared with the update path, but the create endpoint's own zod
            // schema is `z.string().min(1)` (checked in
            // node_modules/better-auth/.../routes/crud-org.mjs, not assumed),
            // so at this call site it is always present. Guarded rather than
            // asserted: if that ever stops being true, an unslugged team is
            // better than a crash in an auth hook.
            if (organization.slug && isReservedSlug(organization.slug)) {
              throw new APIError("BAD_REQUEST", {
                message: "That name is reserved. Try another.",
              });
            }
            // Names are unique (owner, 23 Sep 2026): the org's name is what
            // a customer sees as the maker of an agent, so two "Acme"s would
            // be two makers nobody can tell apart.
            await refuseTakenOrgName(env, organization.name ?? "", null);
            return { data: { createdBy: user.id } };
          },
          beforeUpdateOrganization: async ({ organization, member }) => {
            if (organization.name !== undefined) {
              await refuseTakenOrgName(env, organization.name, member.organizationId);
            }
          },
          // One-owner-per-team rule (Aug 2026): "owner" is not a role anyone
          // can be given - it is only ever the identity of the person who
          // created the team (better-auth writes it once, at creation, as
          // `creatorRole`). Everyone else is admin or member. better-auth's
          // own checks stop an *admin* from minting owners but deliberately
          // let an owner promote a second one, which is exactly the case
          // this closes. Both doors are covered: promoting an existing
          // member, and inviting someone in as owner (the invite endpoint
          // accepts any role string, whatever the UI's picker offers).
          beforeUpdateMemberRole: async ({ newRole }) => {
            if (newRole.split(",").includes("owner")) {
              throw new APIError("FORBIDDEN", {
                message:
                  "A team has exactly one owner — the person who created it. Other members can be admin or member.",
              });
            }
          },
          beforeCreateInvitation: async ({ invitation }) => {
            if (invitation.role.split(",").includes("owner")) {
              throw new APIError("FORBIDDEN", {
                message:
                  "A team has exactly one owner — the person who created it. Invite people as admin or member.",
              });
            }
            // Seat check at *invite* time, counting live pending invitations
            // as taken (plan.ts's seatsInUse). membershipLimit above already
            // stops the team going over on accept, but only there - so
            // without this an eleventh invitation sends happily and then
            // bounces in the invitee's face, for a reason only the inviter
            // can fix. Refuse it here, where the person causing it is the
            // person reading the message.
            const snapshot = await teamPlanSnapshot(env.DB, invitation.organizationId);
            if (seatsInUse(snapshot.usage) >= snapshot.limits.maxMembers) {
              const pending = snapshot.usage.pendingInvitations;
              throw new APIError("FORBIDDEN", {
                message:
                  `This team is at its limit of ${snapshot.limits.maxMembers} people ` +
                  `(${snapshot.usage.members} joined` +
                  (pending > 0 ? `, ${pending} invited` : "") +
                  `). Remove someone, or revoke a pending invitation, to free a seat.`,
              });
            }
          },
        },
      }),
      // KB §14 item 6 / §5.3: inbound MCP's programmatic identity path.
      // Correction to the original §14a.3 note: this better-auth version
      // (1.6.29) has no apiKey plugin at all. It does have this dedicated
      // `mcp` plugin - a full OAuth 2.1 provider (authorize/token/DCR/
      // consent, D1-backed) that runs entirely here in `web`, so it never
      // touches `apps/agent` and never conflicts with §14a.2's "agent
      // Worker never reads D1 for auth." `loginPage` reuses the existing
      // session login screen for the OAuth consent flow. `resource` is the
      // actual MCP protocol endpoint (api/mcp/route.ts), proxied through to
      // `agent` the same way every other api/team/* route is.
      mcp({
        loginPage: "/login",
        resource: `${env.BETTER_AUTH_URL}/api/mcp`,
        oidcConfig: { loginPage: "/login", consentPage: "/oauth/consent" },
      }),
    ],
  });
}

/** The two account emails (verify, reset). Awaited: a link that never
 *  arrives is a person who cannot get in, so a failure surfaces as an error. */
async function sendAuthMail(
  env: CloudflareEnv,
  userId: string,
  kind: string,
  to: string,
  subject: string,
  content: EmailContent,
) {
  // `email_sent` answers "did the mail go, and if not why" in PostHog.
  const track = (props: Record<string, unknown>) =>
    captureAnalytics(env, "stranded-web", { event: "email_sent", distinctId: userId, properties: { kind, ...props } });
  if (!env.EMAIL || !env.NOTIFY_FROM) {
    await track({ ok: false, error: "not_configured" });
    throw new Error("Email is not configured on this deployment.");
  }
  try {
    await env.EMAIL.send({
      from: { email: env.NOTIFY_FROM, name: "Stranded" },
      to,
      subject,
      ...renderEmail(env.BETTER_AUTH_URL, content),
    });
  } catch (error) {
    await track({ ok: false, error: emailErrorCode(error) });
    throw error;
  }
  await track({ ok: true });
}

async function refuseTakenOrgName(env: CloudflareEnv, name: string, ownId: string | null) {
  const taken = await env.DB.prepare(
    "SELECT 1 FROM organization WHERE lower(trim(name)) = lower(trim(?)) AND id IS NOT ? LIMIT 1",
  )
    .bind(name, ownId)
    .first();
  if (taken) throw new APIError("BAD_REQUEST", { message: "That org name is taken. Try another." });
}
