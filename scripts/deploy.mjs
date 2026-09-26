#!/usr/bin/env node
// One deploy path for both environments.
//
// WHY THIS EXISTS. Production and preview are separate Workers whose only
// distinguishing mark at the command line is a `--env preview` flag. Getting
// that flag wrong does not fail - it succeeds, and writes one environment's
// bindings onto the other environment's Worker. That happened on 31 Aug 2026:
// the preview agent was deployed with the production config and spent a day
// pointed at the production R2 buckets and, worse, the production credential
// vault key, which made every team's stored API key silently undecryptable.
//
// So the flag is not typed by hand any more. You name the environment, this
// script derives everything else, prints exactly which Workers it is about to
// overwrite, and refuses to deploy code that does not typecheck or pass tests.
//
// Usage:
//   node scripts/deploy.mjs preview
//   node scripts/deploy.mjs production
//
//   --only <app>     just one app; repeatable (sandbox, agent, web, admin)
//   --with-admin     include the shared admin console - see SHARED below
//   --skip-checks    deploy without typecheck/tests (you will be asked why)
//   --plan           print what would happen and exit
//   --yes            skip the production confirmation (for non-interactive use)

import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { stdin, stdout } from "node:process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const C = {
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
};

// Deploy order is dependency order: `web` holds a service binding to `agent`,
// so the agent goes first and a broken agent deploy stops the web deploy from
// happening at all. `admin` is last because nothing depends on it.
//
// `sandbox` goes FIRST, ahead of the agent that binds to it, for the same
// dependency reason - but it is the one app here whose deploy provisions a
// CONTAINER IMAGE, so the first deploy of it takes minutes rather than
// seconds and a registry problem fails it in a way the others cannot fail.
// That is exactly why it is its own Worker: a broken image stops agents
// running code and stops nothing else. If a run is in a hurry and the
// sandbox has not changed, `--only agent --only web` skips it.
const APPS = {
  sandbox: {
    dir: "apps/sandbox",
    worker: { production: "stranded-sandbox", preview: "stranded-sandbox-preview" },
    script: { production: "deploy", preview: "deploy:preview" },
    // No health probe: this Worker has `workers_dev: false` and no routes,
    // so there is deliberately no URL to probe. Reachability is proven by
    // the agent's own calls, not by an endpoint that would have to exist
    // only for checking.
    checks: false,
  },
  agent: {
    dir: "apps/agent",
    worker: { production: "stranded-agent", preview: "stranded-agent-preview" },
    script: { production: "deploy", preview: "deploy:preview" },
    checks: true,
  },
  web: {
    dir: "apps/web",
    worker: { production: "stranded-web", preview: "stranded-web-preview" },
    script: { production: "deploy", preview: "deploy:preview" },
    checks: true,
    // THE HOST A SHARED LINK'S IMAGE IS FETCHED FROM (26 Sep 2026). `/`, /faq
    // and /docs are prerendered, so their og:image is written at BUILD time
    // and a runtime var cannot reach it. Without this every preview page
    // pointed its card at stranded.page - production's image, which is the
    // old one until production is deployed too. Each run builds its own, so
    // naming the host here is per environment, not baked into both.
    buildEnv: {
      production: { NEXT_PUBLIC_SITE_ORIGIN: "https://stranded.page" },
      preview: { NEXT_PUBLIC_SITE_ORIGIN: "https://preview.stranded.page" },
    },
  },
  admin: {
    dir: "apps/admin",
    // SHARED: one Worker serves both environments - the console picks its
    // target agent from a dropdown. So deploying it during a *preview* run
    // still ships to whoever opens the production console. Opt-in only.
    worker: { production: "stranded-admin", preview: "stranded-admin" },
    script: { production: "deploy", preview: "deploy" },
    checks: false,
    shared: true,
  },
};
const ORDER = ["sandbox", "agent", "web", "admin"];

// Checked after deploying. The agent Workers answering 401 is the pass
// condition, not a failure: they reject any request without a capability
// token, so a 200 there would mean the auth gate had come off.
//
// The agent probe hits an authenticated API route, not `/` (9 Sep 2026).
// `/` used to fall through to the identity gate and 401, which is what this
// check read as proof the gate was on - but once the Day-1 static chat page
// moved above that gate and behind ENABLE_DEBUG_ROUTES, `/` started
// answering 404 in both environments. The check failed, correctly: a 404
// from a route that never reaches `resolveIdentity` proves nothing about
// whether the gate is on. Probing a real `/api/team/*` route restores the
// meaning. If this ever returns 200, the gate really is off.
const HEALTH = {
  production: [
    { url: "https://stranded.page/api/auth/ok", expect: 200, note: "better-auth + D1" },
    { url: "https://stranded.page/", expect: 200, note: "app" },
    { url: "https://feedback.stranded.page/", expect: 200, note: "feedback board" },
    { url: "https://stranded-agent.stranded.workers.dev/api/team/agents", expect: 401, note: "agent (401 = gate on)" },
  ],
  preview: [
    { url: "https://preview.stranded.page/api/auth/ok", expect: 200, note: "better-auth + D1" },
    { url: "https://preview.stranded.page/", expect: 200, note: "app" },
    { url: "https://preview.stranded.page/feedback", expect: 200, note: "feedback board (inline)" },
    { url: "https://stranded-agent-preview.stranded.workers.dev/api/team/agents", expect: 401, note: "agent (401 = gate on)" },
  ],
};

