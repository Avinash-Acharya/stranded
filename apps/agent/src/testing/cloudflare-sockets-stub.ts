// Plain vitest (this repo has no @cloudflare/vitest-pool-workers) can't
// resolve the real "cloudflare:sockets" module specifier - vitest.config.ts
// aliases it to this stub so files that import `connect` from it at module
// scope (server.ts, tools/imap.ts) still load under test. Never actually
// invoked by any test: imap.ts's own `run()` has no test file (same as
// sentry.ts's precedent - only imap-client.ts and bucket-a-credentials.ts,
// which take `connect` as an injected parameter, are unit-tested).
export function connect(): never {
  throw new Error("cloudflare:sockets is not available in this test environment");
}
