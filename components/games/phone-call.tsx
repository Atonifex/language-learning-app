"use client";
/**
 * Phone Call: audio only. No visuals of the other side: he hears each line (replay as
 * often as needed) and answers by voice or typing. The default script is the spec's
 * lost delivery driver; a story's scenario gets a generic "arrange something" call.
 * Each of his answers is checked for the information the caller needed. The
 * transcript is revealed only at the end (or as a costly hint).
 */
import { useEffect, useMemo, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { SpeakInput } from "@/components/story/speak-input";
import { speak, stopAudio } from "@/lib/audio/speak";
import { GameShell, ResultCard, finish, str, useAnswerFeedback, useCountdown, type GameProps, type GameResult, type MissedItem } from "./kit";

type Step = { caller: string; need: RegExp; needEn: string; model: string };

const DRIVER: Step[] = [
  { caller: "喂？您好，您的外卖到了，可是我找不到您那栋楼。您住几号楼？", need: /\d|[一二三四五六七八九十]+号|号楼|栋/, needEn: "your building number", model: "我住三号楼。" },
  { caller: "三号楼……我在小区南门，怎么走？", need: /(左|右|直|往前|一直|拐|门口|旁边|对面)/, needEn: "directions (左拐/右拐/一直走)", model: "进南门以后一直往前走，看到超市往左拐。" },
  { caller: "好，看到超市了。是哪个单元？几楼？", need: /(单元|楼|层|\d|[一二三四五六七八九十])/, needEn: "unit and floor", model: "二单元，六楼，六零二。" },
  { caller: "电梯坏了……要不您下来拿一下？", need: /(好|行|可以|马上|下来|等|麻烦|谢谢)/, needEn: "agree (or ask him to wait)", model: "好的，麻烦您等一下，我马上下来。" },
];
const ARRANGE: Step[] = [
  { caller: "喂，您好，哪位？", need: /(我是|我叫|我姓)/, needEn: "who you are (我是…)", model: "您好，我是小雨介绍来的朋友。" },
  { caller: "哦，你好你好。有什么事吗？", need: /(想|能不能|可以|请|麻烦|拜访|见|来|去)/, needEn: "why you're calling", model: "我想请您帮个忙，能不能让钟伯来拜访您？" },
  { caller: "可以啊。什么时候方便？", need: /(星期|周|明天|后天|今天|上午|下午|晚上|点|号)/, needEn: "a time", model: "这个星期六下午三点，您方便吗？" },
  { caller: "行，那就这么定了。还有别的事吗？", need: /(没有|没了|谢谢|再见|好的|麻烦)/, needEn: "wrap up politely", model: "没有了，谢谢您！再见。" },
];

export default function PhoneCall({ config, onDone, lang, dial, partnerName }: GameProps) {
  const scenario = str(config.scenario);
  const steps = useMemo(() => (scenario ? ARRANGE.map((s) => ({ ...s, model: s.model.replace("小雨", partnerName) })) : DRIVER), [scenario, partnerName]);
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<{ text: string; ok: boolean }[]>([]);
  const [peeks, setPeeks] = useState(0);
  const [peek, setPeek] = useState(false);
  const [result, setResult] = useState<GameResult | null>(null);
  const { answer } = useAnswerFeedback();
  const step = steps[i];
  const ring = () => step && void speak(step.caller, { rate: dial?.rate ?? 1, lang });
  useEffect(() => { const t = setTimeout(ring, 400); return () => clearTimeout(t); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stopAudio(), []);

  const end = (a = answers) => {
    const ok = a.filter((x) => x.ok).length;
    const missed: MissedItem[] = a.map((x, k) => ({ x, s: steps[k]! })).filter(({ x }) => !x.ok).map(({ x, s }) => ({ zh: s.model, given: x.text, why: `The caller asked 「${s.caller}」: he needed ${s.needEn}.` }));
    const score = Math.max(0, ok / steps.length - peeks * 0.05);
    setResult(finish({ game: "phone_call", score, correct: ok, total: steps.length, missed, turns: a.map((x) => x.text) }));
  };
  const left = useCountdown(120, !result, () => end());

  if (result) {
    return (
      <GameShell title="Phone Call" emoji="📞">
        <ResultCard result={result} onContinue={() => onDone(result)} lang={lang} extra={
          <details className="rounded-2xl border border-line p-3"><summary className="min-h-11 cursor-pointer font-semibold">Full transcript</summary>
            {steps.map((s, k) => <div key={k} className="mt-2"><ZhText text={s.caller} size="sm" />{answers[k] && <div className="ml-4 text-accent-ink"><ZhText text={answers[k]!.text} size="sm" /></div>}</div>)}
          </details>} />
      </GameShell>
    );
  }
  const submit = (text: string) => {
    const ok = !!step && step.need.test(text);
    answer(ok);
    const a = [...answers, { text, ok }];
    setAnswers(a);
    setPeek(false);
    if (i + 1 >= steps.length) end(a); else setI(i + 1);
  };
  const last = answers[answers.length - 1];

  return (
    <GameShell title="Phone Call" emoji="📞" seconds={120} secondsLeft={left} score={`${i + 1}/${steps.length}`}>
      {scenario && <p className="text-base text-ink-soft">{scenario}</p>}
      <div className="grid place-items-center gap-2 rounded-3xl bg-ink p-6 text-white">
        <div className="text-5xl" aria-hidden>📞</div>
        <div className="text-base">{scenario ? "On the line" : "外卖小哥 · delivery driver"}</div>
        <Button variant="secondary" onClick={ring} aria-label="Hear the caller again">🔊 Replay</Button>
      </div>
      {last && <p className={clsx("rounded-2xl p-2 text-base", last.ok ? "bg-good-tint text-good" : "bg-bad-tint text-bad")} role="status">{last.ok ? "He got what he needed." : `Hmm, he still needs ${steps[answers.length - 1]!.needEn}. Try: 「${steps[answers.length - 1]!.model}」`}</p>}
      {peek && step ? <div className="rounded-2xl bg-warn-tint p-3"><ZhText text={step.caller} size="md" /></div> : (
        <Button variant="ghost" className="w-full" onClick={() => { setPeek(true); setPeeks((p) => p + 1); }}>Show what they said (−5%)</Button>
      )}
      <SpeakInput lang={lang} onSubmit={submit} placeholder="喂…" />
    </GameShell>
  );
}
