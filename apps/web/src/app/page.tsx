import { Navbar } from "@/components/landing/Navbar";
import { HeroSection } from "@/components/landing/HeroSection";
import { CustomerDemoSection } from "@/components/landing/CustomerDemoSection";
import { EarnSection } from "@/components/landing/EarnSection";
import { ValueSection } from "@/components/landing/ValueSection";
import { ThreeLinesSection } from "@/components/landing/ThreeLinesSection";
import { PricingSection } from "@/components/landing/PricingSection";
import { BuilderSection } from "@/components/landing/BuilderSection";
import { TriggersSection } from "@/components/landing/TriggersSection";
import { ConnectSection } from "@/components/landing/ConnectSection";
import { CtaSection } from "@/components/landing/CtaSection";
import { Footer } from "@/components/landing/Footer";
import { SiteJsonLd } from "@/components/landing/site-jsonld";

export const metadata = {
  title: "Stranded — sell your AI agent, not your weekend",
  description:
    "Host your AI agent and get sign-in, a paywall, a per-customer dashboard and a credential vault with it. Bring your own model key, your own MCP servers and your own payment gateway — we take no cut.",
  alternates: { canonical: "/" },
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
//   earn      how the builder makes money: print-on-demand. They know the
//             niche and bring the customers, we run the factory. Not a
//             marketplace (owner, 25 Sep 2026) - we are filling the supply
//             side, so this is told to builders before the machinery.
//   skip      the two months that screen would have cost, priced in weeks,
//             and the first "Start free" - with its companion link pointing
//             DOWN into act two rather than out of the page.
//
// ACT TWO - the machinery, for the reader who wants it before signing up.
// This is the page as it was, unchanged in order:
//
//   three lines   why the flat price holds: nothing under us meters us
//   pricing       and here is the price, now that its shape is explained
//   build         you describe the job, the agent proposes its own config
//   triggers      what wakes an agent
//   connect       the one line you type
//   cta           the same button as act one, at the end of the argument
//
// THE CAPABILITY GRID CAME OUT ON 22 SEP 2026. Eleven tiles, five of them
// carrying their own artwork, opening on "Durable memory" - a feature the
// product stopped keeping at the pivot - and going on to list five agents
// per team, one team's isolated memory, and chatting to any of them in the
// browser. It was the pre-pivot product's whole argument, restated as a
// grid, two screens below a hero that now sells something else. What it got
// right is said elsewhere already: BYOK and MCP in the three lines, the
// vault and the per-customer isolation in `skip`, approvals and handoff in
// `triggers`, the terminal in `connect`. `#features` went with it - a nav
// link to a section that no longer exists is a scroll to nowhere.
//
// THERE IS A PRICING SECTION NOW (21 Sep 2026), and it sits immediately after
// the three lines rather than anywhere else on the page. The three lines end
// on "there is nothing to meter", which is the question the price is the
// answer to; a visitor who has just read why we have no units underneath us
// is the one visitor ready to be told what we charge instead. It is still not
// a table of tiers - there are no tiers - and the numbers in it are imported
// from lib/pricing.ts rather than typed.
export default function Home() {
  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background font-sans text-foreground">
      <SiteJsonLd />
      <Navbar />
      <HeroSection />

      {/* No horizontal padding here on purpose — the inverted black bands
          inside TriggersSection and CtaSection are full-bleed, so each section
          owns its own gutter. */}
      <main className="flex-grow bg-[var(--page-bg)]">
        <CustomerDemoSection />
        <EarnSection />
        <ValueSection />
        <ThreeLinesSection />
        <PricingSection />
        <BuilderSection />
        <TriggersSection />
        <ConnectSection />
        <CtaSection />
      </main>

      <Footer />
    </div>
  );
}