function die(msg) {
  console.error(`\n${C.red("✗")} ${msg}\n`);
  process.exit(1);
}

function run(cmd, args, cwd, env) {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: true, env: { ...process.env, ...env } });
  return r.status === 0;
}

function parseArgs(argv) {
  const out = { env: null, only: [], withAdmin: false, skipChecks: false, plan: false, yes: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "preview" || a === "production") out.env = a;
    else if (a === "--only") out.only.push(argv[++i]);
    else if (a === "--with-admin") out.withAdmin = true;
    else if (a === "--skip-checks") out.skipChecks = true;
    else if (a === "--plan") out.plan = true;
    else if (a === "--yes" || a === "-y") out.yes = true;
    else die(`Unknown argument: ${a}`);
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));

if (!args.env) {
  die(
    "Name the environment explicitly: `preview` or `production`.\n" +
      "  There is no default on purpose - a default is how the wrong one gets deployed.",
  );
}
for (const name of args.only) {
  if (!APPS[name]) die(`--only ${name}: not an app. Choose from ${Object.keys(APPS).join(", ")}.`);
}

const selected = args.only.length
  ? ORDER.filter((n) => args.only.includes(n))
  : ORDER.filter((n) => !APPS[n].shared || args.withAdmin);

if (!selected.length) die("Nothing selected to deploy.");

const isProd = args.env === "production";

console.log("");
console.log(C.bold(`  Deploying to ${isProd ? C.red("PRODUCTION") : C.cyan("preview")}`));
console.log("");
for (const name of selected) {
  const app = APPS[name];
  const shared = app.shared ? C.yellow("  ← SHARED, also serves production") : "";
  console.log(`    ${name.padEnd(6)} ${C.dim("→")} ${C.bold(app.worker[args.env])}${shared}`);
}
console.log("");
if (isProd) {
  console.log(`    ${C.dim("live at")} stranded.page, feedback.stranded.page`);
} else {
  console.log(`    ${C.dim("live at")} preview.stranded.page`);
}
if (selected.includes("admin") && !isProd) {
  console.log("");
  console.log(
    C.yellow("    Warning: the admin console is one Worker for both environments.") +
      "\n    Deploying it here also changes what production operators see.",
  );
}
console.log("");

if (args.plan) {
  console.log(C.dim("  --plan given; nothing deployed.\n"));
  process.exit(0);
}

// Checks first. A failing test after a deploy is a fact about production;
// before a deploy it is just a red terminal.
if (args.skipChecks) {
  console.log(C.yellow("  Skipping typecheck and tests (--skip-checks).\n"));
} else {
  for (const name of selected) {
    const app = APPS[name];
    if (!app.checks) continue;
    const cwd = resolve(ROOT, app.dir);
    console.log(C.dim(`  → typecheck ${name}`));
    if (!run("npx", ["tsc", "--noEmit"], cwd)) die(`${name}: typecheck failed. Nothing deployed.`);
    console.log(C.dim(`  → tests ${name}`));
    if (!run("npm", ["test"], cwd)) die(`${name}: tests failed. Nothing deployed.`);
  }
  console.log(`\n  ${C.green("✓")} checks passed\n`);
}

// Production needs a deliberate act. Typing the word beats pressing y: it is
// the difference between agreeing and noticing.
if (isProd && !args.yes) {
  if (!stdin.isTTY) {
    die("Refusing to deploy to production non-interactively. Pass --yes if that is genuinely what you want.");
  }
  const rl = createInterface({ input: stdin, output: stdout });
  const answer = await rl.question(`  Type ${C.bold("production")} to deploy, anything else to abort: `);
  rl.close();
  if (answer.trim() !== "production") {
    console.log(C.dim("\n  Aborted. Nothing deployed.\n"));
    process.exit(0);
  }
  console.log("");
}

const deployed = [];
for (const name of selected) {
  const app = APPS[name];
  const cwd = resolve(ROOT, app.dir);
  const script = app.script[args.env];
  console.log(C.bold(`\n  ── ${name} → ${app.worker[args.env]} ──\n`));
  if (!run("npm", ["run", script], cwd, app.buildEnv?.[args.env])) {
    die(
      `${name} failed to deploy.\n  Already deployed this run: ${deployed.join(", ") || "nothing"}.\n` +
        `  Fix and re-run; deploys are idempotent, so repeating the whole command is safe.`,
    );
  }
  deployed.push(name);
}

// Post-deploy health. Not a substitute for using the thing, but it catches the
// class of failure where a deploy reports success and the Worker 500s on boot.
console.log(C.bold(`\n  ── health ──\n`));
let bad = 0;
for (const check of HEALTH[args.env]) {
  let status = 0;
  try {
    const res = await fetch(check.url, { redirect: "manual" });
    status = res.status;
  } catch {
    status = 0;
  }
  const ok = status === check.expect;
  if (!ok) bad++;
  const mark = ok ? C.green("✓") : C.red("✗");
  const shown = status === 0 ? "unreachable" : String(status);
  console.log(`    ${mark} ${shown.padEnd(11)} ${check.url}  ${C.dim(check.note)}`);
}

console.log("");
if (bad) {
  console.log(`  ${C.red(`${bad} check(s) failed`)} — the deploy landed but something is wrong.\n`);
  process.exit(1);
}
console.log(`  ${C.green("✓")} ${deployed.join(", ")} deployed to ${args.env}\n`);
