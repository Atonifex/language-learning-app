"use client";
/**
 * Full-screen, click-through overlay for reward moments: floating "+XP", combo
 * flashes, confetti bursts and surprise chests. Rewards are triggered through
 * useUi().reward(...) by lib/rewards (which decides WHEN, on a variable schedule).
 */
import { useUi, type RewardEvent } from "@/lib/store/ui";

function Confetti() {
  const colors = ["#2150fe", "#0f7b3f", "#f59e0b", "#e11d48", "#7c3aed"];
  return (
    <div className="absolute left-1/2 top-1/3">
      {Array.from({ length: 28 }, (_, i) => {
        const angle = (i / 28) * Math.PI * 2;
        const style = {
          "--dx": `${Math.cos(angle) * (80 + (i % 5) * 25)}px`,
          "--dy": `${Math.sin(angle) * (80 + (i % 4) * 30) + 120}px`,
          "--rot": `${(i % 2 ? 1 : -1) * (180 + i * 20)}deg`,
          background: colors[i % colors.length],
        } as React.CSSProperties;
        return <span key={i} style={style} className="absolute h-2.5 w-1.5 animate-confetti rounded-sm" />;
      })}
    </div>
  );
}

function Item({ e }: { e: RewardEvent }) {
  switch (e.kind) {
    case "xp":
      return <div className="absolute left-1/2 top-1/3 -translate-x-1/2 animate-rise text-2xl font-extrabold text-accent">+{e.amount} XP</div>;
    case "combo":
      return <div className="absolute left-1/2 top-24 -translate-x-1/2 animate-pop rounded-full bg-gold-tint px-5 py-2 text-xl font-extrabold text-gold shadow">{e.label}</div>;
    case "chest":
      return (
        <div className="absolute inset-x-6 top-1/4 animate-pop rounded-3xl border-2 border-gold bg-paper p-6 text-center shadow-2xl">
          <div className="text-5xl" aria-hidden>🎁</div>
          <div className="mt-2 text-lg font-bold text-ink">{e.label}</div>
        </div>
      );
    case "levelup":
    case "streak":
      return (
        <>
          <Confetti />
          <div className="absolute inset-x-6 top-1/3 animate-pop rounded-3xl bg-accent p-5 text-center text-xl font-extrabold text-white shadow-2xl">{e.label}</div>
        </>
      );
    case "confetti":
      return <Confetti />;
  }
}

export function RewardLayer() {
  const rewards = useUi((s) => s.rewards);
  if (rewards.length === 0) return null;
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      {rewards.map((r) => <Item key={r.id} e={r} />)}
    </div>
  );
}
