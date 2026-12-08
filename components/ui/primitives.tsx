/**
 * Core UI primitives shared by every screen. All interactive elements are at least
 * 44 px tall (spec: tap targets ≥ 44 px) and use high-contrast colour pairs.
 */
import { clsx } from "clsx";
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "good" | "bad";
const buttonStyles: Record<ButtonVariant, string> = {
  primary: "bg-accent text-white hover:bg-accent-ink active:scale-[0.98] shadow-sm",
  secondary: "bg-paper text-ink border border-line hover:border-accent active:scale-[0.98]",
  ghost: "bg-transparent text-accent-ink hover:bg-accent-tint",
  good: "bg-good text-white active:scale-[0.98]",
  bad: "bg-bad text-white active:scale-[0.98]",
};

export function Button({ variant = "primary", size = "md", className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: "sm" | "md" | "lg" }) {
  return (
    <button
      {...props}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" && "min-h-11 min-w-11 px-3 text-sm",
        size === "md" && "min-h-12 px-5 text-base",
        size === "lg" && "min-h-16 px-6 text-lg",
        buttonStyles[variant],
        className,
      )}
    />
  );
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={clsx("rounded-3xl border border-line bg-paper p-5 shadow-sm", className)} />;
}

type ChipTone = "green" | "amber" | "red" | "blue" | "neutral" | "gold";
const chipStyles: Record<ChipTone, string> = {
  green: "bg-good-tint text-good border-good/25",
  amber: "bg-warn-tint text-warn border-warn/25",
  red: "bg-bad-tint text-bad border-bad/25",
  blue: "bg-accent-tint text-accent-ink border-accent/25",
  gold: "bg-gold-tint text-gold border-gold/25",
  neutral: "bg-canvas text-ink-soft border-line",
};

export function Chip({ tone = "neutral", className, children, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: ChipTone }) {
  return (
    <span {...props} className={clsx("inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm font-semibold", chipStyles[tone], className)}>
      {children}
    </span>
  );
}

export function ProgressBar({ value, max = 1, label, className }: { value: number; max?: number; label?: string; className?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className={clsx("w-full", className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Bottom sheet used for tap-to-define, feedback details and hints. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={onClose} role="dialog" aria-modal="true">
      <div className="max-h-[80vh] w-full max-w-lg animate-pop overflow-y-auto rounded-t-3xl bg-paper p-5 pb-safe shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="text-lg font-bold">{title}</div>
          <button onClick={onClose} aria-label="Close" className="min-h-11 min-w-11 rounded-full text-2xl text-ink-soft hover:bg-canvas">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between">
      <h2 className="text-sm font-bold uppercase tracking-wide text-ink-soft">{children}</h2>
      {action}
    </div>
  );
}

/** Short haptic tap where supported (Android Chrome). Patterns differ for right/wrong. */
export function haptic(kind: "good" | "bad" | "tap" = "tap") {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  navigator.vibrate(kind === "good" ? 18 : kind === "bad" ? [30, 40, 30] : 8);
}
