"use client";
/**
 * Full detail for one FeedbackItem: what he said → corrected → how a native says it →
 * B2 version, each playable, plus the why, an example and any accepted variants.
 * Rendered inside the chip Sheet (TurnChips) and in PronunciationView.
 */
import type { ReactNode } from "react";
import { clsx } from "clsx";
import type { FeedbackItem } from "@/lib/schemas";
import { normalizeZh } from "@/lib/zh/text";
import { ZhText } from "@/components/zh/zh-text";
import { AudioButton } from "./audio-button";
import { CATEGORY_LABEL, TONE_CLASS, itemTone } from "./labels";

function Row({ label, text, tone, strike, lang }: { label: string; text: string; tone?: string; strike?: boolean; lang: "zh" | "es" }) {
  return (
    <div className={clsx("flex items-center gap-3 rounded-2xl border p-3", tone ?? "border-line bg-paper")}>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-ink-soft">{label}</div>
        <ZhText text={text} size="md" className={clsx("text-ink", strike && "line-through decoration-bad/70 decoration-2")} />
      </div>
      {!strike && <AudioButton text={text} lang={lang} label={`Play ${label.toLowerCase()}`} />}
    </div>
  );
}

export function FeedbackItemDetail({ item, lang = "zh", footer }: { item: FeedbackItem; lang?: "zh" | "es"; footer?: ReactNode }) {
  const same = (a?: string, b?: string) => !!a && !!b && normalizeZh(a) === normalizeZh(b);
  const tone = itemTone(item);
  return (
    <div className="space-y-3">
      <span className={clsx("inline-flex rounded-full border px-3 py-1 text-sm font-semibold", TONE_CLASS[tone])}>{CATEGORY_LABEL[item.category]}</span>
      <Row label="You said" text={item.original} strike={!same(item.original, item.corrected)} lang={lang} />
      {!same(item.corrected, item.original) && <Row label="Corrected" text={item.corrected} tone="border-good/30 bg-good-tint" lang={lang} />}
      {item.natural && !same(item.natural, item.corrected) && <Row label="How a native says it" text={item.natural} lang={lang} />}
      {item.advanced && !same(item.advanced, item.natural) && <Row label="B2 version" text={item.advanced} tone="border-gold/30 bg-gold-tint" lang={lang} />}
      <p className="text-base text-ink">{item.explanation_en}</p>
      {item.example_zh && (
        <div className="flex items-center gap-3 rounded-2xl bg-canvas p-3">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-ink-soft">Example</div>
            <ZhText text={item.example_zh} size="md" className="text-ink" />
          </div>
          <AudioButton text={item.example_zh} lang={lang} label="Play example" />
        </div>
      )}
      {item.acceptable_variants.length > 0 && (
        <p className="text-base text-ink">
          Also fine: <span lang="zh-CN" className="zh">{item.acceptable_variants.join(" · ")}</span>
        </p>
      )}
      {footer}
    </div>
  );
}
