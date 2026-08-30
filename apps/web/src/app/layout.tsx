import type { ReactNode } from "react";
import { Geist_Mono, Lato } from "next/font/google";
import { QueryProvider } from "@/components/app/query-provider";
import { ThemeScript } from "@/components/app/theme-script";
import "./globals.css";

// Geist Sans was loaded here and bound to --font-geist-sans, which nothing in
// globals.css or any component ever referenced — body and headings both run on
// Lato. Dropped: it was a font download for nothing.
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });
const lato = Lato({
  subsets: ["latin"],
  weight: ["100", "300", "400", "700", "900"],
  style: ["normal", "italic"],
  display: "swap",
  fallback: ["system-ui", "arial"],
  variable: "--font-lato",
});

export const metadata = {
  title: "Stranded",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistMono.variable} ${lato.variable}`}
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
