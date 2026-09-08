import type { ReactNode } from "react";
import { Inter, JetBrains_Mono } from "next/font/google";
import { QueryProvider } from "@/components/app/query-provider";
import { ThemeScript } from "@/components/app/theme-script";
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

export const metadata = {
  title: "Stranded",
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
      </head>
      <body className="antialiased">
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
