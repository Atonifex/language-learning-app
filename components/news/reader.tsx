"use client";
/**
 * The News Desk reader (spec 6.9): Primer's graded retelling with tap-to-define
 * (star a word to make a card), a B1/B2 toggle, an English background toggle, the
 * outlet type stated neutrally, "Read the original", comprehension questions with
 * instant feedback, and the 2-minute discussion with the Narrator.
 */
import { useEffect, useState } from "react";
import { clsx } from "clsx";
import type { NewsItem } from "@/lib/schemas";
import { getLearnerModel } from "@/lib/local/profile";
import { starWord } from "@/lib/client/define";
import { speak } from "@/lib/audio/speak";
import { Button, Card, Chip, SectionTitle, haptic } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { useUi } from "@/lib/store/ui";
import { OUTLET_HINT, OUTLET_LABEL, TOPIC_LABEL, isSampleStory } from "./labels";
import { Questions } from "./questions";
import { Discussion } from "./discussion";

export function NewsReader({ item }: { item: NewsItem }) {
  const [level, setLevel] = useState<"B1" | "B2">("B1");
  const [showContext, setShowContext] = useState(false);
  const [starred, setStarred] = useState<Set<string>>(new Set());
  const toast = useUi((s) => s.toast);

  // Default to the learner's level: B2 once the model says he's there.
  useEffect(() => {
    void getLearnerModel().then((m) => { if (m.estLevel.startsWith("B2") || m.estLevel === "C1") setLevel("B2"); });
  }, []);

  const version = item.graded.find((g) => g.level === level) ?? item.graded[0]!;
  const sample = isSampleStory(item);

  return (
    <article className="space-y-5">
      <header className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Chip tone="blue" title={OUTLET_HINT[item.outletType]}>{OUTLET_LABEL[item.outletType]}</Chip>
          <Chip>{TOPIC_LABEL[item.topic]}</Chip>
          {sample && <Chip tone="gold">Sample</Chip>}
        </div>
        <h1><ZhText starSource="news" text={version.title} size="lg" className="font-bold leading-snug" /></h1>
        <p className="text-sm text-ink-soft">
          {sample ? "Primer practice story (not a real report)" : `Retold by Primer from ${item.source}`} · {new Date(item.publishedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
        </p>
        <div role="radiogroup" aria-label="Level" className="flex w-fit rounded-full border border-line bg-canvas p-1">
          {item.graded.map((g) => (
            <button
              key={g.level}
              role="radio"
              aria-checked={level === g.level}
              onClick={() => { haptic(); setLevel(g.level); }}
              className={clsx("min-h-11 min-w-16 rounded-full px-4 font-bold", level === g.level ? "bg-accent text-white" : "text-ink-soft")}
            >
              {g.level}
            </button>
          ))}
        </div>
      </header>

      <Card className="space-y-4">
        <div className="leading-loose">
          <ZhText starSource="news" text={version.body} size="md" highlight={version.keyVocab.map((v) => v.zh)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => void speak(version.body)}>🔊 Listen</Button>
          <Button variant="secondary" size="sm" aria-expanded={showContext} onClick={() => setShowContext((v) => !v)}>
            {showContext ? "Hide background" : "Background (English)"}
          </Button>
        </div>
        {showContext && (
          <div className="rounded-2xl bg-canvas p-4 text-base text-ink">
            <p>{version.contextEn}</p>
            <p className="mt-2 text-sm text-ink-soft"><strong>Outlet type:</strong> {OUTLET_LABEL[item.outletType]}. {OUTLET_HINT[item.outletType]}</p>
          </div>
        )}
      </Card>

      {!sample && (
        <Card className="space-y-2 bg-canvas">
          <p className="text-sm font-semibold text-ink-soft">From the original ({item.source})</p>
          <blockquote lang="zh-CN" className="zh border-l-4 border-line pl-3 text-base text-ink">{item.originalExcerpt}</blockquote>
          <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-11 items-center font-semibold text-accent-ink underline underline-offset-4">
            Read the original ↗
          </a>
        </Card>
      )}

      <section>
        <SectionTitle>Key words</SectionTitle>
        <ul className="divide-y divide-line rounded-3xl border border-line bg-paper">
          {version.keyVocab.map((v) => (
            <li key={v.zh} className="flex items-center gap-3 px-4 py-2">
              <button type="button" onClick={() => void speak(v.zh)} className="zh min-h-11 min-w-11 text-left text-xl font-semibold text-ink" aria-label={`Play ${v.zh}`}>{v.zh}</button>
              <div className="min-w-0 flex-1">
                {v.pinyin && <p className="text-sm text-accent-ink">{v.pinyin}</p>}
                <p className="text-sm text-ink">{v.en}</p>
              </div>
              <button
                type="button"
                aria-label={starred.has(v.zh) ? `${v.zh} added` : `Make ${v.zh} a card`}
                disabled={starred.has(v.zh)}
                onClick={async () => {
                  await starWord(v.zh, { zh: v.zh, pinyin: v.pinyin, en: v.en }, "news");
                  setStarred((s) => new Set(s).add(v.zh));
                  haptic("good");
                  toast(`${v.zh} will become a card`, "good");
                }}
                className="min-h-11 min-w-11 rounded-full text-xl hover:bg-gold-tint"
              >
                {starred.has(v.zh) ? "✓" : "⭐"}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <SectionTitle>Check your understanding</SectionTitle>
        <Questions key={`${item.id}-${version.level}`} item={item} version={version} />
      </section>

      <section>
        <SectionTitle>Talk it over with the Narrator</SectionTitle>
        <Discussion key={`${item.id}-${version.level}`} item={item} version={version} />
      </section>
    </article>
  );
}
