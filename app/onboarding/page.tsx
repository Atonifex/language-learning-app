/**
 * /onboarding: the onboarding overview (spec 6.1). Outside the tab shell, like the
 * other onboarding screens. Status and resume logic live in components/onboarding.
 */
import { OnboardingHub } from "@/components/onboarding/hub";
import { OnboardingHeader } from "@/components/onboarding/onboarding-header";

export const metadata = { title: "Welcome · Primer" };

export default function OnboardingPage() {
  return (
    <div className="min-h-dvh">
      <OnboardingHeader title="Getting started" back="/" backLabel="Today" />
      <main className="mx-auto w-full max-w-lg px-4 pb-16 pt-4">
        <OnboardingHub />
      </main>
    </div>
  );
}
