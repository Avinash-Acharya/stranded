import { Navbar } from "@/components/landing/Navbar";
import { HeroSection } from "@/components/landing/HeroSection";
import { PressSection } from "@/components/landing/PressSection";
import { CustomersSection } from "@/components/landing/CustomersSection";
import { BuildSection } from "@/components/landing/BuildSection";
import { ByoSection } from "@/components/landing/ByoSection";
import { PricingSection } from "@/components/landing/PricingSection";
import { CtaSection } from "@/components/landing/CtaSection";
import { Footer } from "@/components/landing/Footer";
import { SiteJsonLd } from "@/components/landing/site-jsonld";

export const metadata = {
  title: "Stranded — monetise your AI agent",
  description:
    "You build the agent and share one link. Every customer signs in, pays you on your own checkout and gets a private copy of it. Bring your own model key, your own MCP servers and your own payment gateway.",
  alternates: { canonical: "/" },
};

// ONE STORY, TOLD ONCE (26 Sep 2026, the "D" rewrite - the owner's picks
// from three drawn directions, merged).
//
//   hero       Monetise your AI agent. The three faces, the three rings,
//              "stranded" pencilled into the gap, one sentence, two buttons.
//   press      how it works as a print run: you design it, we print a copy
//              per customer, they pay you. No numbers on the money.
//   story      four steps down one rail, each dot named rather than dated:
//                01 what your customers get   (their dashboard, the 8 weeks)
//                02 how you build it          (the setup chat, animated)
//                03 bring your own everything (what is yours, what is ours)
//                04 what Stranded costs       (what one customer is worth
//                                              to YOU; our $2 never moves)
//   cta        your turn: share your first link.
//
// WHAT WENT, and where its one true sentence lives now: the customer demo
// window (step 01 draws it still), EarnSection (the press), the eight-week
// value section (one line in step 01), the three lines (step 03), the
// builder demo (step 02), triggers (the icon row in step
// 02), connect (the docs), the "coming soon" add-ons (nowhere - a page that
// sells what does not exist yet is selling a date), and the runs allowance
// (the builder's bill and the pricing tab, never this page).

export default function Home() {
  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background font-sans text-foreground">
      <SiteJsonLd />
      <Navbar />
      <HeroSection />

      <main className="flex-grow bg-[var(--page-bg)]">
        <PressSection />

        <div className="relative mx-auto max-w-7xl px-4 pt-24 sm:px-6 md:pt-28 lg:px-8">
          {/* The rail the four steps hang off, through the centre of each
              step's dot (32px gutter + 176px label + half the 40px dot
              column). It fades out under the last step. */}
          <div
            aria-hidden
            className="absolute bottom-0 left-[228px] top-[133px] hidden w-px bg-gradient-to-b from-ink/15 via-ink/15 via-85% to-transparent lg:block"
          />
          <div className="flex flex-col gap-28 md:gap-36">
            <CustomersSection />
            <BuildSection />
            <ByoSection />
            <PricingSection />
          </div>
        </div>

        <CtaSection />
      </main>

      <Footer />
    </div>
  );
}
