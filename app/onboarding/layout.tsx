/** Onboarding screens call AI routes too (placement scoring, the Narrator): show the sign-in prompt here as well. */
import { SignInBanner } from "@/components/shell/app-shell";

export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SignInBanner belowBar={false} />
      {children}
    </>
  );
}
