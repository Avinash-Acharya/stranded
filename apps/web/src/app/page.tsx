import { Navbar } from "@/components/landing/Navbar";
import { HeroSection } from "@/components/landing/HeroSection";
import { ThreeLinesSection } from "@/components/landing/ThreeLinesSection";
import { CapabilitiesSection } from "@/components/landing/CapabilitiesSection";
import { BuilderSection } from "@/components/landing/BuilderSection";
import { TriggersSection } from "@/components/landing/TriggersSection";
import { ConnectSection } from "@/components/landing/ConnectSection";
import { CtaSection } from "@/components/landing/CtaSection";
import { Footer } from "@/components/landing/Footer";

export const metadata = {
  title: "Stranded — background agents for your whole team",
  description:
    "A fleet of background AI agents for your team and their coding agent, sharing one memory. Keep the workflow trigger you already have; bring your own model keys and your own MCP servers. Flat price, no per-seat, no per-run.",
};

// Section order, and why (rewritten Sep 2026 — the page was long enough that
// getting the feature list out of it was work):
//
//   hero          the claim
//   three lines   why the claim holds. Second on purpose: the hero promises a
//                 flat price and the reader's very next thought is "flat until
//                 when?" A compact strip now, not a screen and a half.
//   capabilities  every capability, at a glance, in one grid. This replaced a
//                 scroll-jacked deck that revealed four of eleven features one
//                 at a time over 240vh.
//   build         you describe the job in one sentence, the agent proposes
//                 its own configuration. Here rather than earlier because
//                 the capability grid is what raises "that sounds like a lot
//                 of setup", and this answers it in the same breath.
//   triggers      what wakes an agent, then the workflow before/after for the
//                 reader who already runs a workflow tool.
//   connect       the one line you type. The concrete act of adoption.
//   cta
//
// There is no pricing section. The flat-price claim lives in the hero and the
// three lines; a table of tiers is not what this page is for.
export default function Home() {
  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background font-sans text-foreground">
      <Navbar />
      <HeroSection />

      {/* No horizontal padding here on purpose — the inverted black bands
          inside TriggersSection and CtaSection are full-bleed, so each section
          owns its own gutter. */}
      <main className="flex-grow bg-[var(--page-bg)]">
        <ThreeLinesSection />
        <CapabilitiesSection />
        <BuilderSection />
        <TriggersSection />
        <ConnectSection />
        <CtaSection />
      </main>

      <Footer />
    </div>
  );
}
