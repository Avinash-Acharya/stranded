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
    // Workers Rate Limiting binding (GA) - fronts POST /api/capture-email,
    // the one unauthenticated write in the product. `RateLimit` comes from
    // the generated worker-configuration.d.ts runtime types.
    CAPTURE_EMAIL_LIMITER: RateLimit;
  }
}

export {};
