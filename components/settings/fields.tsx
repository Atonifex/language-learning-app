"use client";
/** Small, accessible form controls for Settings: segmented choice and labelled rows. */
import { clsx } from "clsx";
import type { ReactNode } from "react";
import { haptic } from "@/components/ui/primitives";

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex w-full rounded-2xl border border-line bg-canvas p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => { haptic(); onChange(o.value); }}
          className={clsx("min-h-11 flex-1 rounded-xl px-2 text-sm font-semibold", value === o.value ? "bg-accent text-white" : "text-ink")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, htmlFor, children }: { label: string; hint?: ReactNode; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="space-y-2 py-3">
      <label htmlFor={htmlFor} className="block font-semibold text-ink">{label}</label>
      {children}
      {hint && <p className="text-sm text-ink-soft">{hint}</p>}
    </div>
  );
}
