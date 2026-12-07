"use client";
/**
 * Haggle: bargain with a vendor, scored on final price and politeness. The vendor is
 * a deterministic negotiator (components/games/logic.ts): politeness and a reason
 * make him give more ground, lowballs make him dig in. Works for buying (price down)
 * and for selling yourself (direction "up", e.g. a gig fee).
 */
import { useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { SpeakInput } from "@/components/story/speak-input";
import { speak } from "@/lib/audio/speak";
import { GameShell, ResultCard, finish, num, str, useCountdown, type GameProps, type GameResult } from "./kit";
import { haggleScore, haggleStart, haggleStep, isPolite, shown, type HaggleState } from "./logic";

type Msg = { who: "vendor" | "you"; text: string };

export default function Haggle({ config, onDone, lang, dial }: GameProps) {
  const item = str(config.item, "西瓜");
  const start = num(config.startPrice, 30);
  const target = num(config.targetPrice, 20);
  const unit = str(config.unit) || undefined;
  const dir = config.direction === "up" ? "up" : "down";
  const money = (p: number) => `${p}${unit ?? "块"}`;
  const opening = dir === "up" ? `${item}，我们最多给${money(start)}。` : `${item}啊，${money(start)}，不讲价！`;
  const [s, setS] = useState<HaggleState>(() => haggleStart(start, target, dir));
  const [msgs, setMsgs] = useState<Msg[]>([{ who: "vendor", text: opening }]);
  const [polite, setPolite] = useState(0);
  const [result, setResult] = useState<GameResult | null>(null);

  const close = (st: HaggleState, ms: Msg[], p: number) => {
    const deal = shown(st, st.deal ?? st.price);
    const score = haggleScore(start, target, deal, p);
    const winning = str(config.winningMove);
    setResult(finish({
      game: "haggle", score, correct: Math.round(score * 10), total: 10, turns: ms.filter((m) => m.who === "you").map((m) => m.text),
      missed: p === 0 ? [{ zh: "老板，便宜点儿吧，我诚心要。", en: "Boss, a bit cheaper, I really want it.", why: "Politeness moves vendors: 老板/麻烦/便宜点儿 plus a reason gets you more than a lower number." }] : [],
      summary: `Deal at ${money(deal)} (target ${money(target)}).${winning ? ` Winning move: ${winning}` : ""}`,
    }));
  };
  const left = useCountdown(90, !result, () => close({ ...s, done: true }, msgs, polite));

  if (result) return <GameShell title="Haggle" emoji="💰"><ResultCard result={result} onContinue={() => onDone(result)} lang={lang} /></GameShell>;

  const say = (text: string) => {
    const next = haggleStep(s, text, unit);
    const p = polite + (isPolite(text) ? 1 : 0);
    const reply = next.done ? `${next.vendorLine}${money(shown(next, next.deal ?? next.price))}。` : `${next.vendorLine}${money(shown(next, next.price))}，${dir === "up" ? "最多了" : "最低了"}。`;
    const ms: Msg[] = [...msgs, { who: "you", text }, { who: "vendor", text: reply }];
    setMsgs(ms); setS(next); setPolite(p);
    void speak(reply, { rate: dial?.rate ?? 1, lang });
    if (next.done) setTimeout(() => close(next, ms, p), 1200);
  };

  return (
    <GameShell title="Haggle" emoji="💰" seconds={90} secondsLeft={left} score={`now ${money(shown(s, s.price))}`}>
      <p className="text-base text-ink-soft">{dir === "up" ? "Push the price up" : "Get it down"} to {money(target)} or better. Be polite, give a reason.{str(config.vendorPersona) ? ` Vendor: ${str(config.vendorPersona)}.` : ""}</p>
      <div className="max-h-72 space-y-2 overflow-y-auto" aria-live="polite">
        {msgs.map((m, i) => (
          <div key={i} className={clsx("max-w-[85%] rounded-2xl px-3 py-2", m.who === "vendor" ? "bg-warn-tint text-ink" : "ml-auto bg-accent-tint text-ink")}>
            <ZhText text={m.text} size="md" />
          </div>
        ))}
      </div>
      <SpeakInput lang={lang} onSubmit={say} placeholder="老板，便宜点儿吧…" />
      <Button variant="ghost" className="w-full" onClick={() => say("好，成交。")}>Accept {money(shown(s, s.price))}</Button>
    </GameShell>
  );
}
