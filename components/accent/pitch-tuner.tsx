"use client";
/**
 * Pitch Tuner chart (spec 6.7). Canvas drawing of Ivan's pitch contour over the
 * model's, aligned per syllable: each character gets its own column, and both
 * contours are time-normalised inside it, so a slow learner syllable still lines up
 * with a quick native one. Heights are normalised to each speaker's own range
 * (semitones), so a baritone and a tenor model draw on the same 1-5 scale (Chao tone
 * letters: 5 = top of your voice, 1 = bottom).
 *
 * Colours per syllable merge our tone verdict with Azure accuracy (lib/accent/analyze
 * mergeColor). Canvas (not SVG) because it redraws smoothly while scrubbing and costs
 * nothing on low-end phones; <ContourMini> is the SVG sibling for embedding.
 */
import { useEffect, useRef } from "react";
import type { CurvePoint, SylColor } from "@/lib/accent/analyze";
import { runs, SYL_COLORS } from "./contour-mini";

export { ContourMini } from "./contour-mini";

export type TunerSyllable = { char: string; pinyin: string; toneLabel?: string };

export function PitchTuner({ syllables, learner, model, colors, widths, height = 240, highlight }: {
  syllables: TunerSyllable[];
  learner?: CurvePoint[][];
  model?: CurvePoint[][];
  colors?: SylColor[];
  /** Relative column widths (e.g. model syllable durations). Default: equal. */
  widths?: number[];
  height?: number;
  highlight?: number | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      // Long shadowing lines scroll sideways rather than squeezing labels illegibly.
      const W = Math.max(wrap.clientWidth, syllables.length * 40);
      const H = height;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawTuner(ctx, W, H, { syllables, learner, model, colors, widths, highlight });
    };
    draw();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(draw) : null;
    ro?.observe(wrap);
    return () => ro?.disconnect();
  }, [syllables, learner, model, colors, widths, height, highlight]);

  const summary = syllables.map((s, i) => `${s.char} ${s.pinyin}: ${colors?.[i] === "green" ? "good" : colors?.[i] === "amber" ? "close" : colors?.[i] === "red" ? "needs work" : "not scored"}`).join(", ");
  return (
    <div className="w-full">
      <div ref={wrapRef} className="w-full overflow-x-auto">
        <canvas ref={canvasRef} role="img" aria-label={`Pitch tuner. ${summary}`} className="block rounded-2xl bg-paper" />
      </div>
      <div className="mt-1 flex items-center gap-4 text-sm text-ink-soft">
        <span className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-1 w-6 rounded bg-ink" />You</span>
        <span className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-2 w-6 rounded" style={{ background: "rgba(33,80,254,0.35)" }} />Model</span>
        <span className="ml-auto">5 = top of your voice</span>
      </div>
    </div>
  );
}

type DrawInput = {
  syllables: TunerSyllable[];
  learner?: CurvePoint[][];
  model?: CurvePoint[][];
  colors?: SylColor[];
  widths?: number[];
  highlight?: number | null;
};

/** Pure drawing routine (exported for reuse in snapshots or other canvases). */
export function drawTuner(ctx: CanvasRenderingContext2D, W: number, H: number, d: DrawInput) {
  const left = 26, right = 8, top = 12, bottom = 58;
  const plotW = Math.max(10, W - left - right);
  const plotH = Math.max(10, H - top - bottom);
  const n = Math.max(1, d.syllables.length);
  const rawW = d.widths && d.widths.length === n ? d.widths.map((w) => Math.max(0.5, w)) : Array(n).fill(1);
  const totalW = rawW.reduce((a, b) => a + b, 0);
  const cols: { x: number; w: number }[] = [];
  let acc = left;
  for (const w of rawW) { const cw = (w / totalW) * plotW; cols.push({ x: acc, w: cw }); acc += cw; }
  const y = (h: number) => top + (1 - Math.max(-0.12, Math.min(1.12, h))) * plotH;

  ctx.clearRect(0, 0, W, H);
  // Column tints show the verdict at a glance.
  d.syllables.forEach((_, i) => {
    const c = cols[i]!;
    const color = d.colors?.[i] ?? "none";
    if (color !== "none") { ctx.fillStyle = SYL_COLORS[color].tint; ctx.fillRect(c.x + 1, top - 6, c.w - 2, plotH + 12); }
    if (d.highlight === i) { ctx.strokeStyle = "#2150fe"; ctx.lineWidth = 2; ctx.strokeRect(c.x + 1, top - 6, c.w - 2, plotH + 12); }
  });
  // Chao 1-5 grid.
  ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let k = 0; k <= 4; k++) {
    const yy = y(k / 4);
    ctx.strokeStyle = k === 2 ? "#d1d5db" : "#e5e7eb";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(W - right, yy); ctx.stroke();
    ctx.fillStyle = "#374151";
    ctx.fillText(String(k + 1), left - 8, yy);
  }
  // Column separators.
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = "#e5e7eb";
  cols.slice(1).forEach((c) => { ctx.beginPath(); ctx.moveTo(c.x, top - 6); ctx.lineTo(c.x, top + plotH + 6); ctx.stroke(); });
  ctx.setLineDash([]);

  const stroke = (curves: CurvePoint[][] | undefined, style: (i: number) => { color: string; width: number }) => {
    curves?.forEach((curve, i) => {
      const c = cols[i];
      if (!c) return;
      const s = style(i);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const r of runs(curve)) {
        ctx.beginPath();
        r.forEach((p, k) => {
          const xx = c.x + 6 + p.x * (c.w - 12);
          if (k === 0) ctx.moveTo(xx, y(p.h!)); else ctx.lineTo(xx, y(p.h!));
        });
        if (r.length === 1) ctx.lineTo(c.x + 6 + r[0]!.x * (c.w - 12) + 1, y(r[0]!.h!));
        ctx.stroke();
      }
    });
  };
  stroke(d.model, () => ({ color: "rgba(33,80,254,0.35)", width: 8 }));
  stroke(d.learner, (i) => ({ color: SYL_COLORS[d.colors?.[i] ?? "none"].stroke, width: 3.5 }));

  // Labels: character, pinyin, and the surface tone the native says.
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  d.syllables.forEach((s, i) => {
    const c = cols[i]!;
    const cx = c.x + c.w / 2;
    const color = d.colors?.[i] ?? "none";
    ctx.fillStyle = color === "none" ? "#111827" : SYL_COLORS[color].stroke;
    ctx.font = `600 ${c.w < 34 ? 16 : 22}px "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillText(s.char, cx, top + plotH + 30);
    ctx.fillStyle = "#374151";
    ctx.font = `${c.w < 34 ? 11 : 14}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillText(s.toneLabel && c.w >= 60 ? `${s.pinyin} · ${s.toneLabel}` : s.pinyin, cx, top + plotH + 50);
  });
}
