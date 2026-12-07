"use client";
/**
 * Tone Sniper: hear a word, tap the tone of each syllable. Streaks build a combo.
 * Feedback shows the tone marks and, where it matters, the sandhi a native actually
 * says (你好 is written nǐ hǎo but said ní hǎo).
 */
import { useEffect, useMemo, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/primitives";
import { speak } from "@/lib/audio/speak";
import { GameShell, ResultCard, arr, finish, useAnswerFeedback, useCountdown, type GameProps, type GameResult, type MissedItem } from "./kit";
import { toneTargets, toneWhy } from "./logic";

const TONES = [
  { t: 1, mark: "ˉ", label: "1st, high level" },
  { t: 2, mark: "ˊ", label: "2nd, rising" },
  { t: 3, mark: "ˇ", label: "3rd, low dip" },
  { t: 4, mark: "ˋ", label: "4th, falling" },
  { t: 0, mark: "·", label: "neutral" },
] as const;
const DEFAULT_WORDS = ["奶奶", "舅舅", "生日", "礼物", "高铁", "客气", "好吃", "老板"];

export default function ToneSniper({ config, onDone, dial }: GameProps) {
  const words = useMemo(() => {
    const w = arr<string>(config.words).filter((x) => typeof x === "string" && /\p{Script=Han}/u.test(x));
    return (w.length ? w : DEFAULT_WORDS).slice(0, 8);
  }, [config.words]);
  const readings = (config.readings && typeof config.readings === "object" ? config.readings : {}) as Record<string, string>;
  const [i, setI] = useState(0);
  const blank = (w: string) => toneTargets(w, readings).map(() => null as number | null);
  const [picks, setPicks] = useState<(number | null)[]>(() => blank(words[0] ?? ""));
  const [checked, setChecked] = useState(false);
  const [correct, setCorrect] = useState(0);
  const [missed, setMissed] = useState<MissedItem[]>([]);
  const [result, setResult] = useState<GameResult | null>(null);
  const { streak, answer } = useAnswerFeedback();
  const word = words[i] ?? "";
  const target = useMemo(() => toneTargets(word, readings), [word]); // eslint-disable-line react-hooks/exhaustive-deps
  const end = (c = correct, m = missed) => setResult(finish({ game: "tone_sniper", score: words.length ? c / words.length : 0, correct: c, total: words.length, missed: m }));
  const left = useCountdown(90, !result, () => end());
  const play = () => void speak(word, { rate: dial?.rate ?? 0.9 });
  useEffect(() => { play(); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  if (result) return <GameShell title="Tone Sniper" emoji="🎯"><ResultCard result={result} onContinue={() => onDone(result)} /></GameShell>;

  const check = () => {
    const ok = target.every((s, k) => picks[k] === s.tone);
    setChecked(true);
    answer(ok);
    if (ok) setCorrect((c) => c + 1);
    else setMissed((m) => [...m, { zh: word, pinyin: target.map((s) => s.pinyin).join(" "), given: picks.join(","), why: toneWhy(word, target) }]);
  };
  const next = () => {
    if (i + 1 >= words.length) { end(); return; }
    setPicks(blank(words[i + 1]!));
    setChecked(false);
    setI(i + 1);
  };

  return (
    <GameShell title="Tone Sniper" emoji="🎯" seconds={90} secondsLeft={left} streak={streak} score={`${i + 1}/${words.length}`}>
      <div className="flex items-center justify-center gap-3">
        <span className="zh text-5xl font-semibold" lang="zh-CN">{word}</span>
        <Button variant="secondary" size="sm" onClick={play} aria-label="Hear it again">🔊</Button>
      </div>
      <div className="space-y-3">
        {target.map((s, k) => (
          <div key={k} className="flex items-center gap-2">
            <span className="zh w-10 text-center text-3xl">{s.char}</span>
            <div className="grid flex-1 grid-cols-5 gap-1.5" role="radiogroup" aria-label={`Tone of ${s.char}`}>
              {TONES.map((t) => {
                const chosen = picks[k] === t.t;
                const right = checked && s.tone === t.t;
                const wrong = checked && chosen && s.tone !== t.t;
                return (
                  <button key={t.t} type="button" role="radio" aria-checked={chosen} aria-label={t.label} disabled={checked}
                    onClick={() => setPicks((p) => p.map((v, j) => (j === k ? t.t : v)))}
                    className={clsx("min-h-12 rounded-xl border text-2xl font-bold transition",
                      right ? "border-good bg-good-tint text-good" : wrong ? "animate-shake border-bad bg-bad-tint text-bad" : chosen ? "border-accent bg-accent text-white" : "border-line bg-paper text-ink")}>
                    {t.mark}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {checked && (
        <p className={clsx("rounded-2xl p-3 text-base", target.every((s, k) => picks[k] === s.tone) ? "bg-good-tint text-good" : "bg-bad-tint text-bad")} role="status">
          <span className="text-ink">{toneWhy(word, target)}</span>
        </p>
      )}
      {!checked ? <Button className="w-full" disabled={picks.some((p) => p === null)} onClick={check}>Fire 🎯</Button> : <Button className="w-full" onClick={next}>{i + 1 >= words.length ? "See results" : "Next ▸"}</Button>}
    </GameShell>
  );
}
