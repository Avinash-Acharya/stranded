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
    // Workers Rate Limiting bindings (GA). `RateLimit` comes from the
    // generated worker-configuration.d.ts runtime types. These front the two
    // unauthenticated writes the product has, both into the D1 that also
    // holds every user, session and organization row.
    CAPTURE_EMAIL_LIMITER: RateLimit;
    MCP_REGISTER_LIMITER: RateLimit;
    // End-user auth (14 Sep 2026): /api/end-user-token, a D1 write on every
    // call reachable by any signed-in Google account with no team
    // relationship - same reasoning as the two above.
    PUBLIC_CHAT_TOKEN_LIMITER: RateLimit;
  }
}

export {};
