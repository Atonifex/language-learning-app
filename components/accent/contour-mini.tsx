/**
 * <ContourMini>: a compact, prop-only pitch chart (SVG) that any screen can embed,
 * e.g. the Feedback builder's PronunciationView. No data fetching, no audio: pass the
 * per-syllable curves and colours you already have.
 *
 * Curves are heights 0..1 within the speaker's range (0 = bottom, 1 = top), either as
 * {x, h} points (x = 0..1 inside the syllable) or as plain evenly spaced numbers.
 */
import { clsx } from "clsx";
import type { CurvePoint, SylColor } from "@/lib/accent/analyze";

export type MiniCurve = CurvePoint[] | number[];

export const SYL_COLORS: Record<SylColor, { stroke: string; tint: string; text: string }> = {
  green: { stroke: "#0f7b3f", tint: "#e6f6ec", text: "text-good" },
  amber: { stroke: "#8a4b00", tint: "#fff4e0", text: "text-warn" },
  red: { stroke: "#b42318", tint: "#fdecea", text: "text-bad" },
  none: { stroke: "#111827", tint: "transparent", text: "text-ink" },
};

export function toPoints(c: MiniCurve | undefined): CurvePoint[] {
  if (!c || c.length === 0) return [];
  if (typeof c[0] === "number") {
    const n = c.length;
    return (c as number[]).map((h, i) => ({ x: n > 1 ? i / (n - 1) : 0.5, h }));
  }
  return c as CurvePoint[];
}

/** Split a curve into drawable runs (breaks where pitch is missing). */
export function runs(points: CurvePoint[]): CurvePoint[][] {
  const out: CurvePoint[][] = [];
  let cur: CurvePoint[] = [];
  for (const p of points) {
    if (p.h === null) { if (cur.length) out.push(cur); cur = []; } else cur.push(p);
  }
  if (cur.length) out.push(cur);
  return out;
}

export function ContourMini({ syllables, learner, model, height = 96, className, showChars = true }: {
  syllables: { char: string; color?: SylColor }[];
  learner?: MiniCurve[];
  model?: MiniCurve[];
  height?: number;
  className?: string;
  showChars?: boolean;
}) {
  const n = Math.max(1, syllables.length);
  const colW = 60;
  const plotH = 60;
  const W = n * colW;
  const H = plotH + 8;
  const y = (h: number) => 4 + (1 - Math.max(-0.1, Math.min(1.1, h))) * plotH;
  const path = (pts: CurvePoint[], col: number) =>
    pts.map((p, k) => `${k === 0 ? "M" : "L"}${(col * colW + 6 + p.x * (colW - 12)).toFixed(1)},${y(p.h!).toFixed(1)}`).join(" ");
  const label = syllables.map((s) => s.char).join("");
  return (
    <figure className={clsx("w-full", className)} aria-label={`Pitch contour for ${label}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height={height} role="img">
        {syllables.map((s, i) => (
          <rect key={`bg${i}`} x={i * colW + 1} y={0} width={colW - 2} height={H} rx={6} fill={SYL_COLORS[s.color ?? "none"].tint} />
        ))}
        {[0, 0.5, 1].map((h) => <line key={h} x1={0} x2={W} y1={y(h)} y2={y(h)} stroke="#e5e7eb" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
        {model?.map((c, i) => runs(toPoints(c)).map((r, k) => (
          <path key={`m${i}-${k}`} d={path(r, i)} fill="none" stroke="rgba(33,80,254,0.35)" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        )))}
        {learner?.map((c, i) => runs(toPoints(c)).map((r, k) => (
          <path key={`l${i}-${k}`} d={path(r, i)} fill="none" stroke={SYL_COLORS[syllables[i]?.color ?? "none"].stroke} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        )))}
      </svg>
      {showChars && (
        <div className="grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
          {syllables.map((s, i) => (
            <span key={i} lang="zh-CN" className={clsx("zh text-center text-lg font-semibold", SYL_COLORS[s.color ?? "none"].text)}>{s.char}</span>
          ))}
        </div>
      )}
    </figure>
  );
}
