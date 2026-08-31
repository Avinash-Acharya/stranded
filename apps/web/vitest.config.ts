import path from "node:path";
import { defineConfig } from "vitest/config";

// apps/web had no test setup at all until now - every one of the repo's
// tests lived in apps/agent, while the half holding auth, role gates, the
// one-team cap and the invite flow had none. That gap has already cost
// something concrete: the team-creation cap shipped checking a column that
// was empty in every row, which a single test against the real predicate
// would have caught.
//
// Deliberately minimal: no jsdom, no component testing, no @cloudflare/
// vitest-pool-workers. This runs the pure, dependency-free modules under
// src/lib - the same shape apps/agent settled on for exactly the same
// reason. Anything needing a Worker runtime or a D1 binding stays untested
// here rather than being faked convincingly enough to be misleading.
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
