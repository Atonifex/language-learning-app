"use client";
/** Chengyu Duel: match each situation to the four-character idiom that fits it. */
import { useMemo } from "react";
import { ZhText } from "@/components/zh/zh-text";
import { speak } from "@/lib/audio/speak";
import { McqGame, arr, shuffle, type GameProps } from "./kit";

export default function ChengyuDuel({ config, onDone }: GameProps) {
  const pairs = arr<{ chengyu?: string; situation?: string }>(config.pairs).filter((p) => p.chengyu && p.situation) as { chengyu: string; situation: string }[];
  const distractors = arr<string>(config.distractors).filter((d) => typeof d === "string");
  const questions = useMemo(() => shuffle(pairs).map((p) => {
    const pool = shuffle([...pairs.map((x) => x.chengyu).filter((c) => c !== p.chengyu), ...distractors]).slice(0, 3);
    return {
      prompt: <ZhText text={p.situation} size="md" />,
      zhOptions: true,
      options: [{ label: p.chengyu, correct: true, why: `「${p.chengyu}」 fits: ${p.situation}` }, ...pool.map((c) => ({ label: c, correct: false, why: `「${c}」 doesn't describe this situation.` }))],
      missed: { zh: p.chengyu, en: p.situation, why: `「${p.chengyu}」: ${p.situation}` },
    };
  }), [pairs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  return <McqGame game="chengyu_duel" title="Chengyu Duel" emoji="⚔️" questions={questions} seconds={80} onDone={(r) => { void speak(pairs[0]?.chengyu ?? ""); onDone(r); }}
    intro={<p className="text-base text-ink-soft">Read the situation, then draw the right idiom.</p>} />;
}
