import { Navbar } from "@/components/landing/Navbar";
import { HeroSection } from "@/components/landing/HeroSection";
import { WorkflowSection } from "@/components/landing/WorkflowSection";
import { FeaturesSection } from "@/components/landing/FeaturesSection";
import { ConnectSection } from "@/components/landing/ConnectSection";
import { PricingSection } from "@/components/landing/PricingSection";
import { CtaSection } from "@/components/landing/CtaSection";
import { Footer } from "@/components/landing/Footer";

export const metadata = {
  title: "Stranded — background agents for your whole team",
  description:
    "A fleet of background AI agents for your team and their coding agent, sharing one memory. Keep the workflow trigger you already have; bring your own model keys and your own MCP servers. Flat price, no per-seat, no per-run.",
};

export default function Home() {
  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background font-sans text-foreground">
      <Navbar />
      <HeroSection />

      {/* No horizontal padding here on purpose — the inverted black bands inside
          WorkflowSection, PricingSection and CtaSection are full-bleed, so each
          section owns its own gutter. */}
      <main className="flex-grow bg-[var(--page-bg)]">
        <WorkflowSection />
        <FeaturesSection />
        <ConnectSection />
        <PricingSection />
        <CtaSection />
      </main>

      <Footer />
    </div>
  );
}
