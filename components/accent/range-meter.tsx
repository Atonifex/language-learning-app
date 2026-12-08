/**
 * Pitch-range meter for the Intonation screen: 0-20 semitones, the item's target band
 * shaded green, his range marked (green inside the band, red outside).
 */
import { clsx } from "clsx";
import type { Band } from "@/lib/accent/intonation";

/** Horizontal meter: 0-20 semitones, target band shaded, his range marked. */
export function RangeMeter({ value, band }: { value: number; band: Band }) {
  const max = 20;
  const pct = (v: number) => `${(Math.max(0, Math.min(max, v)) / max) * 100}%`;
  const inBand = value >= band.min && value <= band.max;
  return (
    <div className="space-y-1" data-testid="range-meter">
      <div className="relative h-8 w-full rounded-full bg-canvas ring-1 ring-line">
        <div className="absolute inset-y-0 rounded-full bg-good-tint ring-1 ring-good/30" style={{ left: pct(band.min), width: `calc(${pct(band.max)} - ${pct(band.min)})` }} />
        <div className={clsx("absolute inset-y-[-4px] w-1.5 rounded-full", inBand ? "bg-good" : "bg-bad")} style={{ left: `calc(${pct(value)} - 3px)` }} aria-hidden />
      </div>
      <div className="flex justify-between text-sm text-ink-soft"><span>0 st (flat)</span><span>target {band.min}–{band.max}</span><span>20 st</span></div>
      <p className="text-base text-ink">Your range: <span className={clsx("font-bold", inBand ? "text-good" : "text-bad")}>{value.toFixed(1)} semitones</span></p>
    </div>
  );
}

