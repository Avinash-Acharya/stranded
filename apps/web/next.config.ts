import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

// The app's own hostname, and the feedback board's. Read at build time
// because that is the only time Next's routing config is evaluated - these
// two rules are compiled into the route manifest, not run per request.
// Falls back to the production hostname so a build without the var still
// produces the right rules; local dev matches neither and is handled by the
// note on FEEDBACK_REWRITE below.
const APP_HOST = new URL(process.env.BETTER_AUTH_URL ?? "https://stranded.page").host;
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
