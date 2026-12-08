/** Link styled like the primary/secondary Button (44 px+ tap target), for navigation actions. */
import Link from "next/link";
import { clsx } from "clsx";
import type { ReactNode } from "react";

export function LinkButton({ href, children, variant = "primary", className, testId }: { href: string; children: ReactNode; variant?: "primary" | "secondary"; className?: string; testId?: string }) {
  return (
    <Link href={href} data-testid={testId} className={clsx("inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-5 text-base font-semibold transition active:scale-[0.98]",
      variant === "primary" ? "bg-accent text-white shadow-sm hover:bg-accent-ink" : "border border-line bg-paper text-ink hover:border-accent", className)}>
      {children}
    </Link>
  );
}
