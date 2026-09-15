import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// THE LINKS THIS WORKER SENDS A BROWSER TO.
//
// This Worker hands the browser a URL in exactly two situations, and both are
// the end of an OAuth round trip it cannot retry: a vendor MCP connect
// (`configureSession`) and a Slack install. Nothing in either flow is typed
// against apps/web's routes, so when the builder app split `/agents/<name>`
// into tabs on 15 Sep 2026, both kept pointing at a path that is a REDIRECT
// now - and a redirect drops the query string, which is the entire payload
// here: `?connected=1` versus `?error=<why>` is how the page tells a finished
// connection from a failed one. Every outcome started looking like the same
// blank Settings tab.
//
// So: a link into the builder app names a tab. `/agents/<name>` alone does
// not, and neither does the retired list page. A text scan rather than a
// type - the value is assembled from a template literal at the point of use,
// which is precisely why nothing else was checking it.

const SRC = __dirname;
const AGENT_TABS = [
  "settings",
  "knowledge",
  "schedule",
  "triggers",
  "connections",
  "listing",
  "analytics",
];

/** A path into the builder app, as written: after a `}` (the interpolated
 *  origin), a quote or a backtick. Deliberately not anchored to
 *  `WEB_PUBLIC_URL` itself - the Slack callback builds its origin into a
 *  local first, so the path and the env var are not on the same line, and
 *  anchoring there is what let that one through the first draft of this
 *  test. */
const WEB_LINK = /[}"'`](\/(?:agents|memory)(?:\/[A-Za-z0-9_${}().\-/]*)?)/g;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...sourceFiles(full));
      continue;
    }
    if (!entry.endsWith(".ts") || entry.endsWith(".test.ts")) continue;
    out.push(full);
  }
  return out;
}

/** Prose is not a link. A comment naming `/agents/:name` is describing the
 *  route this Worker's data feeds, not sending anybody there. */
function codeLines(text: string): string {
  return text
    .split("\n")
    .filter((line) => {
      const t = line.trimStart();
      return !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*");
    })
    .join("\n");
}

function complaint(target: string): string | null {
  const clean = target.split("?")[0].replace(/\/$/, "");
  if (clean === "/memory") return "team memory is not a page in the builder app any more";
  if (clean === "/agents") return "the builder's agent list is retired";
  if (!clean.startsWith("/agents/")) return null;
  const segments = clean.slice(1).split("/");
  const tab = segments[2];
  if (segments.length < 3 || !tab || !AGENT_TABS.includes(tab)) {
    return `/agents/<name> redirects and drops the query string, so "${target}" loses its ?connected= / ?error= - name a tab`;
  }
  return null;
}

describe("links into the builder app", () => {
  it("name a tab, never a route that redirects", () => {
    const failures: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const text = codeLines(readFileSync(file, "utf8"));
      for (const match of text.matchAll(WEB_LINK)) {
        const why = complaint(match[1]);
        if (why) failures.push(`${path.relative(SRC, file)}: ${why}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("scans the file that actually builds them", () => {
    // server.ts is where both OAuth callbacks live; a scan that stopped
    // finding them would pass silently forever. Both are asserted: the vendor
    // callback and the Slack one are built differently, and the first draft
    // of this test saw only one of them.
    const text = codeLines(readFileSync(path.join(SRC, "server.ts"), "utf8"));
    const found = [...text.matchAll(WEB_LINK)].map((m) => m[1]);
    expect(found.filter((p) => p.startsWith("/agents/")).length).toBeGreaterThanOrEqual(3);
  });

  it("rejects the shapes that broke, and accepts the ones that fixed them", () => {
    expect(complaint("/agents/${agentName}?connected=1")).toContain("name a tab");
    expect(complaint("/agents/${encodeURIComponent(claims.agentName)}")).toContain("name a tab");
    expect(complaint("/agents")).toContain("retired");
    expect(complaint("/agents/${agentName}/connections?connected=1")).toBeNull();
    expect(complaint("/agents/${encodeURIComponent(claims.agentName)}/triggers")).toBeNull();
  });
});
