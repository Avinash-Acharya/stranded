"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { environmentFromHost } from "@/lib/posthog-browser";
import { isTrackablePublicPath } from "@/lib/public-paths";

// GOOGLE ANALYTICS, ON THE PUBLIC PAGES ONLY (27 Sep 2026). It is here for
// search: GA4 linked to Search Console is where queries, landing pages and AI
// referrals line up. PostHog stays the product analytics.
//
// The app never reaches Google. The script is not loaded until a public page
// is opened, page views are sent by hand and only for public paths, and on a
// private path `ga-disable-<id>` is set - Google's own opt-out flag, which
// stops every hit, including the enhanced-measurement ones (scroll, outbound
// click) that would otherwise report a dashboard URL. Page addresses go
// without their query string: `?next=`, `?error=` and OAuth `state` live there.
//
// Production host only. Property "Stranded", stream for https://stranded.page.
// The id is public (it is in every page that loads gtag), so it is a constant.
export const GA_MEASUREMENT_ID = "G-0QNCGMG6X2";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function GoogleAnalytics() {
  const pathname = usePathname();
  const [load, setLoad] = useState(false);

  useEffect(() => {
    if (!GA_MEASUREMENT_ID || !pathname) return;
    if (environmentFromHost(window.location.hostname) !== "production") return;
    const trackable = isTrackablePublicPath(pathname);
    (window as unknown as Record<string, boolean>)[`ga-disable-${GA_MEASUREMENT_ID}`] = !trackable;
    if (!trackable) return;
    if (!window.gtag) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag() {
        // gtag.js reads the `arguments` object itself, not an array.
        // eslint-disable-next-line prefer-rest-params
        window.dataLayer!.push(arguments);
      };
      window.gtag("js", new Date());
      window.gtag("config", GA_MEASUREMENT_ID, {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
      });
      setLoad(true);
    }
    window.gtag("event", "page_view", {
      page_location: `${window.location.origin}${pathname}`,
      page_path: pathname,
      page_title: document.title,
    });
  }, [pathname]);

  if (!load) return null;
  return (
    <Script
      src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
      strategy="afterInteractive"
    />
  );
}
