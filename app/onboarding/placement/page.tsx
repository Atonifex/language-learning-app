/** /onboarding/placement: step 2, adaptive placement (spec 6.1), about 5 minutes. */
import { PlacementFlow } from "@/components/onboarding/placement/placement-flow";
import { OnboardingHeader } from "@/components/onboarding/onboarding-header";

export const metadata = { title: "Placement · Primer" };

export default function PlacementPage() {
  return (
    <div className="min-h-dvh">
      <OnboardingHeader title="Placement" />
      <main className="mx-auto w-full max-w-lg px-4 pb-16 pt-4">
        <PlacementFlow />
      </main>
    </div>
  );
}
