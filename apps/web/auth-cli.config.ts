// CLI-only, build-time schema introspection config. Never imported by
// src/app or src/lib/auth.ts. `@better-auth/cli generate` needs a plain,
// statically importable betterAuth() instance to derive the organization
// plugin's table/field shape from — it does not execute a request, so this
// never actually touches a live database. The KB's trap 2 (§14a.3, factory
// not singleton) is about the *runtime* instance in src/lib/auth.ts; this
// file is not that instance and must never be wired into a route.
//
// Keep this file's plugin config in sync by hand with src/lib/auth.ts —
// same plugins, same schema-affecting options. If they drift, the
// generated schema won't match what the runtime factory expects.
import { betterAuth } from "better-auth";
import { mcp, organization } from "better-auth/plugins";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";

const db = drizzle(new Database(":memory:"));

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "sqlite" }),
  emailAndPassword: { enabled: true },
  // Schema-affecting, so it has to be here too: without it `auth:generate`
  // regenerates `user` without the three plan columns and silently drops
  // them. Values duplicated rather than imported from src/lib/plan.ts on
  // purpose - this file is a standalone node/better-sqlite3 instance and
  // must not pull in a module that types against D1. Keep in sync with
  // src/lib/auth.ts by hand, like the rest of this file.
  user: {
    additionalFields: {
      plan: { type: "string", required: false, input: false, defaultValue: "pro" },
      planGrantedAt: { type: "date", required: false, input: false },
      planNote: { type: "string", required: false, input: false },
    },
  },
  // Trap 1 (§14a.3): organization = our team. better-auth's own `teams`
  // sub-feature (groups inside an org) stays off — do not enable it.
  plugins: [
    organization({ allowUserToCreateOrganization: true }),
    // KB §14 item 6: schema-affecting only (oauthApplication/
    // oauthAccessToken/oauthConsent tables) — options that don't change the
    // schema (loginPage, resource) are omitted, matching this file's stated
    // purpose (schema introspection, not a runtime instance).
    mcp({ loginPage: "/login" }),
  ],
});
