"use client";
/** Toast stack above the bottom nav. Dark text on pale tints for contrast. */
import { useUi } from "@/lib/store/ui";

const tones = {
  info: "bg-paper text-ink border-line",
  good: "bg-good-tint text-good border-good/30",
  warn: "bg-warn-tint text-warn border-warn/30",
  bad: "bg-bad-tint text-bad border-bad/30",
} as const;

export function Toaster() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismissToast);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismiss(t.id)}
          className={`pointer-events-auto animate-pop rounded-2xl border px-4 py-3 text-base font-medium shadow-lg ${tones[t.tone]}`}
        >
          {t.text}
        </button>
      ))}
    </div>
  );
}
