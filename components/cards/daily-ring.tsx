"use client";
/** Daily goal ring (SVG) with today's XP and the streak. No guilt messaging, ever. */
export function DailyRing({ progress, todayXp, goal, streak, freezes, size = 96 }: { progress: number; todayXp: number; goal: number; streak: number; freezes: number; size?: number }) {
  const r = (size - 12) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-4">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Daily goal ${Math.round(progress * 100)}%`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-line)" strokeWidth="10" />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={progress >= 1 ? "var(--color-good)" : "var(--color-accent)"} strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, progress))} transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: "stroke-dashoffset 600ms ease-out" }}
        />
        <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="fill-ink text-lg font-extrabold">{progress >= 1 ? "✓" : `${Math.round(progress * 100)}%`}</text>
      </svg>
      <div className="space-y-0.5">
        <div className="text-base font-bold text-ink">{todayXp} / {goal} XP today</div>
        <div className="text-base text-ink">{streak > 0 ? `🔥 ${streak}-day streak` : "Start a streak today"}</div>
        <div className="text-sm text-ink-soft">❄️ {freezes} streak freeze{freezes === 1 ? "" : "s"} saved</div>
      </div>
    </div>
  );
}
