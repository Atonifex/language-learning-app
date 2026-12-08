/** /onboarding/narrator: step 1, Meet the Narrator (spec 6.1). */
import { NarratorFlow } from "@/components/onboarding/narrator/narrator-flow";
import { OnboardingHeader } from "@/components/onboarding/onboarding-header";

export const metadata = { title: "Meet the Narrator · Primer" };

export default function NarratorPage() {
  return (
    <div className="min-h-dvh">
      <OnboardingHeader title="Meet the Narrator" />
      <main className="mx-auto w-full max-w-lg px-4 pt-4">
        <NarratorFlow />
      </main>
    </div>
  );
}
