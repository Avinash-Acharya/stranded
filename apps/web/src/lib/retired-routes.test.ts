import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AGENT_TABS } from "./agent-nav";
import { CUSTOMER_AGENT_TABS } from "./customer-nav";

// EVERY LINK IN THE APP, CHECKED AGAINST THE ROUTES THAT ACTUALLY EXIST.
//
// Written 15 Sep 2026, immediately after shipping the tab split, because the
// links did not all move with the pages. Three of them were not cosmetic:
// a vendor's OAuth callback landed on `/agents/<name>`, which is a server
// redirect now, and a redirect DROPS THE QUERY STRING - so `?connected=1` and
// `?error=<why>` both vanished and every outcome looked identical, which is
// the exact confusion the two distinct callback URLs exist to prevent. Sign-in
// landed on a retired list page. A checklist step pointed at a page that would
// only bounce somewhere else.
//
// None of that is type-checkable: a path is a string, and a string that
// redirects still "works" well enough that clicking it in a browser looks
// fine. What makes it findable is that a retired route has a shape - the bare
// `/agents`, `/agents/<name>` with no tab, `/memory` - so the shapes can be
// banned outright and the sanctioned builder (`agentTabHref`) left as the way
// to write one. A literal that survives this test is either a real route or a
// deliberate entry in ALLOWED below.
//
// Deliberately a text scan, not an AST walk: the property here is about what
// the file SAYS, the failure mode is a typo-level literal, and a regex that
// misses an exotic call shape only under-reports. It never invents a failure.

const SRC = path.resolve(__dirname, "..");
const TAB_SEGMENTS = new Set(AGENT_TABS.map((t) => t.segment));
// The customer side grew the same shape on 17 Sep 2026, so it inherits the
// same rule: `/dashboard/a/<team>/<agent>` is a redirect now, and a redirect
// drops the query string.
const CUSTOMER_TAB_SEGMENTS = new Set(CUSTOMER_AGENT_TABS.map((t) => t.segment));
const CUSTOMER_PREFIX = "/dashboard/a/";

/** Paths that are real routes despite matching a banned shape. */
const ALLOWED = new Set(["/agents/new"]);

/** Files whose job is to name a retired route - the redirects themselves,
 *  and the module that builds the sanctioned ones. */
const EXEMPT_FILES = new Set([
  path.join("lib", "agent-nav.ts"),
  path.join("lib", "customer-nav.ts"),
  path.join("app", "agents", "page.tsx"),
  path.join("app", "agents", "[name]", "page.tsx"),
  path.join("app", "dashboard", "a", "[team]", "[agent]", "page.tsx"),
  path.join("app", "memory", "page.tsx"),
]);

/** `href="..."`, `href={`...`}`, `router.push("...")`, `redirect("...")`.
 *  Only navigation - a fetch of `/api/team/memory` is a different thing that
 *  happens to share a prefix. */
const NAV =
  /(?:href=|router\.(?:push|replace)\(|redirect\()\s*\{?\s*[`"']([^`"'\n]*)[`"']/g;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...sourceFiles(full));
      continue;
    }
    if (!/\.tsx?$/.test(entry) || entry.endsWith(".test.ts")) continue;
    out.push(full);
  }
  return out;
}

/** Why this target is not a route, or null if it is fine. `${...}` inside a
 *  template literal is left in place - a segment is a segment whether it is
 *  spelled out or interpolated. */
function complaint(target: string): string | null {
  if (ALLOWED.has(target)) return null;
  if (target === "/memory" || target.startsWith("/memory/")) {
    return "/memory is retired - knowledge is a tab on the agent (agentTabHref(name, 'knowledge'))";
  }
  if (target === "/agents" || target === "/agents/") {
    return "the agent list is retired - link a tab (agentTabHref) or /overview";
  }
  if (target.startsWith(CUSTOMER_PREFIX)) {
    // `/dashboard/a/<team>/<agent>/<tab>` - five segments, last one known.
    const segments = target.slice(1).split("/");
    const tab = segments[4]?.split("?")[0];
    if (segments.length < 5 || !tab || !CUSTOMER_TAB_SEGMENTS.has(tab)) {
      return `/dashboard/a/<team>/<agent> redirects and drops the query string - name a tab (customerAgentHref), got "${target}"`;
    }
    return null;
  }
  if (!target.startsWith("/agents/")) return null;

  const segments = target.slice(1).split("/");
  const tab = segments[2]?.split("?")[0];
  if (segments.length < 3 || !tab || !TAB_SEGMENTS.has(tab)) {
    return `/agents/<name> redirects and drops the query string - name a tab (agentTabHref), got "${target}"`;
  }
  return null;
}

describe("no link points at a retired route", () => {
  const files = sourceFiles(SRC);

  it("finds the app to scan", () => {
    // A scan that silently matched nothing would pass forever.
    expect(files.length).toBeGreaterThan(50);
  });

  it("rejects the shapes that were actually wrong, and accepts real routes", () => {
    // Each of the first four is a link this app really shipped.
    expect(complaint("/agents")).toContain("retired");
    expect(complaint("/memory")).toContain("retired");
    expect(complaint("/agents/${encodeURIComponent(a.name)}")).toContain("drops the query");
    expect(complaint("/agents/${name}?connected=1")).toContain("drops the query");
    expect(complaint("/agents/new")).toBeNull();
    expect(complaint("/agents/${encodeURIComponent(name)}/triggers")).toBeNull();
    expect(complaint("/agents/triage/settings")).toBeNull();
    expect(complaint("/overview")).toBeNull();
    // A fetch is not navigation, and the API path is not this rule's business.
    expect(complaint("/api/team/memory")).toBeNull();
    // The customer side, same rule.
    expect(complaint("/dashboard/a/${team.slug}/${agent.name}")).toContain("drops the query");
    expect(complaint("/dashboard/a/acme/triage/chat")).toBeNull();
    expect(complaint("/dashboard/a/acme/triage/setup")).toBeNull();
    expect(complaint("/dashboard/connections")).toBeNull();
  });

  it("has no navigation to a page that no longer exists", () => {
    const failures: string[] = [];
    for (const file of files) {
      const rel = path.relative(SRC, file);
      if (EXEMPT_FILES.has(rel)) continue;
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(NAV)) {
        const why = complaint(match[1]);
        if (why) failures.push(`${rel}: ${why}`);
      }
    }
    expect(failures).toEqual([]);
  });
});
