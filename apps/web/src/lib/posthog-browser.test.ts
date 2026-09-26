import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  POSTHOG_INGEST_PATH,
  POSTHOG_PROJECT_KEY,
  UNKNOWN_ENVIRONMENT,
  analyticsEnabledForHost,
  environmentFromHost,
  sanitizeEventProperties,
  sanitizePath,
  sanitizeSearch,
  sanitizeUrl,
} from "./posthog-browser";
import { UNKNOWN_ENVIRONMENT as SERVER_UNKNOWN_ENVIRONMENT } from "./analytics";

describe("environmentFromHost", () => {
  // The reason this is a function and not a NEXT_PUBLIC_ variable: both
  // deploys run the same `next build`, so a baked value would label preview
  // as production with no symptom.
  it("names the two real deployments", () => {
    expect(environmentFromHost("stranded.page")).toBe("production");
    expect(environmentFromHost("feedback.stranded.page")).toBe("production");
    expect(environmentFromHost("preview.stranded.page")).toBe("preview");
  });

  it("does not let preview pass as production", () => {
    // The unanchored-regex trap from next.config.ts, in a different shape:
    // "stranded.page" is a suffix of "preview.stranded.page", so anything
    // matching by `endsWith` would get this wrong in the dangerous direction.
    expect(environmentFromHost("preview.stranded.page")).not.toBe("production");
  });

  it("is case-insensitive", () => {
    expect(environmentFromHost("STRANDED.PAGE")).toBe("production");
  });

  it("returns unknown for a host it does not recognise", () => {
    expect(environmentFromHost("stranded-web-preview.stranded.workers.dev")).toBe(
      UNKNOWN_ENVIRONMENT,
    );
    expect(environmentFromHost("evil.example.com")).toBe(UNKNOWN_ENVIRONMENT);
  });

  // Both halves of the product have to spell an unlabelled event the same
  // way or a filter for one misses the other.
  it("agrees with the server on what unknown is called", () => {
    expect(UNKNOWN_ENVIRONMENT).toBe(SERVER_UNKNOWN_ENVIRONMENT);
  });
});

describe("analyticsEnabledForHost", () => {
  it("runs on the two deployed hosts and nowhere else", () => {
    expect(analyticsEnabledForHost("stranded.page")).toBe(true);
    expect(analyticsEnabledForHost("preview.stranded.page")).toBe(true);
    expect(analyticsEnabledForHost("localhost")).toBe(false);
    expect(analyticsEnabledForHost("127.0.0.1")).toBe(false);
    expect(analyticsEnabledForHost("stranded-web.stranded.workers.dev")).toBe(false);
  });
});

describe("sanitizePath", () => {
  it("leaves a static route alone", () => {
    expect(sanitizePath("/")).toBe("/");
    expect(sanitizePath("/agents")).toBe("/agents");
    expect(sanitizePath("/memory")).toBe("/memory");
    expect(sanitizePath("/org/billing")).toBe("/org/billing");
  });

  // An agent's slug is derived from a display name a human typed, which
  // analytics.ts forbids sending, and it is unbounded cardinality besides -
  // a Top Pages table would grow one row per agent per team.
  it("collapses an agent name", () => {
    expect(sanitizePath("/agents/issue-triage")).toBe("/agents/:name");
    expect(sanitizePath("/agents/issue-triage/settings")).toBe("/agents/:name/settings");
  });

  it("collapses a team slug in an MCP path", () => {
    expect(sanitizePath("/api/mcp/t/acme")).toBe("/api/mcp/t/:name");
    expect(sanitizePath("/api/mcp/t/acme/a/billing-bot")).toBe("/api/mcp/t/:name/a/:name");
  });

  it("survives a trailing slash without inventing a segment", () => {
    expect(sanitizePath("/agents/")).toBe("/agents/");
  });
});

describe("sanitizeSearch", () => {
  // The invitation id is the credential - anyone holding it can join a team -
  // and `?token=` is a capability token. Neither may reach a third party.
  it("drops everything that is not attribution", () => {
    expect(sanitizeSearch("?id=inv_abc123")).toBe("");
    expect(sanitizeSearch("?token=eyJhbGciOi")).toBe("");
    expect(sanitizeSearch("?next=/agents/issue-triage&state=xyz")).toBe("");
  });

  it("keeps the campaign parameters", () => {
    expect(sanitizeSearch("?utm_source=hn&utm_medium=social")).toBe(
      "?utm_source=hn&utm_medium=social",
    );
    expect(sanitizeSearch("?ref=producthunt")).toBe("?ref=producthunt");
  });

  it("keeps attribution and drops the rest of the same query string", () => {
    expect(sanitizeSearch("?utm_source=hn&id=inv_abc123")).toBe("?utm_source=hn");
  });

  it("is empty for an empty query", () => {
    expect(sanitizeSearch("")).toBe("");
    expect(sanitizeSearch("?")).toBe("");
  });
});

describe("sanitizeUrl", () => {
  it("keeps the origin, which is how the environment is readable in a URL", () => {
    expect(sanitizeUrl("https://stranded.page", "/", "?utm_source=hn")).toBe(
      "https://stranded.page/?utm_source=hn",
    );
  });

  it("strips a real invitation link end to end", () => {
    expect(sanitizeUrl("https://stranded.page", "/accept-invite", "?id=inv_abc123")).toBe(
      "https://stranded.page/accept-invite",
    );
  });

  it("strips a real agent page end to end", () => {
    expect(sanitizeUrl("https://stranded.page", "/agents/billing-bot", "?tab=triggers")).toBe(
      "https://stranded.page/agents/:name",
    );
  });
});

