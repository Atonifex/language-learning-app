"use client";
/**
 * Shadowing (spec 6.7): 5-10 second lines spoken by male story characters, at 0.8 /
 * 0.9 / 1.0 speed, in a male model voice. Two modes: echo (listen, then repeat) and
 * overlay (speak along while it plays, headphones on). Each take is scored like a
 * drill: tuner, Azure accuracy and fluency, one tip.
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { clsx } from "clsx";
import { Button, Card, Chip } from "@/components/ui/primitives";
import { PracticePanel } from "@/components/accent/practice-panel";
import { useModelVoice } from "@/components/accent/use-model-voice";
import { ZhText } from "@/components/zh/zh-text";
import { playModel, stopAll } from "@/lib/accent/audio";
import { expectedSyllables } from "@/lib/accent/expected";
import type { ShadowLine } from "@/lib/accent/shadow";
import { getProfile, personalize } from "@/lib/local/profile";

export default function ShadowPage() {
  const [voice] = useModelVoice();
  const [lines, setLines] = useState<ShadowLine[] | null>(null);
  const [error, setError] = useState(false);
  const [story, setStory] = useState<string>("all");
  const [current, setCurrent] = useState<ShadowLine | null>(null);
  const [mode, setMode] = useState<"echo" | "overlay">("echo");
  const [names, setNames] = useState({ partnerName: "小雨", displayName: "Ivan" });
  const [looping, setLooping] = useState(false);
  const loopRef = useRef(false);

  useEffect(() => {
    void getProfile().then((p) => setNames({ partnerName: p.partnerName, displayName: p.displayName })).catch(() => undefined);
    fetch("/api/accent/shadow-lines")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { lines: ShadowLine[] }) => { setLines(j.lines); setCurrent(j.lines[0] ?? null); })
      .catch(() => setError(true));
    return () => { loopRef.current = false; stopAll(); };
  }, []);

  const stories = useMemo(() => [...new Map((lines ?? []).map((l) => [l.story, l.storyTitle])).entries()], [lines]);
  const visible = useMemo(() => (lines ?? []).filter((l) => story === "all" || l.story === story), [lines, story]);
  const text = current ? personalize(current.zh, names) : "";
  const item = useMemo(() => (current ? { text, expected: expectedSyllables(text), ref: `accent:shadow:${current.id}` } : null), [current, text]);

  const shuffle = () => { if (visible.length) setCurrent(visible[Math.floor(Math.random() * visible.length)]!); };
  const toggleLoop = async () => {
    if (looping) { loopRef.current = false; setLooping(false); stopAll(); return; }
    loopRef.current = true; setLooping(true);
    // Loop the model so he can mouth along silently before recording.
    while (loopRef.current && item) {
      await playModel(item.text, { voice, rate: 0.9 });
      await new Promise((r) => setTimeout(r, 800));
    }
  };

  return (
    <div className="space-y-4">
      <header>
        <Link href="/accent" className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← Accent Lab</Link>
        <h1 className="text-2xl font-extrabold">Shadowing</h1>
        <p className="text-base text-ink-soft">Lines from the men in your stories. Copy the rhythm first, then the tones.</p>
      </header>
      {error && <p role="alert" className="rounded-2xl bg-bad-tint px-4 py-3 text-bad">Couldn&apos;t load story lines. Check your connection and reopen this screen.</p>}
      {!lines && !error && <p className="text-base text-ink-soft">Loading lines…</p>}
      {lines && (
        <>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {[["all", "All stories"] as const, ...stories].map(([slug, title]) => (
              <button key={slug} onClick={() => setStory(slug)} className={clsx("zh min-h-11 shrink-0 rounded-full border px-3 text-base", story === slug ? "border-accent bg-accent-tint text-accent-ink" : "border-line bg-paper text-ink")}>{title}</button>
            ))}
          </div>
          {current && item && (
            <>
              <Card className="space-y-2">
                <div className="flex items-center gap-2">
                  <Chip tone="blue"><span className="zh">{personalize(current.speakerName, names)}</span></Chip>
                  <span className="text-sm text-ink-soft">~{current.estSec}s · {current.chars} characters</span>
                </div>
                <ZhText text={text} size="lg" />
                <p className="text-base text-ink-soft">{personalize(current.en, names)}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button variant={looping ? "primary" : "secondary"} size="sm" onClick={() => void toggleLoop()} aria-pressed={looping}>{looping ? "■ Stop loop" : "⟲ Loop model"}</Button>
                  <Button variant="secondary" size="sm" onClick={shuffle}>🔀 Another line</Button>
                </div>
              </Card>
              <div role="radiogroup" aria-label="Shadowing mode" className="flex rounded-2xl border border-line bg-canvas p-1">
                {([["echo", "Listen, then repeat"], ["overlay", "Speak along"]] as const).map(([k, label]) => (
                  <button key={k} role="radio" aria-checked={mode === k} onClick={() => setMode(k)}
                    className={clsx("min-h-11 flex-1 rounded-xl text-base font-bold", mode === k ? "bg-accent text-white" : "text-ink-soft")}>{label}</button>
                ))}
              </div>
              <PracticePanel item={item} voice={voice} mode={mode} rates={[0.8, 0.9, 1]} maxMs={Math.round(current.estSec / 0.8 * 1000) + 4000} showTargetFirst={false} />
            </>
          )}
          <details className="rounded-3xl border border-line bg-paper p-4">
            <summary className="min-h-11 cursor-pointer text-base font-semibold">All lines ({visible.length})</summary>
            <ul className="mt-2 space-y-1">
              {visible.map((l) => (
                <li key={l.id}>
                  <button onClick={() => { setCurrent(l); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={clsx("zh min-h-11 w-full rounded-xl px-2 text-left text-base", current?.id === l.id ? "bg-accent-tint text-accent-ink" : "text-ink hover:bg-canvas")}>
                    {personalize(l.zh, names)}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </div>
  );
}
