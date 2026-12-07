"use client";
/**
 * Menu Rush: the order is read out (and shown); tap the right dishes on a realistic
 * menu before time runs out, then serve. Wrong dishes show why they don't match.
 */
import { useMemo, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { speak } from "@/lib/audio/speak";
import { GameShell, ResultCard, arr, finish, num, shuffle, str, useAnswerFeedback, useCountdown, type GameProps, type GameResult } from "./kit";
import { matchDish } from "./logic";

export default function MenuRush({ config, onDone, dial }: GameProps) {
  const dishes = useMemo(() => shuffle(arr<string>(config.dishes).filter((d) => typeof d === "string")), [config.dishes]);
  const order = arr<string>(config.order).filter((o) => typeof o === "string");
  const accept = arr<string[]>(config.accept).filter(Array.isArray);
  const seconds = num(config.seconds, 30);
  // Expected dish set: for orders that name a dish, match it; otherwise the order *is* a dish name.
  const expected = useMemo(() => order.map((o) => { const k = matchDish(o, dishes); return k >= 0 ? dishes[k]! : o; }), [order, dishes]);
  const [tray, setTray] = useState<string[]>([]);
  const [result, setResult] = useState<GameResult | null>(null);
  const { answer } = useAnswerFeedback();

  const serve = () => {
    const sets = [expected, ...accept];
    const exact = sets.some((s) => s.length === tray.length && s.every((d) => tray.includes(d)));
    const hits = expected.filter((d) => tray.includes(d)).length;
    const extras = tray.filter((d) => !expected.includes(d) && !accept.some((s) => s.includes(d))).length;
    const score = exact ? 1 : Math.max(0, (hits - extras) / Math.max(1, expected.length));
    answer(exact);
    const missed = exact ? [] : expected.filter((d) => !tray.includes(d)).map((d) => ({ zh: d, why: `The order asked for 「${order[expected.indexOf(d)] ?? d}」.${str(config.note) ? ` ${str(config.note)}` : ""}` }));
    setResult(finish({ game: "menu_rush", score, correct: exact ? expected.length : hits, total: expected.length, missed, summary: exact ? "Order served exactly right." : `You served: ${tray.join("、") || "nothing"}.` }));
  };
  const left = useCountdown(seconds, !result, serve);

  if (result) return <GameShell title="Menu Rush" emoji="🥟"><ResultCard result={result} onContinue={() => onDone(result)} /></GameShell>;
  return (
    <GameShell title="Menu Rush" emoji="🥟" seconds={seconds} secondsLeft={left} score={`${tray.length} on tray`}>
      <div className="rounded-2xl bg-warn-tint p-3 text-warn">
        <div className="flex items-center justify-between text-sm font-bold">The order <Button size="sm" variant="ghost" onClick={() => order.forEach((o) => void speak(o, { rate: dial?.rate ?? 1 }))}>🔊</Button></div>
        {order.map((o, k) => <div key={k} className="text-ink"><ZhText text={o} size="md" /></div>)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {dishes.map((d) => {
          const on = tray.includes(d);
          return (
            <button key={d} type="button" onClick={() => setTray((t) => (on ? t.filter((x) => x !== d) : [...t, d]))} aria-pressed={on}
              className={clsx("zh min-h-14 rounded-2xl border px-3 py-2 text-left text-lg transition active:scale-[0.98]", on ? "border-accent bg-accent-tint text-accent-ink" : "border-line bg-paper text-ink")}>
              {on ? "✓ " : ""}{d}
            </button>
          );
        })}
      </div>
      <Button className="w-full" size="lg" onClick={serve} disabled={tray.length === 0}>Serve 🍽️</Button>
    </GameShell>
  );
}
