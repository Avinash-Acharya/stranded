"use client";

import { Suspense, useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import posthog from "posthog-js";
import {
  POSTHOG_INGEST_PATH,
  POSTHOG_PROJECT_KEY,
  POSTHOG_UI_HOST,
  analyticsEnabledForHost,
  environmentFromHost,
  sanitizeEventProperties,
  sanitizePath,
  sanitizeUrl,
} from "@/lib/posthog-browser";

// Browser analytics. Mounted once, on the root layout, so it covers the
// marketing pages and the app alike - see posthog-browser.ts for what this
// exists to answer and why none of it could be answered before.
//
// THREE THINGS ARE SWITCHED OFF HERE THAT POSTHOG TURNS ON BY DEFAULT, and
// each is off for the same reason the Workers send dimensions instead of
// payloads (analytics.ts's header, KB §9d.2): this product's screens are full
// of other people's words.
//
//   - **Autocapture.** It reports the text of whatever was clicked. On this
//     app that is a team name, an agent's display name, a memory entry, a
//     line of a chat transcript. There is no per-route switch for it - the
//     setting is global at init - so it is off everywhere rather than on
//     where it would be harmless. Conversions are named events instead,
//     which is better data than a `$autocapture` row anyway.
//   - **Session recording, except on the marketing pages.** A replay of `/`
//     is worth having and contains nothing private; a replay of `/memory` or
//     `/chat` is a video of a team's own knowledge base. Started and stopped
//     per route below rather than left to `maskAllText`, because a masking
//     rule that is one selector away from leaking is the wrong shape of
//     defence for this.
//   - **Cross-session identity.** `persistence: "sessionStorage"` sets no
//     cookie, which is what keeps the landing page free of a consent banner
//     on a page whose own rule is that nothing may hide content. The cost is
//     stated plainly: a visitor who comes back tomorrow is a new person to
//     PostHog, so anonymous retention is not a question this can answer.
//     `memory` would have been the stricter choice and was rejected - it
//     re-generates the id on every page *load*, so one three-page visit
//     becomes three "users" and every visitor count is inflated by a factor
//     nobody can recover. Signed-in people are unaffected either way: they
//     are identified from the session on every visit, below.
const MARKETING_PATHS = new Set(["/", "/terms", "/privacy", "/contact", "/feedback"]);

function AnalyticsInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    if (!analyticsEnabledForHost(window.location.hostname)) return;
    started.current = true;

    posthog.init(POSTHOG_PROJECT_KEY, {
      api_host: POSTHOG_INGEST_PATH,
      ui_host: POSTHOG_UI_HOST,
      persistence: "sessionStorage",
      // Only people we actually identify get a person record. An anonymous
      // visitor still produces a pageview - the funnel and the referrer
      // breakdown are unaffected - but does not create a profile that can
      // never be attached to anything and can never be deleted on request.
      person_profiles: "identified_only",
      autocapture: false,
      capture_pageview: false,
      // The other half of a pageview: how long, and did they leave from the
      // first screen. Bounce rate on `/` is the number that says whether the
      // hero works, and it cannot be computed from arrivals alone.
      capture_pageleave: true,
      disable_session_recording: true,
      // Three more DOM-reading modules, all off for the reason autocapture
      // is. Dead clicks and heatmaps both report what was under the cursor,
      // which on an authenticated screen is a memory entry or a transcript
      // line; surveys is a product this project has not enabled at all, so
      // its bundle is a download for nothing. Remote config switches these
      // on by default, so leaving them unset is a decision made in the
      // PostHog dashboard by whoever clicks there next - not here.
      capture_dead_clicks: false,
      capture_heatmaps: false,
      disable_surveys: true,
      // The one hook that sees every event, including the ones assembled
      // inside the SDK from `window.location` that never pass through any
      // capture call of ours. Without it `$web_vitals` reported the raw URL,
      // invitation id included, beside a correctly-scrubbed `$pageview` -
      // observed on preview, which is why this is a client property rather
      // than something done at the call site.
      sanitize_properties: (properties) =>
        sanitizeEventProperties(properties, window.location.origin),
      // Stamped on every browser event so it lines up with the Worker
      // events, which carry the same key from `wrangler.jsonc`. Every saved
      // insight filters on it; without it the two environments are one number.
      loaded: (ph) => {
        ph.register({ environment: environmentFromHost(window.location.hostname) });
      },
    });
  }, []);

  // Pageviews, sent by hand.
  //
  // The App Router fires no page load between routes, so PostHog's own
  // `capture_pageview` would report the first screen of a session and
  // nothing after it. Sending it here also means the URL passes through
  // `sanitizeUrl` first, which is not optional: this app's real URLs carry
  // invitation ids (a credential), `?next=`, OAuth `state`, and agent names
  // a human typed.
  useEffect(() => {
    if (!started.current || !pathname) return;
    const search = searchParams?.toString() ?? "";
    posthog.capture("$pageview", {
      $current_url: sanitizeUrl(window.location.origin, pathname, search),
      // Explicit, because `$current_url` is sanitized and PostHog would
      // otherwise derive its pathname breakdown from the raw one.
      $pathname: sanitizePath(pathname),
    });
  }, [pathname, searchParams]);

  // Replay, on the marketing pages only.
  useEffect(() => {
    if (!started.current || !pathname) return;
    if (MARKETING_PATHS.has(pathname)) posthog.startSessionRecording();
    else posthog.stopSessionRecording();
  }, [pathname]);

  return null;
}

/**
 * `useSearchParams` opts the whole tree into client-side rendering unless it
 * sits under a Suspense boundary. Without this the landing page - a static
 * page whose whole job is to be fast - would be deopted into a dynamic one
 * by its analytics.
 */
export function AnalyticsProvider() {
  return (
    <Suspense fallback={null}>
      <AnalyticsInner />
    </Suspense>
  );
}

/**
 * Attach the signed-in person to their events. Rendered by `AppShell`, which
 * every authenticated page is inside.
 *
 * **The email address is deliberately not sent.** PostHog resolves people by
 * distinct id and `user.id` is already that; adding the address would publish
 * the whole user list into a third party for no analytical gain, which is the
 * rule `analytics.ts` states for the Workers and which does not stop applying
 * because the call happens in a browser. Same for the display name.
 *
 * `$set_once` for the signup date so a re-identify on a later visit cannot
 * overwrite it with today's.
 */
export function AnalyticsIdentity({
  userId,
  teamId,
  createdAt,
}: {
  userId: string | undefined;
  teamId: string | undefined;
  createdAt: string | undefined;
}) {
  const identified = useRef<string | null>(null);

  useEffect(() => {
    if (!userId || !posthog.__loaded) return;
    if (identified.current === userId) return;
    identified.current = userId;
    posthog.identify(userId, undefined, createdAt ? { signedUpAt: createdAt } : undefined);
  }, [userId, createdAt]);

  // The team, as a PostHog group - the same group type (`team`) the Workers
  // set via `$groupidentify`, so a browser session and an agent turn land on
  // the same team record rather than two. Properties are set server-side at
  // the moments a team's shape changes (auth.ts, server.ts); this only
  // associates, and deliberately sets nothing.
  useEffect(() => {
    if (!teamId || !posthog.__loaded) return;
    posthog.group("team", teamId);
  }, [teamId]);

  return null;
}
