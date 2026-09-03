import { Navbar } from "@/components/landing/Navbar";
import { HeroSection } from "@/components/landing/HeroSection";
import { AmnesiaSection } from "@/components/landing/AmnesiaSection";
import { TaxonomySection } from "@/components/landing/TaxonomySection";
import { FeaturesSection } from "@/components/landing/FeaturesSection";
import { ConnectSection } from "@/components/landing/ConnectSection";
import { PricingSection } from "@/components/landing/PricingSection";
import { CtaSection } from "@/components/landing/CtaSection";
import { Footer } from "@/components/landing/Footer";

export const metadata = {
  title: "Stranded — background agents for your whole team",
  description:
    "A fleet of background AI agents sharing one team memory. They keep working after you close the terminal, and remember what your team decided — and who decided it. Flat price, no per-seat, no per-run, bring your own model.",
};

export default function Home() {
  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background font-sans text-foreground">
      <Navbar />
      <HeroSection />

      {/* No horizontal padding here on purpose — the inverted black bands inside
          TaxonomySection, PricingSection and CtaSection are full-bleed, so each
          section owns its own gutter. */}
      <main className="flex-grow bg-[var(--page-bg)]">
        <AmnesiaSection />
        <TaxonomySection />
        <FeaturesSection />
        <ConnectSection />
        <PricingSection />
        <CtaSection />
      </main>

      <Footer />
    </div>
  );
}