describe("sanitizeEventProperties", () => {
  const ORIGIN = "https://preview.stranded.page";

  // The regression this exists for, verbatim. A load of
  // /?utm_source=verify&id=should_be_stripped on deployed preview produced a
  // correctly-scrubbed $pageview next to a $web_vitals carrying the raw
  // query string - because the SDK builds that one from window.location and
  // it never passes through our capture call.
  it("scrubs a URL on an event we never wrote", () => {
    const props = sanitizeEventProperties(
      { $current_url: `${ORIGIN}/?utm_source=verify&id=should_be_stripped` },
      ORIGIN,
    );
    expect(props.$current_url).toBe(`${ORIGIN}/?utm_source=verify`);
  });

  it("catches every URL-shaped key, not a list of the ones we thought of", () => {
    const props = sanitizeEventProperties(
      {
        $current_url: `${ORIGIN}/agents/billing-bot?tab=x`,
        $session_entry_url: `${ORIGIN}/accept-invite?id=inv_abc123`,
        $some_future_url: `${ORIGIN}/agents/billing-bot`,
      },
      ORIGIN,
    );
    expect(props.$current_url).toBe(`${ORIGIN}/agents/:name`);
    expect(props.$session_entry_url).toBe(`${ORIGIN}/accept-invite`);
    expect(props.$some_future_url).toBe(`${ORIGIN}/agents/:name`);
  });

  it("collapses pathname keys too", () => {
    const props = sanitizeEventProperties(
      { $pathname: "/agents/billing-bot", $prev_pageview_pathname: "/agents/other-bot" },
      ORIGIN,
    );
    expect(props.$pathname).toBe("/agents/:name");
    expect(props.$prev_pageview_pathname).toBe("/agents/:name");
  });

  // Somebody else's URL is the entire point of the property.
  it("leaves a foreign referrer alone", () => {
    const props = sanitizeEventProperties(
      { $referrer: "https://news.ycombinator.com/item?id=12345" },
      ORIGIN,
    );
    expect(props.$referrer).toBe("https://news.ycombinator.com/item?id=12345");
  });

  // ...but our own invitation link is the likeliest internal referrer there is.
  it("scrubs a referrer pointing back at us", () => {
    const props = sanitizeEventProperties(
      { $referrer: `${ORIGIN}/accept-invite?id=inv_abc123` },
      ORIGIN,
    );
    expect(props.$referrer).toBe(`${ORIGIN}/accept-invite`);
  });

  // Destroying a value whose shape we do not recognise is worse than
  // passing it through - "$direct" is a real, meaningful referrer value.
  it("passes through anything that is not a URL", () => {
    const props = sanitizeEventProperties(
      { $referrer: "$direct", $current_url: "", $lib: "web", $screen_height: 1080 },
      ORIGIN,
    );
    expect(props.$referrer).toBe("$direct");
    expect(props.$current_url).toBe("");
    expect(props.$lib).toBe("web");
    expect(props.$screen_height).toBe(1080);
  });
});

describe("the reverse proxy, as next.config.ts actually spells it", () => {
  // POSTHOG_INGEST_PATH and the rewrite rules are the same fact in two
  // files, and next.config.ts cannot import from src/ (it is build config,
  // evaluated outside the app's module graph). So it is asserted as text.
  // A mismatch here has no error and no symptom - the SDK just posts into a
  // 404 forever - which is why it is worth a test at all.
  const config = readFileSync(new URL("../../next.config.ts", import.meta.url), "utf8");

  it("routes the SDK's own assets to the assets host, both prefixes", () => {
    expect(config).toContain(`source: "${POSTHOG_INGEST_PATH}/static/:path*"`);
    expect(config).toContain(`source: "${POSTHOG_INGEST_PATH}/array/:path*"`);
    expect(config).toContain("https://us-assets.i.posthog.com/static/:path*");
    expect(config).toContain("https://us-assets.i.posthog.com/array/:path*");
  });

  it("routes everything else to the event API", () => {
    expect(config).toContain(`source: "${POSTHOG_INGEST_PATH}/:path*"`);
    expect(config).toContain("https://us.i.posthog.com/:path*");
  });

  // Order is the whole bug: a catch-all placed first swallows both asset
  // rules, which does not break capture - only the recorder script and the
  // remote config - so it surfaces as "replay stopped working" long after.
  it("puts the catch-all last", () => {
    const staticAt = config.indexOf(`source: "${POSTHOG_INGEST_PATH}/static/:path*"`);
    const arrayAt = config.indexOf(`source: "${POSTHOG_INGEST_PATH}/array/:path*"`);
    const catchAllAt = config.indexOf(`source: "${POSTHOG_INGEST_PATH}/:path*"`);
    expect(staticAt).toBeGreaterThan(-1);
    expect(catchAllAt).toBeGreaterThan(arrayAt);
    expect(arrayAt).toBeGreaterThan(staticAt);
  });

  // PostHog's endpoints all end in a slash; without this Next answers every
  // capture POST with a 308 first, which sendBeacon on unload cannot follow.
  it("disables Next's trailing-slash redirect", () => {
    expect(config).toContain("skipTrailingSlashRedirect: true");
  });

  // The guide's own placeholder, and therefore the one on blocklists.
  it("does not use a path a blocker looks for", () => {
    expect(["/ingest", "/analytics", "/tracking", "/telemetry", "/posthog"]).not.toContain(
      POSTHOG_INGEST_PATH,
    );
  });
});

describe("POSTHOG_PROJECT_KEY", () => {
  // A project key is public by design and this one is already a committed
  // `vars` entry in both wrangler.jsonc files. This test exists so that the
  // day someone pastes a *personal* API key here (the one that reads data,
  // prefixed `phx_`) it fails rather than shipping to every browser.
  it("is a project key, not a personal one", () => {
    expect(POSTHOG_PROJECT_KEY.startsWith("phc_")).toBe(true);
  });
});
