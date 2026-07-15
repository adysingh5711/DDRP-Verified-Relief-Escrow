import { Hero } from "@/components/landing/Hero";
import { TrustTriangle } from "@/components/landing/TrustTriangle";
import { TheRecord } from "@/components/landing/TheRecord";
import { Materials } from "@/components/landing/Materials";
import { VerifyCTA } from "@/components/landing/VerifyCTA";

export default function LandingPage() {
  return (
    <div className="flex-1">
      <Hero />
      <TrustTriangle />
      <TheRecord />
      <Materials />
      <VerifyCTA />
    </div>
  );
}
