import { Navbar } from "@/components/landing/Navbar";
import { HeroSection } from "@/components/landing/HeroSection";
import { FeaturesSection } from "@/components/landing/FeaturesSection";
import { StartupSection } from "@/components/landing/StartupSection";
import { NotifySection } from "@/components/landing/NotifySection";
import { Footer } from "@/components/landing/Footer";

export default function Home() {
  return (
    <div className="relative isolate flex min-h-screen flex-col bg-background font-sans text-foreground">
      <Navbar />
      <HeroSection />

      <main className="flex-grow bg-[#f4f4f4] px-4 sm:px-6 lg:px-8">
        <FeaturesSection />
        <StartupSection />
        <NotifySection />
      </main>

      <Footer />
    </div>
  );
}
