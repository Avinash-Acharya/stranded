import type { ReactNode } from "react";
import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { AnalyticsProvider } from "@/components/app/analytics-provider";
import { GoogleAnalytics } from "@/components/app/google-analytics";
import { QueryProvider } from "@/components/app/query-provider";
import { ThemeScript } from "@/components/app/theme-script";
import { POPUP_CLOSE_SCRIPT } from "@/lib/connect-popup";
import { LEGAL_CONFIG } from "@/lib/legal-config";
import { SITE_SHARE_DESCRIPTION, SITE_SHARE_IMAGE, SITE_SHARE_TITLE } from "@/lib/share-copy";
import "./globals.css";

// Typeface pass (Sep 2026). Was Lato + Geist Mono; both were replaced for
// legibility at the sizes this product actually sets text at, which is small.
// §14d's "Geist/Lato type" line is superseded by this - the rest of the
// Modern-Brutalist system (OKLCH tokens, 2-6px radius, hard offset shadows,
// mix-blend-difference nav, four hues) is untouched and still closed.
//
// Why these two, and why it was never only a typeface problem:
//
// - Lato's x-height is roughly 0.51em. Inter's is roughly 0.73em, and it was
//   drawn for screens at small sizes rather than adapted to them. At the
//   11-13px this UI leans on, that difference is most of the legibility gap.
// - Geist Mono is tight and thin below ~12px. JetBrains Mono has taller
//   lowercase, more open counters and wider default spacing, and is meant to
//   be read as running text rather than only glanced at.
// - Both are variable fonts, so unlike Lato there is no weight array to keep
//   in sync - the full 100-900 range ships either way.
//
// The other half of the same pass lives at the call sites: paragraphs that
// were set in 11px mono with leading-relaxed are now sans at 13px. Mono is
// for labels, ids, codes, numbers and terminal-style blocks - things read as
// tokens. A paragraph set in mono is slower to read whatever the face is, so
// swapping only the fonts would have fixed the smaller half of this.
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
  variable: "--font-jetbrains-mono",
});
const inter = Inter({
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
  fallback: ["system-ui", "arial"],
  variable: "--font-inter",
});

// One social card, shared by every link on the site (9 Sep 2026).
//
// Defined on the root layout so it is inherited rather than repeated: Next
// merges metadata per segment, and a page that sets only `title` and
// `description` keeps whatever `openGraph`/`twitter` the layout above it
// declared. So `/privacy`, `/terms`, `/contact` and the feedback board all
// get this card without touching those files, and a route added later gets
// it by default rather than by remembering.
//
// **The same image on every link is the decision, not a shortcut.** Most
// routes in this product are behind a login - a crawler following a shared
// /agents or /chat link is served the login page - so a per-page card would
// advertise a page the reader cannot open. What someone pasting a Stranded
// link is sharing is the product.
//
// `metadataBase` is what turns "/og.png" into the absolute URL every crawler
// requires; without it Next warns and emits a relative og:image, which
// Slack, X and iMessage all silently ignore. It reads the host the deploy
// script names for this environment (scripts/deploy.mjs, `buildEnv`), so a
// preview link unfurls with preview's image rather than production's, and
// falls back to LEGAL_CONFIG.siteUrl so the canonical host has one definition.
//
// The PNG itself is committed, not generated per request - see
// scripts/generate-og.mjs for why, and run `npm run og` after editing it.
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_ORIGIN || LEGAL_CONFIG.siteUrl),
  title: SITE_SHARE_TITLE,
  description: SITE_SHARE_DESCRIPTION,
  // No `url`: every page without its own card inherits this object, and a
  // fixed og:url told crawlers that /docs and /faq were the home page.
  openGraph: {
    type: "website",
    siteName: "Stranded",
    title: SITE_SHARE_TITLE,
    description: SITE_SHARE_DESCRIPTION,
    images: [SITE_SHARE_IMAGE],
  },
  twitter: {
    // The large card, because the image is the whole point of it.
    card: "summary_large_image",
    title: SITE_SHARE_TITLE,
    description: SITE_SHARE_DESCRIPTION,
    images: [SITE_SHARE_IMAGE],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${jetbrainsMono.variable} ${inter.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
        <script dangerouslySetInnerHTML={{ __html: POPUP_CLOSE_SCRIPT }} />
      </head>
      <body className="antialiased">
        <AnalyticsProvider />
        <GoogleAnalytics />
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
