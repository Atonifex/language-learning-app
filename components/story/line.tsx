"use client";
/**
 * One line of story text: speaker avatar, Chinese with tap-to-define (ZhText), an
 * audio button in the character's own voice, and English on demand. Spanish stories
 * render plain text (ZhText is Chinese-only) and hide the fake "English" when it is
 * the same text.
 */
import { useEffect, useRef, useState } from "react";
import { clsx } from "clsx";
import { ZhText } from "@/components/zh/zh-text";
import { playUrl, speak } from "@/lib/audio/speak";
import { usePartnerVoices } from "@/lib/story/partner-voices";
import { useStory } from "./story-context";
import { Avatar } from "./avatar";
import { characterEmoji } from "@/lib/story/avatar";

export function StoryLine({ speaker, zh, en, emotion, keyLine, autoPlay }: { speaker: string; zh: string; en: string; emotion?: string; keyLine?: boolean; autoPlay?: boolean }) {
  const { story, names, voiceFor, dial, showEnglish, fill } = useStory();
  const [showEn, setShowEn] = useState(false);
  const text = fill(zh);
  const english = fill(en);
  const cast = story.cast.find((c) => c.id === speaker);
  const isYou = speaker === "you";
  const isNarrator = speaker === "narrator" || (!cast && !isYou);
  // If his partner voiced this line in Partner Mode, her recording plays instead of TTS.
  const partnerUrl = usePartnerVoices(story.slug).get(zh);
  const play = () => {
    void (async () => {
      if (partnerUrl && (await playUrl(partnerUrl))) return;
      await speak(text, { lang: story.lang, ...voiceFor(speaker) });
    })();
  };
  // Auto-voice a line once when it first appears (not on every re-render).
  const played = useRef(false);
  useEffect(() => {
    if (autoPlay && !played.current) { played.current = true; play(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- play once on mount by design
  }, [autoPlay]);
  const hasEn = english && english !== text;

  if (isNarrator) {
    return (
      <div className="my-2 px-1">
        <p className="leading-relaxed text-ink">
          {story.lang === "zh" ? <ZhText text={text} size="md" pinyinMode={dial.pinyin} /> : <span className="text-xl">{text}</span>}
          <button type="button" onClick={play} className="ml-1 inline-grid min-h-11 min-w-11 place-items-center rounded-full text-base text-accent-ink hover:bg-accent-tint" aria-label="Play line">🔊</button>
        </p>
        {hasEn && (showEnglish || showEn) && <p className="mt-0.5 text-base italic text-ink-soft">{english}</p>}
        {hasEn && !showEnglish && !showEn && <button type="button" onClick={() => setShowEn(true)} className="min-h-11 text-sm font-semibold text-accent-ink">Show English</button>}
      </div>
    );
  }
  const name = isYou ? names.learnerName : fill(cast!.name);
  return (
    <div className={clsx("my-2 flex gap-2", isYou && "flex-row-reverse")}>
      {isYou ? <Avatar id="you" name={names.learnerName} emoji="🎸" size="sm" /> : <Avatar id={cast!.id} name={name} emoji={characterEmoji(cast!)} size="sm" />}
      <div className={clsx("max-w-[85%] rounded-3xl px-4 py-2.5 shadow-sm", isYou ? "rounded-tr-md bg-accent-tint" : "rounded-tl-md bg-paper border border-line", keyLine && "ring-2 ring-gold/60")}>
        <div className="mb-0.5 flex items-center gap-2 text-xs font-bold text-ink-soft">
          <span className="zh">{name}</span>
          {emotion && <span className="font-normal italic">({emotion})</span>}
          {keyLine && <span className="rounded-full bg-gold-tint px-1.5 text-gold">key line</span>}
          {partnerUrl && <span className="rounded-full bg-accent-tint px-1.5 text-accent-ink">voiced by {names.partnerName}</span>}
        </div>
        <div className="flex items-start gap-1">
          <div className="flex-1">{story.lang === "zh" ? <ZhText text={text} size="md" pinyinMode={dial.pinyin} /> : <span className="text-xl">{text}</span>}</div>
          <button type="button" onClick={play} className="grid min-h-11 min-w-11 place-items-center rounded-full text-base text-accent-ink hover:bg-accent-tint" aria-label={`Play ${name}'s line`}>🔊</button>
        </div>
        {hasEn && (showEnglish || showEn) ? <p className="text-base italic text-ink-soft">{english}</p> : hasEn ? <button type="button" onClick={() => setShowEn(true)} className="min-h-11 min-w-11 text-sm font-semibold text-accent-ink">EN</button> : null}
      </div>
    </div>
  );
}
