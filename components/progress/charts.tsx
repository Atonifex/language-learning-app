"use client";
/**
 * Small SVG charts for the Progress page, following the house dataviz rules: one
 * series each (so no legend box; the card title names it), brand blue marks, thin
 * hairline grid, 4px rounded bar ends on a shared baseline, a 2px line with a ringed
 * end-dot, native SVG <title> tooltips on every mark, and a visually hidden table
 * with the same numbers for screen readers.
 */
import { radarPoints, radarRing, SKILL_LABEL, type DayMinutes, type TrendPoint } from "@/lib/progress/stats";
import type { SkillScores } from "@/lib/schemas";

const ACCENT = "var(--color-accent)";
const GRID = "var(--color-line)";

const PAD = 56;

export function SkillsRadar({ scores }: { scores: SkillScores }) {
  const size = 300;
  const c = size / 2;
  const r = 96;
  const pts = radarPoints(scores, c, c, r, 22);
  return (
    <figure>
      {/* Side padding in the viewBox: labels sit outside the 300-unit plot and were clipped. */}
      <svg viewBox={`${-PAD} 0 ${size + 2 * PAD} ${size}`} className="mx-auto w-full max-w-[400px]" role="img" aria-label="Skills radar">
        {[0.25, 0.5, 0.75, 1].map((f) => <polygon key={f} points={radarRing(f, c, c, r)} fill="none" stroke={GRID} strokeWidth={1} />)}
        {pts.map((p) => {
          const end = radarPoints({ ...scores, [p.skill]: 100 } as SkillScores, c, c, r).find((x) => x.skill === p.skill)!;
          return <line key={p.skill} x1={c} y1={c} x2={end.x} y2={end.y} stroke={GRID} strokeWidth={1} />;
        })}
        <polygon points={pts.map((p) => `${p.x},${p.y}`).join(" ")} fill={ACCENT} fillOpacity={0.1} stroke={ACCENT} strokeWidth={2} strokeLinejoin="round" />
        {pts.map((p) => (
          <g key={p.skill}>
            <circle cx={p.x} cy={p.y} r={6} fill={ACCENT} stroke="var(--color-paper)" strokeWidth={2}>
              <title>{`${SKILL_LABEL[p.skill]}: ${p.value}/100`}</title>
            </circle>
            <text x={p.labelX} y={p.labelY} textAnchor={Math.abs(p.labelX - c) < 4 ? "middle" : p.labelX > c ? "start" : "end"} dominantBaseline="middle" className="fill-[var(--color-ink)] text-[15px]">
              {SKILL_LABEL[p.skill]} {p.value}
            </text>
          </g>
        ))}
      </svg>
      <table className="sr-only">
        <caption>Skill scores out of 100</caption>
        <tbody>{pts.map((p) => <tr key={p.skill}><th>{SKILL_LABEL[p.skill]}</th><td>{p.value}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

export function MinutesBars({ days, goal }: { days: DayMinutes[]; goal: number }) {
  const w = 340;
  const h = 140;
  const base = h - 22;
  const max = Math.max(goal, ...days.map((d) => d.minutes), 1);
  const band = w / days.length;
  const barW = Math.min(16, band - 4);
  const y = (m: number) => base - (m / max) * (base - 10);
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label={`Minutes practised per day, last ${days.length} days`}>
        <line x1={0} x2={w} y1={base} y2={base} stroke={GRID} strokeWidth={1} />
        <line x1={0} x2={w} y1={y(goal)} y2={y(goal)} stroke={GRID} strokeWidth={1} />
        <text x={w} y={y(goal) - 4} textAnchor="end" className="fill-[var(--color-ink-soft)] text-[11px]">goal {goal} min</text>
        {days.map((d, i) => {
          const x = i * band + (band - barW) / 2;
          const top = y(d.minutes);
          return (
            <g key={d.date}>
              <title>{`${d.date}: ${d.minutes} min`}</title>
              {/* Invisible full-height hit target so the tooltip is easy to trigger. */}
              <rect x={i * band} y={0} width={band} height={base} fill="transparent" />
              {d.minutes > 0 && <path d={`M${x},${base} V${top + 4} Q${x},${top} ${x + 4},${top} H${x + barW - 4} Q${x + barW},${top} ${x + barW},${top + 4} V${base} Z`} fill={ACCENT} />}
              {(i === 0 || i === days.length - 1 || i === Math.floor(days.length / 2)) && (
                <text x={i * band + band / 2} y={h - 6} textAnchor="middle" className="fill-[var(--color-ink-soft)] text-[11px]">{d.date.slice(5)}</text>
              )}
            </g>
          );
        })}
      </svg>
      <table className="sr-only"><caption>Minutes per day</caption><tbody>{days.map((d) => <tr key={d.date}><th>{d.date}</th><td>{d.minutes}</td></tr>)}</tbody></table>
    </figure>
  );
}

export function AccentLine({ points }: { points: TrendPoint[] }) {
  const w = 340;
  const h = 130;
  const pad = 24;
  const x = (i: number) => (points.length === 1 ? w / 2 : pad + (i * (w - 2 * pad)) / (points.length - 1));
  const y = (s: number) => h - 20 - (s / 100) * (h - 34);
  const last = points[points.length - 1];
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="Average pronunciation score per week">
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={pad} x2={w - pad} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
            <text x={pad - 6} y={y(v)} textAnchor="end" dominantBaseline="middle" className="fill-[var(--color-ink-soft)] text-[11px]">{v}</text>
          </g>
        ))}
        {points.length > 1 && <polyline points={points.map((p, i) => `${x(i)},${y(p.score)}`).join(" ")} fill="none" stroke={ACCENT} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {points.map((p, i) => (
          <circle key={p.week} cx={x(i)} cy={y(p.score)} r={i === points.length - 1 ? 5 : 4} fill={ACCENT} stroke="var(--color-paper)" strokeWidth={2}>
            <title>{`Week of ${p.week}: ${p.score}/100 (${p.n} scored attempts)`}</title>
          </circle>
        ))}
        {last && <text x={x(points.length - 1)} y={y(last.score) - 10} textAnchor="middle" className="fill-[var(--color-ink)] text-[12px] font-semibold">{last.score}</text>}
      </svg>
      <table className="sr-only"><caption>Pronunciation score per week</caption><tbody>{points.map((p) => <tr key={p.week}><th>{p.week}</th><td>{p.score}</td></tr>)}</tbody></table>
    </figure>
  );
}
