// Augments @opennextjs/cloudflare's global `CloudflareEnv` interface (the
// type `getCloudflareContext().env` resolves to) with this Worker's own
// bindings/vars, declared in wrangler.jsonc.
declare global {
  interface CloudflareEnv {
    DB: D1Database;
    BETTER_AUTH_URL: string;
    BETTER_AUTH_SECRET: string;
    GOOGLE_CLIENT_ID: string;
    GOOGLE_CLIENT_SECRET: string;
    AGENT_TOKEN_SECRET: string;
    AGENT_PUBLIC_URL: string;
    AGENT: Fetcher;
    // 32 random bytes, base64, set with `wrangler secret put`. Encrypts the
    // one secret `web` stores at rest: a payment processor's webhook signing
    // secret (lib/secret-box.ts). Absent in a deployment that has never set
    // it, which is why every read of it throws loudly rather than defaulting.
    WEBHOOK_KEY: string;
    // Workers Rate Limiting bindings (GA). `RateLimit` comes from the
    // generated worker-configuration.d.ts runtime types. These front the two
    // unauthenticated writes the product has, both into the D1 that also
    // holds every user, session and organization row.
    CAPTURE_EMAIL_LIMITER: RateLimit;
    MCP_REGISTER_LIMITER: RateLimit;
    PASSWORD_AUTH_LIMITER: RateLimit;
    // End-user auth (14 Sep 2026): /api/end-user-token, a D1 write on every
    // call reachable by any signed-in Google account with no team
    // relationship - same reasoning as the two above.
    PUBLIC_CHAT_TOKEN_LIMITER: RateLimit;
    // LAYER 1 - STRANDED'S OWN MERCHANT ACCOUNT (21 Sep 2026). These four are
    // the one place in the product where a write-capable payment credential is
    // correct, and lib/dodo.ts's header says at length why that does not
    // contradict CLAUDE.md's "inbound webhooks only" - that rule is about
    // LAYER 2, a builder's customers paying the builder, which these never
    // touch. All four are OPTIONAL: a deployment without them has no top-up
    // flow, which is the state both environments are in until the Dodo
    // dashboard is configured, and every read checks rather than assuming.
    DODO_API_KEY?: string;
    /** From `wrangler secret put`. Verifies the Layer 1 webhook. */
    DODO_WEBHOOK_SECRET?: string;
    /** The pay-what-you-want one-time product a top-up is a purchase of. */
    DODO_TOPUP_PRODUCT_ID?: string;
  /** The zero-priced recurring product an on-demand mandate hangs off. Not a
   *  subscription anybody pays - see `createMandateCheckout`. Unset means
   *  auto top-up is simply not offered. */
  DODO_MANDATE_PRODUCT_ID?: string;
    /** "test_mode" or absent. Absent means live, so a missing variable fails
     *  towards real money rather than silently taking test payments. */
    DODO_ENVIRONMENT?: string;
    /** Cloudflare Email Sending, for critical notifications only
     *  (notifications.ts). Optional: a deployment without it still records
     *  every notification in-app. */
    EMAIL?: SendEmail;
    NOTIFY_FROM?: string;
  }
}

export {};
