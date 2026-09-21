import { Navbar } from "@/components/landing/Navbar";
import { HeroSection } from "@/components/landing/HeroSection";
import { CustomerDemoSection } from "@/components/landing/CustomerDemoSection";
import { ValueSection } from "@/components/landing/ValueSection";
import { ThreeLinesSection } from "@/components/landing/ThreeLinesSection";
import { CapabilitiesSection } from "@/components/landing/CapabilitiesSection";
import { BuilderSection } from "@/components/landing/BuilderSection";
import { TriggersSection } from "@/components/landing/TriggersSection";
import { ConnectSection } from "@/components/landing/ConnectSection";
import { CtaSection } from "@/components/landing/CtaSection";
import { Footer } from "@/components/landing/Footer";

export const metadata = {
  title: "Stranded — sell your AI agent, not your weekend",
  description:
    "Host your AI agent and get sign-in, a paywall, a per-customer dashboard and a credential vault with it. Bring your own model key, your own MCP servers and your own payment gateway — we take no cut.",
};

// TWO ACTS, IN THIS ORDER, AND THE ORDER IS THE WHOLE ARGUMENT (21 Sep 2026).
//
// The page used to open on the machinery - a flat price, a shared memory, a
// capability grid - to a visitor who had not yet been told what any of it was
// for. It now opens on the value and earns the right to the machinery.
//
// ACT ONE - the value, for somebody who already has an agent working:
//
//   hero      the name at full size, the claim in one sentence under it:
//             build and list commercial agents, keep 100% of the revenue.
//             One button.
//   demo      the customer's own dashboard, playing itself. The claim above
//             is about a SCREEN, and a sentence is the worst way to make a
//             claim about a screen. Nobody has to touch it.
//   skip      the two months that screen would have cost, priced in weeks,
//             and the first "Start free" - with its companion link pointing
//             DOWN into act two rather than out of the page.
//
// ACT TWO - the machinery, for the reader who wants it before signing up.
// This is the page as it was, unchanged in order:
//
//   three lines   why the flat price holds: nothing under us meters us
//   capabilities  every capability at a glance, in one grid
//   build         you describe the job, the agent proposes its own config
//   triggers      what wakes an agent, and the workflow before/after
//   connect       the one line you type
//   cta           the same button as act one, at the end of the argument
//
// There is still no pricing section. The flat-price claim lives in the hero
// and the three lines; a table of tiers is not what this page is for.
export default function Home() {
  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background font-sans text-foreground">
      <Navbar />
      <HeroSection />

      {/* No horizontal padding here on purpose — the inverted black bands
          inside TriggersSection and CtaSection are full-bleed, so each section
          owns its own gutter. */}
      <main className="flex-grow bg-[var(--page-bg)]">
        <CustomerDemoSection />
        <ValueSection />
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
