"use client";
/**
 * Placement part 2: three listening clips at rising difficulty (B1−, B1, B1+), one
 * question each. Audio comes from speak() (Azure voice live, the browser's zh-CN voice
 * in mock mode). The question is visible straight away so a silent browser never
 * blocks him; after answering he gets the why plus the transcript with the key
 * phrase highlighted and the English, so a missed clip still teaches.
 */
import { useState } from "react";
import { Button, Card, Chip } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { speak } from "@/lib/audio/speak";
import { LISTENING } from "@/lib/placement/items";
import type { ListeningAnswer } from "@/lib/placement/learner-model";
import type { PinyinMode } from "@/lib/schemas";
import { Mcq } from "./mcq";

export function Listening({ answers, pinyinMode, onAnswer, onNext }: { answers: ListeningAnswer[]; pinyinMode: PinyinMode; onAnswer: (a: ListeningAnswer) => Promise<void>; onNext: () => void }) {
  // Which clip is on screen: the one just answered stays up until he taps Next.
  const [showing, setShowing] = useState(() => Math.min(answers.length, LISTENING.length - 1));
  const [plays, setPlays] = useState(0);
  const clip = LISTENING[showing]!;
  const answer = answers.find((a) => a.id === clip.id);
  const last = showing === LISTENING.length - 1;

  const play = () => {
    setPlays((n) => n + 1);
    void speak(clip.zh, { voice: clip.voice, rate: clip.rate });
  };

  return (
    <Card className="space-y-4" data-testid={`listening-${clip.id}`}>
      <div className="flex items-center justify-between">
        <p className="text-base font-semibold">Clip {showing + 1} of {LISTENING.length}</p>
        <Chip tone="blue">{clip.difficulty.replace("-", "−")}</Chip>
      </div>
      <Button size="lg" variant={plays === 0 ? "primary" : "secondary"} className="w-full" onClick={play} data-testid="play-clip">
        {plays === 0 ? "▶ Play the clip" : `▶ Play again${plays >= 2 ? " (a native would ask too)" : ""}`}
      </Button>
      <Mcq id={clip.id} question={clip.question} choices={clip.choices} answer={clip.answer} why={clip.why} chosen={answer?.choice}
        onChoose={(choice, correct) => void onAnswer({ id: clip.id, difficulty: clip.difficulty, choice, correct })} />
      {answer && (
        <div className="space-y-1 rounded-2xl border border-line bg-canvas p-3">
          <p className="text-sm font-bold uppercase tracking-wide text-ink-soft">What was said</p>
          <ZhText text={clip.zh} highlight={[clip.keyPhrase]} pinyinMode={pinyinMode} starSource="placement" />
          <p className="text-base text-ink">{clip.en}</p>
        </div>
      )}
      {answer && (
        <Button className="w-full" data-testid="listening-next" onClick={() => { setPlays(0); if (last) onNext(); else setShowing(showing + 1); }}>
          {last ? "Continue to reading" : "Next clip"}
        </Button>
      )}
    </Card>
  );
}
