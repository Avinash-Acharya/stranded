// PostHog bindings, declared by hand rather than generated.
//
// `worker-configuration.d.ts` is written by `wrangler types`, which can only
// see what wrangler.jsonc declares - and `POSTHOG_API_KEY` is a secret
// (`wrangler secret put`), so it never appears there and a hand-edit would be
// erased by the next `npm run cf-typegen`. This augmentation is the stable
// place for it.
//
// Both optional, matching runtime behaviour exactly: with no key set,
// analytics.ts's `capture()` returns before it fetches, which is the default
// in local dev and in any checkout that isn't ours. Typing them as required
// would make an unset key a compile error rather than the silent no-op it
// actually is.
declare global {
  interface Env {
    POSTHOG_API_KEY?: string;
    POSTHOG_HOST?: string;
    /** "production" | "preview" (wrangler.jsonc). Stamped on every analytics
     *  event so the two deployments stay separable inside one PostHog
     *  project. Optional here even though wrangler.jsonc always sets it -
     *  analytics.ts degrades to "unknown" rather than assuming production. */
    ENVIRONMENT?: string;
  }
  interface CloudflareEnv {
    POSTHOG_API_KEY?: string;
    POSTHOG_HOST?: string;
    /** "production" | "preview" (wrangler.jsonc). Stamped on every analytics
     *  event so the two deployments stay separable inside one PostHog
     *  project. Optional here even though wrangler.jsonc always sets it -
     *  analytics.ts degrades to "unknown" rather than assuming production. */
    ENVIRONMENT?: string;
  }
}

export {};
