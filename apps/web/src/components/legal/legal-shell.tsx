import type { ReactNode } from "react";
import { Navbar } from "@/components/landing/Navbar";
import { Footer } from "@/components/landing/Footer";

export function LegalShell({
  eyebrow,
  title,
  updated,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  updated: string;
  children: ReactNode;
}) {
  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background font-sans text-foreground">
      <Navbar />

      <main className="flex-grow bg-[var(--page-bg)] px-6 pb-24 pt-32 md:px-12 md:pt-48">
        <div className="mx-auto max-w-3xl">
          <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
            {eyebrow}
          </p>
          <h1 className="mb-4 text-4xl font-thin uppercase tracking-tight md:text-6xl">
            {title}
          </h1>
          <p className="mb-12 font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Last updated: {updated}
          </p>

          <div className="legal-content">{children}</div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
