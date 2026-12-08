"use client";
/**
 * Production cards, the ones that target Ivan's main gap (finding words fast and
 * building longer sentences):
 *  - say_it:   English or situational prompt → say it in Chinese
 *  - pattern:  a scenario that must be answered with a target structure (既然…就…)
 *  - register: "How would a guy say this casually?"
 *  - fast_speech: hear natural reduced speech → write the full careful form
 *
 * Answers go to the Feedback Engine judge (accepts valid variants, explains why); if
 * it's unreachable the local judge answers, so feedback always arrives.
 */
import { useMemo, useState } from "react";
import { Chip } from "@/components/ui/primitives";
import { hashString } from "@/lib/srs/answers";
import { judgeCardAnswer, localFallback } from "@/lib/srs/judge";
import { logSpokenLine } from "@/lib/progress/practice";
import type { CardType } from "@/lib/schemas";
import { AnswerInput, AudioButton } from "./parts";
import type { FrontProps } from "./types";

type Prompt = { title: string; prompt: string; accepted: string[]; targetPattern?: string; patternText?: string; audio?: { text: string; rate: number }; context?: string; local?: boolean };

function buildPrompt(item: FrontProps["item"], type: CardType): Prompt {
  const { note } = item;
  const p = note.payload;
  // Rotate through examples so the same card doesn't always ask the same thing.
  const ex = p.sentences.length ? p.sentences[hashString(item.card.id + item.card.fsrs.reps) % p.sentences.length] : undefined;
  switch (type) {
    case "pattern":
      return {
        title: `Use ${p.zh}`,
        prompt: ex ? `Say this using ${p.zh}: “${ex.en}”` : `Make a sentence with ${p.zh} (${p.en}).`,
        accepted: ex ? [ex.zh] : [],
        targetPattern: p.patternId,
        patternText: p.zh,
      };
    case "register":
      return {
        title: "How would a guy say this casually?",
        prompt: p.registerPair ? p.registerPair.textbook : `“${p.en}”`,
        context: p.registerPair ? "Textbook version above. Make it sound natural and relaxed." : "Relaxed, among friends.",
        accepted: [p.registerPair?.casual ?? p.zh],
      };
    case "fast_speech":
      return {
        title: "Fast speech: write the full form",
        prompt: "Natural, reduced speech. What are the careful words?",
        accepted: [p.fastSpeech?.careful ?? p.zh, p.fastSpeech?.natural ?? p.zh],
        audio: { text: p.fastSpeech?.natural ?? p.zh, rate: 1.2 },
        local: true, // exact transcription: the local judge is the right tool
      };
    default: {
      // say_it: sentences use their own English; words and chunks use a situational frame.
      const target = note.kind === "sentence" || note.kind === "chunk" ? p : ex ?? p;
      return { title: "Say it in Chinese", prompt: `“${target.en}”`, accepted: [target.zh, ...(target === p ? [] : [p.zh])], context: note.kind === "word" && !ex ? "One word is enough." : undefined };
    }
  }
}

export function ProductionCard({ item, startedAt, answered, onAnswer, type }: FrontProps & { type: CardType }) {
  const pr = useMemo(() => buildPrompt(item, type), [item, type]);
  const [busy, setBusy] = useState(false);

  const submit = async (text: string, spoken: boolean) => {
    setBusy(true);
    const responseMs = Date.now() - startedAt;
    const j = pr.local
      ? localFallback(text, pr.accepted)
      : await judgeCardAnswer({ context: "card", prompt: pr.prompt.slice(0, 500), answer: text, accepted: pr.accepted.filter(Boolean).slice(0, 10), targetPattern: pr.targetPattern, lang: "zh", responseMs, patternText: pr.patternText });
    setBusy(false);
    // Say It, pattern and register answers are spoken production: save the attempt
    // (Partner Mode can rate it) and credit the structures he used correctly. The
    // card's own pattern was prompted, so it isn't counted as "on his own".
    if (type !== "fast_speech") logSpokenLine({ context: "card", prompt: pr.prompt, text, score: j.score, accepted: j.correct, feedback: j.feedback, prompted: [pr.targetPattern], alreadyCredited: [pr.targetPattern], spoken, ref: `card:${item.card.id}` });
    onAnswer({
      correct: j.correct,
      score: j.score,
      suggested: j.suggestedRating,
      responseMs,
      given: spoken ? `🎤 ${text}` : text,
      expected: pr.accepted[0] ?? item.note.payload.zh,
      expectedEn: type === "fast_speech" ? item.note.payload.en : undefined,
      natural: j.natural && j.natural !== pr.accepted[0] ? j.natural : undefined,
      why: j.why,
    });
  };

  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-2xl bg-paper p-4">
        <Chip tone={type === "pattern" ? "gold" : type === "register" ? "amber" : "blue"}>{pr.title}</Chip>
        {pr.audio && <div className="flex justify-center py-2"><AudioButton text={pr.audio.text} rate={pr.audio.rate} size="lg" autoPlay /></div>}
        <p className={type === "register" && item.note.payload.registerPair ? "zh text-2xl text-ink" : "text-xl font-semibold text-ink"} lang={type === "register" && item.note.payload.registerPair ? "zh-CN" : "en"}>{pr.prompt}</p>
        {pr.context && <p className="text-base text-ink-soft">{pr.context}</p>}
      </div>
      <AnswerInput onSubmit={(t, s) => void submit(t, s)} disabled={answered || busy} placeholder={type === "fast_speech" ? "Full form in 汉字" : "Say it or type it in Chinese"} speech={type !== "fast_speech"} />
      {busy && <p className="text-center text-base text-ink-soft" aria-live="polite">Checking…</p>}
    </div>
  );
}
