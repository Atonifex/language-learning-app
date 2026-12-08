/**
 * Weekly accent score line chart (simple SVG, no chart library): one point per week,
 * gaps where he didn't practise, the latest value labelled. Prop-only.
 */
import type { WeekPoint } from "@/lib/accent/score";

export function TrendChart({ series, height = 140 }: { series: WeekPoint[]; height?: number }) {
  const W = 320;
  const H = height;
  const padL = 30, padR = 12, padT = 12, padB = 24;
  const n = Math.max(1, series.length);
  const x = (i: number) => padL + (n === 1 ? 0 : (i / (n - 1)) * (W - padL - padR));
  const y = (v: number) => padT + (1 - v / 100) * (H - padT - padB);
  // Break the line at weeks with no data instead of drawing a fake slope across them.
  const segments: { i: number; v: number }[][] = [];
  let cur: { i: number; v: number }[] = [];
  series.forEach((p, i) => {
    if (p.score === null) { if (cur.length) segments.push(cur); cur = []; } else cur.push({ i, v: p.score });
  });
  if (cur.length) segments.push(cur);
  const last = [...series].reverse().find((p) => p.score !== null);
  const lastIdx = last ? series.lastIndexOf(last) : -1;
  const label = series.filter((p) => p.score !== null).map((p) => `week of ${p.week}: ${p.score}`).join("; ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={label ? `Accent score by week. ${label}` : "No accent scores yet"}>
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke="#e5e7eb" />
          <text x={padL - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#374151">{v}</text>
        </g>
      ))}
      {series.map((p, i) => (i % 2 === (n - 1) % 2 ? (
        <text key={p.week} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="#374151">{p.week.slice(5).replace("-", "/")}</text>
      ) : null))}
      {segments.map((s, k) => (
        <polyline key={k} fill="none" stroke="#2150fe" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" points={s.map((p) => `${x(p.i)},${y(p.v)}`).join(" ")} />
      ))}
      {series.map((p, i) => (p.score === null ? null : <circle key={i} cx={x(i)} cy={y(p.score)} r={4} fill="#ffffff" stroke="#2150fe" strokeWidth={2.5} />))}
      {last && <text x={x(lastIdx)} y={y(last.score!) - 10} textAnchor="middle" fontSize="13" fontWeight="700" fill="#1a3fd0">{last.score}</text>}
    </svg>
  );
}
