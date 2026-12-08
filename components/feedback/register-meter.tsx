"use client";
/**
 * <RegisterMeter>: where his speech sits on two axes (spec 6.8): casual ↔ formal and
 * direct ↔ cutesy. The goal zone for his male register is the neutral-to-direct half
 * of the softness axis, so that half is shaded green. Values are -1..1.
 */
import { clsx } from "clsx";
import type { RegisterMeter as Meter } from "@/lib/schemas";

function Axis({ label, left, right, value, goal }: { label: string; left: string; right: string; value: number; goal?: "left" | "right" }) {
  const pct = ((Math.max(-1, Math.min(1, value)) + 1) / 2) * 100;
  return (
    <div>
      <div className="mb-1 text-sm font-semibold text-ink">{label}</div>
      <div
        className="relative h-3 rounded-full bg-line"
        role="meter"
        aria-label={label}
        aria-valuemin={-1}
        aria-valuemax={1}
        aria-valuenow={Math.round(value * 100) / 100}
        aria-valuetext={`${Math.round(pct)}% toward ${right}`}
      >
        {goal && <div className={clsx("absolute inset-y-0 w-1/2 rounded-full bg-good/25", goal === "left" ? "left-0" : "right-0")} />}
        <div className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-paper bg-accent shadow" style={{ left: `${pct}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-sm text-ink-soft">
        <span>{left}</span>
        <span>{right}</span>
      </div>
    </div>
  );
}

export function RegisterMeter({ meter, className, showNotes = true }: { meter: Meter; className?: string; showNotes?: boolean }) {
  const soft = meter.softness > 0.25;
  return (
    <div className={clsx("space-y-3", className)}>
      <Axis label="Formality" left="Casual" right="Formal" value={meter.formality} />
      <Axis label="Tone" left="Grounded" right="Cutesy" value={meter.softness} goal="left" />
      {soft && <p className="rounded-2xl bg-warn-tint p-3 text-base text-warn">Leaning soft. Swap cutesy particles for 吧, 啊 or nothing, and try 反正 / 其实吧 / 行.</p>}
      {showNotes && meter.notes.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-base text-ink">
          {meter.notes.map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      )}
    </div>
  );
}
