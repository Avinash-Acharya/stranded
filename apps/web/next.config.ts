import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

// The app's own hostname, and the feedback board's. Read at build time
// because that is the only time Next's routing config is evaluated - these
// two rules are compiled into the route manifest, not run per request.
//
// A literal, not `process.env.BETTER_AUTH_URL`. It used to read that var with
// a production fallback, which looked environment-aware and was not: the var
// is a wrangler binding resolved at runtime, never set during `next build`,
// so every build already baked this same literal via the fallback.
//
// It was also a trap. Setting BETTER_AUTH_URL for the preview build - the
// obvious "fix" for something that appears to be a missing env var - would
// make FEEDBACK_HOST `feedback.preview.stranded.page`, a host with no DNS
// record, and the redirect below would start firing on preview and sending
// visitors there. That is the bug fixed in 3c3e615, reintroduced from the
// other end. Preview has no board subdomain and needs none: it serves the
// board inline at /feedback, which is what these rules NOT matching gives it.
//
// Kept in sync with BOARD_SUBDOMAIN_APP_HOST in src/lib/feedback.ts (the same
// fact, for the client-side nav link) by a test in lib/feedback.test.ts.
const APP_HOST = "stranded.page";
const FEEDBACK_HOST = `feedback.${APP_HOST}`;

// Next matches a `has` value as an UNANCHORED regular expression, so a bare
// `stranded.page` also matches `preview.stranded.page` - the redirect below
// fired on the preview host and sent people to the production board, whose
// writes land in the production database. Anchoring is the fix; the dots are
// escaped too, since an unescaped `.` is "any character".
//
// This is KB item 17's regex lesson a second time: the original comment chose
// an explicit host match over a negative lookahead precisely to avoid a
// matcher that silently stops being what it looks like, and then the explicit
// match silently was not one either. Assume nothing about anchoring.
const hostPattern = (host: string) => `^${host.replace(/\./g, "\\.")}$`;

const nextConfig: NextConfig = {
  /**
   * Required by the PostHog proxy below, and it is not optional: PostHog's
   * API endpoints all carry a trailing slash (`/i/v0/e/`, `/flags/`), and
   * Next's default behaviour is to answer those with a 308 to the
   * slash-less form. Measured on deployed preview before this was added -
   * every capture POST was a 308 first. A browser does re-POST after a 308,
   * so it *looked* like it worked; what it actually does is double every
   * request and put a redirect in front of `sendBeacon` on page unload,
   * which is the one call that has no time to follow one.
   *
   * The global consequence, stated rather than discovered later: this app no
   * longer redirects `/terms/` to `/terms`. Both spellings now serve the
   * same page instead of one canonicalising to the other.
   */
  skipTrailingSlashRedirect: true,

  /**
   * Host routing for the feedback board (feedback.stranded.page), which is
   * served by this same Worker.
   *
   * This was a `middleware.ts`, then Next 16's `proxy.ts`, and neither can
   * ship here: **@opennextjs/cloudflare rejects Node.js middleware outright**
   * ("Node.js middleware is not currently supported. Consider switching to
   * Edge Middleware") and Next 16's proxy convention *always* runs on the
   * Node.js runtime. The two are incompatible, and the build is where that
   * surfaces - it typechecks and `next build`s perfectly first.
   *
   * Config rewrites sidestep the whole question: they are part of the route
   * manifest, so there is no middleware runtime to be the wrong one. They
   * also cost nothing per request, which a proxy matching every path did.
   *
   * Deliberately ONE rule, on `/` only, rather than `/:path*`. A catch-all in
   * `beforeFiles` runs ahead of filesystem routes, so it would swallow
   * `/api/feedback` and `/api/auth/*` on this host and rewrite them into
   * page paths - and those endpoints have to keep working here, since the
   * board calls them from its own origin. The board is a single page; `/` is
   * the only path it needs.
   */
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/",
          has: [{ type: "host", value: hostPattern(FEEDBACK_HOST) }],
          destination: "/feedback",
        },
        /**
         * PostHog ingestion, proxied so it is same-origin (Sep 2026).
         *
         * The audience for this site is developers, who block third-party
         * analytics hosts at a rate no consumer product has to think about.
         * A direct `us.i.posthog.com` integration would lose an unknown
         * share of exactly the visitors worth counting - and unknown is the
         * problem, not the loss: a number that is wrong by a fixed amount
         * can be corrected, one that is wrong by an amount nobody can
         * measure cannot.
         *
         * **The path is `/relay` and it is deliberately not `/ingest`.**
         * PostHog's own guide says out loud not to use an obvious name -
         * "/analytics, /tracking, /telemetry, /posthog ... blockers will
         * catch them" - and `/ingest` is the placeholder that guide itself
         * ships, which is exactly what has put it on blocklists. Renaming it
         * later is one constant in `posthog-browser.ts` plus these three
         * rules; that is the fix if it is ever caught.
         *
         * **Three rules, in this order, and the order is load-bearing.**
         * Two different hosts are involved: the SDK's own assets come from
         * `us-assets.i.posthog.com` under both `/static/*` and `/array/*`
         * (the latter serves `array/<key>/config.js`, the remote config the
         * SDK fetches on init), and everything else is the event API on
         * `us.i.posthog.com`. The catch-all last, or it swallows both asset
         * rules - which does not break capture, only the recorder script and
         * the remote config, so it fails as "session replay stopped working"
         * weeks later rather than as an error today. That was the first
         * version of this block and preview showed it: `/static/array.js`
         * 404'd while `/static/recorder.js` happened to pass.
         *
         * `beforeFiles`, because these paths must not be matched against the
         * filesystem first; `/relay` is not a route in this app and must
         * never become one.
         *
         * Cost is acceptable here specifically. PostHog warns that rewrites
         * push every event, replay and asset through the app server and that
         * replays run 1-5 MB a session - then names Cloudflare Workers as
         * the platform where that does not bite, because there is no egress
         * fee. Replay is also limited to the marketing pages here
         * (analytics-provider.tsx), which is the small half of the traffic.
         */
        {
          source: "/relay/static/:path*",
          destination: "https://us-assets.i.posthog.com/static/:path*",
        },
        {
          source: "/relay/array/:path*",
          destination: "https://us-assets.i.posthog.com/array/:path*",
        },
        {
          source: "/relay/:path*",
          destination: "https://us.i.posthog.com/:path*",
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },

  /**
   * The other direction, so the board has exactly one canonical URL: on the
   * app's own host, `/feedback` is not a page, it is a redirect out to the
   * subdomain.
   *
   * Matched on the app host explicitly rather than "any host that isn't the
   * board" - a negative lookahead in a host matcher is the kind of pattern
   * that silently stops matching (KB item 17's regex lesson). It means
   * localhost matches neither rule, which is the intent: there is no
   * `feedback.localhost` to send anyone to, so `/feedback` stays directly
   * reachable under `next dev`.
   */
  async redirects() {
    return [
      {
        source: "/feedback",
        has: [{ type: "host", value: hostPattern(APP_HOST) }],
        destination: `https://${FEEDBACK_HOST}/`,
        permanent: false,
      },
    ];
  },
};

// Resolves real bindings (D1, secrets) from wrangler.jsonc / .dev.vars during
// `next dev`, not just in the built `.open-next` worker — without this, any
// route touching env.DB would 500 locally.
initOpenNextCloudflareForDev();

export default nextConfig;
