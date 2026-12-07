"use client";
/**
 * Speed Decoder: hear a natural-speed clip, type what was said, then see the
 * reductions revealed (咱们 → 咱, 不知道 → bù zhī'dào → bu'r dao…). Scored on how
 * close his transcript is to what was meant (careful form or the natural form).
 */
import { useEffect, useMemo, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { speak } from "@/lib/audio/speak";
import { similarity } from "@/lib/story/feedback";
import { GameShell, ResultCard, arr, finish, str, useAnswerFeedback, useCountdown, type GameProps, type GameResult, type MissedItem } from "./kit";

type Item = { careful: string; natural: string; romanization?: string; en?: string; notes?: string; reductions?: string[] };

export default function SpeedDecoder({ config, onDone, lang }: GameProps) {
  const items = useMemo<Item[]>(() => {
    const list = arr<Record<string, unknown>>(config.items).map((x) => ({ careful: str(x.careful), natural: str(x.natural, str(x.careful)), romanization: str(x.romanization) || undefined, en: str(x.en) || undefined, notes: str(x.notes) || undefined }));
    if (list.length) return list.filter((x) => x.careful);
    const careful = str(config.careful, "你现在在哪儿呢？我不知道怎么走。");
    return [{ careful, natural: str(config.natural, careful), reductions: arr<string>(config.reductions), en: str(config.en) || undefined }];
  }, [config]);
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState("");
  const [score, setScore] = useState<number | null>(null);
  const [plays, setPlays] = useState(0);
  const [total, setTotal] = useState(0);
  const [missed, setMissed] = useState<MissedItem[]>([]);
  const [result, setResult] = useState<GameResult | null>(null);
  const { answer, streak } = useAnswerFeedback();
  const it = items[i]!;
  const end = (t = total, m = missed) => setResult(finish({ game: "speed_decoder", score: items.length ? t / items.length : 0, correct: Math.round(t), total: items.length, missed: m }));
  const left = useCountdown(90, !result, () => end());
  // Natural clips are played fast: that's the skill. Replays slow down a touch.
  const play = () => { void speak(it.natural, { rate: plays === 0 ? 1.15 : plays === 1 ? 1.05 : 0.9, lang }); setPlays((p) => p + 1); };
  useEffect(() => { const t = setTimeout(() => { void speak(it.natural, { rate: 1.15, lang }); setPlays(1); }, 300); return () => clearTimeout(t); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  if (result) return <GameShell title="Speed Decoder" emoji="⚡"><ResultCard result={result} onContinue={() => onDone(result)} lang={lang} /></GameShell>;

  const check = () => {
    const s = Math.max(similarity(typed, it.careful), similarity(typed, it.natural));
    const sc = s >= 0.85 ? 1 : s >= 0.6 ? 0.7 : s >= 0.35 ? 0.4 : 0;
    setScore(sc);
    answer(sc >= 0.7);
    setTotal((t) => t + sc);
    if (sc < 0.7) setMissed((m) => [...m, { zh: it.careful, given: typed, en: it.en, why: it.reductions?.length ? `Fast speech: ${it.reductions.join("; ")}.` : it.notes ?? "At full speed syllables merge; listen for the stressed words first." }]);
  };
  const next = () => { if (i + 1 >= items.length) { end(); return; } setI(i + 1); setTyped(""); setScore(null); setPlays(0); };

  return (
    <GameShell title="Speed Decoder" emoji="⚡" seconds={90} secondsLeft={left} streak={streak} score={`${i + 1}/${items.length}`}>
      <div className="flex items-center justify-center gap-3 py-2">
        <Button size="lg" variant="secondary" onClick={play} aria-label="Play the clip">🔊 Play{plays > 1 ? " (slower)" : ""}</Button>
      </div>
      {score === null ? (
        <>
          <textarea value={typed} onChange={(e) => setTyped(e.target.value)} lang="zh-CN" rows={2} placeholder="Type what you heard…" aria-label="What you heard"
            className="zh w-full rounded-2xl border border-line bg-paper px-4 py-3 text-lg focus:border-accent focus:outline-none" />
          <Button className="w-full" disabled={!typed.trim()} onClick={check}>Decode</Button>
        </>
      ) : (
        <div className="space-y-2">
          <div className={clsx("rounded-2xl p-3", score >= 0.7 ? "bg-good-tint text-good" : "bg-bad-tint text-bad")} role="status">
            <div className="font-bold">{score >= 1 ? "Decoded!" : score >= 0.7 ? "Got the gist" : "Tricky one"}</div>
            <div className="text-ink"><div className="text-sm text-ink-soft">Careful speech</div><ZhText text={it.careful} size="md" /></div>
            {it.natural !== it.careful && <div className="mt-1 text-ink"><div className="text-sm text-ink-soft">What you heard</div><ZhText text={it.natural} size="md" /></div>}
            {it.romanization && <div className="text-base text-accent-ink">{it.romanization}</div>}
            {it.en && <div className="text-base text-ink-soft">{it.en}</div>}
          </div>
          {(it.reductions?.length || it.notes) && (
            <ul className="space-y-1 rounded-2xl bg-warn-tint p-3 text-base text-ink">
              <li className="text-sm font-bold uppercase text-warn">Reductions</li>
              {it.reductions?.map((r) => <li key={r} className="zh">• {r}</li>)}
              {it.notes && <li>• {it.notes}</li>}
            </ul>
          )}
          <Button className="w-full" onClick={next}>{i + 1 >= items.length ? "See results" : "Next ▸"}</Button>
        </div>
      )}
    </GameShell>
  );
}
