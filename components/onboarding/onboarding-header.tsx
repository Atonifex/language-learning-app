/**
 * Slim header for the onboarding screens (they live outside the tab shell, like
 * Sort the Pile): back to the overview, the step title, and an optional right action.
 */
import Link from "next/link";
import type { ReactNode } from "react";

export function OnboardingHeader({ title, back = "/onboarding", backLabel = "Overview", right }: { title: string; back?: string; backLabel?: string; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-40 flex items-center justify-between gap-2 border-b border-line bg-paper/95 px-4 py-2 backdrop-blur">
      <Link href={back} className="flex min-h-11 min-w-20 items-center gap-1 font-semibold text-accent-ink">← {backLabel}</Link>
      <span className="truncate font-extrabold">{title}</span>
      <span className="flex min-w-20 justify-end">{right}</span>
    </header>
  );
}
