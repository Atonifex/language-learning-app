"use client";
/**
 * Upgrade It: rewrite a plain sentence using a target pattern (spoken or typed).
 * The Feedback Engine judges it against the model; we also check the pattern is
 * actually there, because a natural sentence without the pattern misses the point.
 */
import { useEffect, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { TurnChips } from "@/components/story/turn-chips";
import { SpeakInput } from "@/components/story/speak-input";
import { speak } from "@/lib/audio/speak";
import { fetchPatterns, type PatternInfo } from "@/lib/story/client";
import { safeJudge } from "@/lib/story/feedback";
import { hasPattern } from "@/lib/story/patterns";
import type { JudgeResult } from "@/lib/feedback/client";
import { GameShell, ResultCard, finish, str, useAnswerFeedback, useCountdown, type GameProps, type GameResult } from "./kit";

export default function UpgradeIt({ config, onDone, dial, lang }: GameProps) {
  const patternId = str(config.pattern, "jiranjiu");
  const model = str(config.model, "既然来了，就多坐一会儿吧。");
  const plain = str(config.plain);
  const [info, setInfo] = useState<PatternInfo | null>(null);
  const [tries, setTries] = useState<{ text: string; judge: JudgeResult; used: boolean }[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GameResult | null>(null);
  const { answer } = useAnswerFeedback();
  useEffect(() => { void fetchPatterns().then((m) => setInfo(m[patternId] ?? null)).catch(() => undefined); }, [patternId]);
  const patternText = info?.pattern ?? str(config.patternText, patternId);

  const end = (t = tries) => {
    const best = t.reduce((b, x) => Math.max(b, x.used ? x.judge.score : x.judge.score * 0.5), 0);
    const last = t[t.length - 1];
    const missed = best >= 0.6 ? [] : [{ zh: model, given: last?.text, en: str(config.modelEn), why: `Use ${patternText}${info ? `: ${info.meaning_en}` : ""}.`, fromEngine: true }];
    setResult(finish({ game: "upgrade_it", score: best, correct: best >= 0.6 ? 1 : 0, total: 1, missed, turns: t.map((x) => x.text) }));
  };
  const left = useCountdown(90, !result, () => end());

  if (result) return <GameShell title="Upgrade It" emoji="⬆️"><ResultCard result={result} onContinue={() => onDone(result)} lang={lang} /></GameShell>;

  const submit = async (text: string) => {
    setBusy(true);
    const judge = await safeJudge({ context: "game", prompt: plain ? `Upgrade 「${plain}」 using ${patternText}` : `Say: ${str(config.modelEn, model)} using ${patternText}`, answer: text, accepted: [model], targetPattern: patternId, lang });
    const used = hasPattern(text, { id: patternId, pattern: patternText }) || judge.feedback.items.every((i) => i.category !== "complexity");
    answer(judge.correct && used);
    const t = [...tries, { text, judge, used }];
    setTries(t);
    setBusy(false);
  };
  const last = tries[tries.length - 1];
  const win = last && last.judge.correct && last.used;

  return (
    <GameShell title="Upgrade It" emoji="⬆️" seconds={90} secondsLeft={left} score={`try ${Math.min(3, tries.length + 1)}/3`}>
      <div className="rounded-2xl bg-accent-tint p-3 text-accent-ink">
        <div className="text-sm font-bold uppercase">Target pattern</div>
        <div className="zh text-2xl font-bold">{patternText}</div>
        {info && dial?.englishHints !== false && <div className="text-base text-ink">{info.meaning_en}</div>}
        {info?.example && dial?.sceneHints !== 1 && <div className="mt-1 text-base text-ink"><span className="text-ink-soft">e.g. </span><ZhText text={info.example.zh} size="sm" /></div>}
      </div>
      {plain ? (
        <div><div className="text-sm font-bold text-ink-soft">Plain version</div><ZhText text={plain} size="lg" /></div>
      ) : (
        <div><div className="text-sm font-bold text-ink-soft">Say this in Chinese, with the pattern</div><p className="text-lg">{str(config.modelEn, "Since you're here, stay a while.")}</p></div>
      )}
      {tries.map((t, i) => (
        <div key={i} className="rounded-2xl border border-line p-3">
          <ZhText text={t.text} size="md" />
          <TurnChips feedback={t.judge.feedback} lang={lang} />
          {!t.used && <p className="mt-1 text-base text-warn">No {patternText} in there yet: that’s the upgrade we’re after.</p>}
        </div>
      ))}
      {(win || tries.length >= 3) ? (
        <div className="space-y-2">
          <div className={clsx("rounded-2xl p-3", win ? "bg-good-tint text-good" : "bg-warn-tint text-warn")}>
            <div className="font-bold">{win ? "Upgraded!" : "Here's a model upgrade:"}</div>
            <div className="flex items-center gap-2 text-ink"><ZhText text={model} size="md" /><Button size="sm" variant="ghost" onClick={() => void speak(model, { rate: dial?.rate, lang })} aria-label="Play">🔊</Button></div>
          </div>
          <Button className="w-full" onClick={() => end()}>Finish</Button>
        </div>
      ) : (
        <SpeakInput lang={lang} disabled={busy} onSubmit={(t) => void submit(t)} submitLabel={busy ? "…" : "Check"} />
      )}
    </GameShell>
  );
}
