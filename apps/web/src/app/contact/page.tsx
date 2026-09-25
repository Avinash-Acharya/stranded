import type { Metadata } from "next";
import { Mail, LifeBuoy } from "lucide-react";
import { Navbar } from "@/components/landing/Navbar";
import { Footer } from "@/components/landing/Footer";
import { Card } from "@/components/ui/card";
import { LEGAL_CONFIG } from "@/lib/legal-config";

export const metadata: Metadata = {
  title: "Contact — Stranded",
  description: "How to reach the Stranded team.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  const { productName, supportEmail, legalEmail } = LEGAL_CONFIG;

  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background font-sans text-foreground">
      <Navbar />

      <main className="flex-grow bg-[var(--page-bg)] px-6 pb-24 pt-32 md:px-12 md:pt-48">
        <div className="mx-auto max-w-3xl">
          <p className="mb-1 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
            Get in touch
          </p>
          <h1 className="mb-4 text-4xl font-thin uppercase tracking-tight md:text-6xl">
            Contact <span className="italic font-normal">us</span>
          </h1>
          <p className="mb-12 max-w-xl text-base leading-relaxed text-muted-foreground">
            Questions about {productName}, a bug to report, or something about your account or
            data — this is the fastest way to reach us.
          </p>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card hover className="p-6">
              <LifeBuoy className="mb-4 h-6 w-6" strokeWidth={1.5} />
              <p className="mb-1 font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Support
              </p>
              <p className="mb-3 text-sm text-muted-foreground">
                Product questions, bugs, and account help.
              </p>
              <a
                href={`mailto:${supportEmail}`}
                className="font-mono text-sm font-bold uppercase tracking-widest hover:opacity-60"
              >
                {supportEmail}
              </a>
            </Card>

            <Card hover className="p-6">
              <Mail className="mb-4 h-6 w-6" strokeWidth={1.5} />
              <p className="mb-1 font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Legal &amp; privacy
              </p>
              <p className="mb-3 text-sm text-muted-foreground">
                Terms, privacy, and data requests.
              </p>
              <a
                href={`mailto:${legalEmail}`}
                className="font-mono text-sm font-bold uppercase tracking-widest hover:opacity-60"
              >
                {legalEmail}
              </a>
            </Card>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
