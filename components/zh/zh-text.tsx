"use client";
/**
 * Renders Chinese text with:
 *  - pinyin per the current mode (off / tap / always, spec "pinyin toggleable per screen"),
 *  - tap-to-define on every word (bottom sheet with pinyin, gloss, audio, ⭐ to make a card),
 *  - an optional highlight for target patterns (e.g. 既然 / 就) so structures stand out.
 * Words are segmented with Intl.Segmenter, so this works offline.
 */
import { useMemo, useState } from "react";
import { clsx } from "clsx";
import { segmentWithPinyin, toPinyin } from "@/lib/zh/text";
import { useUi } from "@/lib/store/ui";
import { Sheet, Button, haptic } from "@/components/ui/primitives";
import { speak } from "@/lib/audio/speak";
import { useDefinition, starWord } from "@/lib/client/define";
import type { LexiconEntry } from "@/lib/local/db";

type LexiconSource = LexiconEntry["source"];

export function ZhText({ text, className, highlight = [], pinyinMode, size = "md", onStar, defineEnabled = true, starSource = "story" }: {
  text: string;
  className?: string;
  highlight?: string[];
  pinyinMode?: "off" | "tap" | "always";
  size?: "sm" | "md" | "lg" | "xl";
  onStar?: (word: string) => void;
  /** Where starred words are recorded as coming from (lexicon source). */
  starSource?: LexiconSource;
  defineEnabled?: boolean;
}) {
  const globalMode = useUi((s) => s.pinyinMode);
  const mode = pinyinMode ?? globalMode;
  // Pinyin is read in sentence context (了 → le, not liǎo), then split per word.
  const segs = useMemo(() => segmentWithPinyin(text), [text]);
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <>
      <span lang="zh-CN" className={clsx("zh", size === "sm" && "text-base", size === "md" && "text-xl", size === "lg" && "text-2xl", size === "xl" && "text-4xl font-semibold", className)}>
        {segs.map((s, i) => {
          if (!s.isWord) return <span key={i}>{s.text}</span>;
          const hl = highlight.some((h) => h && s.text.includes(h));
          const inner = mode === "always" ? <ruby>{s.text}<rt>{s.pinyin}</rt></ruby> : s.text;
          return (
            <button
              key={i}
              type="button"
              disabled={!defineEnabled}
              onClick={() => { haptic(); setSelected(s.text); }}
              className={clsx("rounded-md px-[1px] transition hover:bg-accent-tint focus-visible:bg-accent-tint", hl && "bg-gold-tint font-semibold text-ink underline decoration-gold decoration-2 underline-offset-4")}
            >
              {inner}
            </button>
          );
        })}
      </span>
      {selected && <DefineSheet word={selected} onClose={() => setSelected(null)} onStar={onStar} source={starSource} />}
    </>
  );
}

function DefineSheet({ word, onClose, onStar, source }: { word: string; onClose: () => void; onStar?: (w: string) => void; source: LexiconSource }) {
  const { data, isLoading } = useDefinition(word);
  const [starred, setStarred] = useState(false);
  return (
    <Sheet open onClose={onClose} title={<span className="zh text-3xl">{word}</span>}>
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <span className="text-xl text-accent-ink">{data?.pinyin ?? toPinyin(word)}</span>
          <Button variant="secondary" size="sm" onClick={() => void speak(word)} aria-label="Play audio">🔊 Play</Button>
          {data?.hsk && <span className="rounded-full bg-canvas px-2 py-0.5 text-sm font-semibold text-ink-soft">HSK {data.hsk === 7 ? "7-9" : data.hsk}</span>}
        </div>
        <p className="text-base text-ink">{isLoading ? "Looking it up…" : data?.en ?? "No dictionary entry yet (offline or rare word)."}</p>
        <Button
          variant={starred ? "good" : "primary"}
          className="w-full"
          onClick={async () => {
            await starWord(word, data ?? undefined, source);
            onStar?.(word);
            setStarred(true);
            haptic("good");
          }}
        >
          {starred ? "Added to your cards ✓" : "⭐ Make it a card"}
        </Button>
        <p className="text-xs text-ink-soft">Dictionary data: CC-CEDICT (CC BY-SA 4.0).</p>
      </div>
    </Sheet>
  );
}
